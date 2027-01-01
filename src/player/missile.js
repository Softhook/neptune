class Missile extends Entity {
  static cooldownTime = 15000; // 15 seconds cooldown
  static lastLaunchTime = 0;
  static defaultExplosionRadius = 100;
  static defaultDamage = 5;

  constructor(pos, size) {
    super(pos, createVector(0, -5), size); // Initial upward velocity
    this.active = true;
    this.fuel = 300; // Fuel for steering
    this.turnSpeed = 0.05;
    this.thrustPower = 0.2;
    this.explosionRadius = Missile.defaultExplosionRadius;
    this.damage = Missile.defaultDamage;
    this.particleCount = 1; // Number of particles to create per frame
    this.length = this.size * 3; // Missile length
  }

  update() {
    if (!this.active) return;
    this.handleInput();
    super.update();
    this.fuel = max(this.fuel - 0.5, 0); // Decrease fuel

    // Create thrust particles
    if (this.fuel > 0) {
      this.createThrustParticles();
    }

    // Check if missile is above screenheight or below surface
    if (this.pos.y < -0 || this.isBelowMoonSurface() || this.checkCollision() || this.fuel <= 0) {
      this.explode();
    }
  }

  handleInput() {
    if (keyIsDown(LEFT_ARROW)) this.vel.rotate(-this.turnSpeed);
    if (keyIsDown(RIGHT_ARROW)) this.vel.rotate(this.turnSpeed);
    if (keyIsDown(UP_ARROW) && this.fuel > 0) {
      const thrust = p5.Vector.fromAngle(this.vel.heading(), this.thrustPower);
      this.vel.add(thrust);
    }
  }

  createThrustParticles() {
    const thrustDirection = this.vel.copy().normalize().mult(-1); // Opposite to velocity
    const basePos = p5.Vector.add(this.pos, p5.Vector.mult(thrustDirection, this.size / 2));

    for (let i = 0; i < this.particleCount; i++) {
      const particleAngle = thrustDirection.heading() + random(-0.2, 0.2);
      const particleVel = p5.Vector.fromAngle(particleAngle, random(1, 3));
      Particle.create(basePos.copy(), particleVel, random(3, 7), random(20, 40));
    }
  }

  draw() {
    if (!Scene3D.active) {
      push();
      translate(this.pos.x, this.pos.y);
      rotate(this.vel.heading());

      // Main body
      fill(255);
      rectMode(CENTER);
      rect(0, 0, this.length, this.size / 2, this.size / 4);

      // Small fins
      fill(180);
      // Top fin
      triangle(0, 0, -this.size, -this.size / 2, -this.size * 1.5, -this.size / 2);
      // Bottom fin
      triangle(0, 0, -this.size, this.size / 2, -this.size * 1.5, this.size / 2);

      // Nose cone
      fill(200);
      triangle(this.length / 2, 0, this.length / 3, -this.size / 4, this.length / 3, this.size / 4);

      // Exhaust
      if (this.fuel > 0 && keyIsDown(UP_ARROW)) {
        fill(255, 100, 0);
        triangle(
          -this.length / 2,
          0,
          -this.length / 2 - this.size / 2,
          -this.size / 4,
          -this.length / 2 - this.size / 2,
          this.size / 4
        );
      }

      pop();
    }

    // Draw fuel bar
    push();
    translate(this.pos.x, this.pos.y - this.size);
    fill(255, 0, 0);
    rect(0, 0, (this.fuel / 100) * this.length, 2);
    pop();
  }

  isBelowMoonSurface() {
    return this.pos.y > getSurfaceYAtX(this.pos.x);
  }

  checkCollision() {
    // Check collision with moon surface
    if (touchesSurface(this.pos, this.size / 2)) return true;
    // Check collision with aliens, nests, etc. - use squared distance
    const targets = [
      ...(alienKing ? [alienKing] : []),
      ...(alienQueen ? [alienQueen] : []),
      ...Alien.aliens,
      ...Nest.nests,
      ...AlienFortress.fortresses,
      ...Hunter.hunters,
      ...Destroyer.destroyers,
      ...Zapper.zappers
    ];
    if (targets.some(target => overlaps(this, target))) return true;
    // Check collision with plants (use currentSize for precision)
    return AlienPlant.plants.some(plant => plant.touches(this));
  }

  explode() {
    this.active = false;
    explosions.push(new Explosion(this.pos, this.explosionRadius * 2, color(255, 0, 0), color(255, 100, 0)));
    soundManager.play('missileImpact');

    // Damage nearby entities
    this.damageNearbyEntities();
    // Switch camera back to ship
    cameraFollowsMissile = false;
  }

  damageNearbyEntities() {
    const targets = [
      ...(alienKing ? [alienKing] : []),
      ...(alienQueen ? [alienQueen] : []),
      ...Alien.aliens,
      ...Nest.nests,
      ...AlienFortress.fortresses,
      ...Hunter.hunters,
      ...Destroyer.destroyers,
      ...Zapper.zappers,
      ...MoonBase.moonBases
    ];

    for (const target of targets) {
      // Use squared distance to avoid sqrt until needed for damage calculation
      const distSq = distanceSq(this.pos, target.pos);
      const adjustedRadius = this.explosionRadius + (target.size || target.width) / 2; // Bases have a width
      const adjustedRadiusSq = adjustedRadius * adjustedRadius;

      // Check if target is within the adjusted explosion radius
      if (distSq < adjustedRadiusSq) {
        // Only calculate sqrt when we know we need it for damage calculation
        const distance = Math.sqrt(distSq);
        // Adjust damage scaling based on the distance and adjusted radius
        const damage = map(distance, 0, adjustedRadius, this.damage, 0);

        // Apply damage to the target
        if (target.takeDamage) {
          target.takeDamage(damage);
        } else if (target.health !== undefined) {
          target.health -= damage;
        }
      }
    }

    // Damage AlienWorms
    for (const worm of AlienWorm.worms) {
      if (isWithin(this.pos, worm.segments[0].pos, this.explosionRadius)) worm.takeDamage(this.damage);
    }

    // Destroy AlienPlants
    AlienPlant.checkCollisionWithBomb(this);
  }

  static launchMissile() {
    if (activeMissile && activeMissile.active) {
      activeMissile.explode(); // Destroy the current active missile
      return; // Return without launching a new missile
    }

    const currentTime = millis();
    if (!cameraFollowsMissile && currentTime - this.lastLaunchTime >= this.cooldownTime) {
      const missilePos = ship.pos.copy().add(0, -ship.size);
      activeMissile = new Missile(missilePos, 10);
      cameraFollowsMissile = true;
      soundManager.play('missileLaunch');
      this.lastLaunchTime = currentTime;
    }
  }

  static updateMissile() {
    if (activeMissile) {
      if (activeMissile.active) {
        activeMissile.update();
      } else {
        activeMissile = null;
        cameraFollowsMissile = false;
      }
    }
  }

  static drawMissile() {
    if (activeMissile && activeMissile.active) {
      activeMissile.draw();
    }
  }
}
