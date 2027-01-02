class Missile extends Entity {
  static cooldownTime = 15000; // 15 seconds cooldown
  static lastLaunchTime = -Infinity;
  static defaultExplosionRadius = 100;
  static defaultDamage = 5;
  static TUNNEL = 42; // The radius of what it digs out of rock. Much more, and no roof would hold over it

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
    wade(this, 0.05);
    this.fuel = max(this.fuel - 0.5, 0); // Decrease fuel

    // Create thrust particles
    if (this.isWet) {
      Bubble.trail(this, 2);
    } else if (this.fuel > 0) {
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
    // Draw fuel bar
    push();
    translate(this.pos.x, this.pos.y - this.size);
    fill(255, 0, 0);
    rect(0, 0, (this.fuel / 100) * this.length, 2);
    pop();
  }

  isBelowMoonSurface() {
    return isRock(this.pos);
  }

  enemies() {
    return [alienKing, alienQueen, ...flyingAliens(), ...Nest.nests, ...AlienFortress.fortresses];
  }

  checkCollision() {
    // Check collision with moon surface
    if (touchesSurface(this.pos, this.size / 2)) return true;
    // Check collision with aliens, nests, etc. - use squared distance
    if (this.enemies().some(target => overlaps(this, target))) return true;
    // Check collision with plants (use currentSize for precision)
    return AlienPlant.plants.some(plant => plant.touches(this));
  }

  explode() {
    this.active = false;
    explosions.push(new Explosion(this.pos, this.explosionRadius * 2, color(255, 0, 0), color(255, 100, 0)));
    soundManager.play('missileImpact');
    if (isRock(this.pos) || touchesSurface(this.pos, this.size)) blastRock(this.pos, this.vel, Missile.TUNNEL, { width: 110, depth: 50 });

    // Damage nearby entities
    this.damageNearbyEntities();
    // Switch camera back to ship
    cameraFollowsMissile = false;
  }

  damageNearbyEntities() {
    for (const target of [...this.enemies(), ...MoonBase.moonBases]) {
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

  // In a cave it starts along the middle, the way the ship leans or else moves. Upwards it would only hit the roof
  static alongCave() {
    const lean = cos(ship.angle), way = (Math.abs(lean) > 0.15 ? lean : ship.vel.x) < 0 ? -1 : 1;
    const x = ship.pos.x + way * ship.size, { roof, floor } = airAt({ x, y: ship.pos.y });
    const missile = new Missile(createVector(x, (Math.max(roof, floor - 120) + floor) / 2), 10);
    missile.vel.set(way * 5, 0);
    return missile;
  }

  static launchMissile() {
    if (activeMissile && activeMissile.active) {
      activeMissile.explode(); // Destroy the current active missile
      return; // Return without launching a new missile
    }

    const currentTime = GameTimer.now;
    if (!cameraFollowsMissile && currentTime - this.lastLaunchTime >= this.cooldownTime) {
      activeMissile = isUnderground(ship.pos) ? Missile.alongCave() : new Missile(ship.pos.copy().add(0, -ship.size), 10);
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
      drawAt(activeMissile.pos, () => activeMissile.draw());
    }
  }
}
