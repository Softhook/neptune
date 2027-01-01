class Destroyer extends Hunter {
  static destroyers = [];

  constructor(pos, vel, size = 30, shootingRange = 200) {
    super(pos, vel, size, shootingRange);
    this.uniqueId = `destroyer-${this.id}`;
    this.color = color(153, 255, 204);
    this.target = null;
    this.hoverHeight = 100; // Height to hover above targets
    this.maxSpeed = 2;
    this.acceleration = 0.1;
    this.health = 10; // Keeping original health

    // Inherit pulsing behavior from Hunter
    this.pulsePhase = 0;
    this.pulseSpeed = 0.1;
    this.maxPulseSize = 1.2;

    // New properties for shifting behavior
    this.shiftingDistance = 100; // Total distance to shift left and right
    this.shiftingSpeed = 1; // Speed of the shifting movement
    this.shiftPhase = 0; // Phase of the shifting motion
    this.isOverTarget = false; // Flag to check if destroyer is over the target
  }

  update() {
    const moveFactor = this.preUpdateMovement();
    this.updatePulse();
    this.updateMovement(moveFactor);
    this.checkShootingOpportunity();
  }

  updatePulse() {
    this.pulsePhase += this.pulseSpeed;
    if (this.pulsePhase > TWO_PI) {
      this.pulsePhase -= TWO_PI;
    }
  }

  updateMovement(moveFactor = 1) {
    if (!this.target || !this.isValidTarget(this.target)) {
      this.target = this.findNewTarget();
      this.isOverTarget = false;
    }

    if (this.target) {
      const targetPos = this.getTargetPosition();
      const direction = vectorTo(this.pos, targetPos);
      const distance = direction.mag();

      if (distance > 50) {
        // Not yet over target
        this.isOverTarget = false;
        direction.normalize();
        direction.mult(this.acceleration * moveFactor);
        this.vel.add(direction);
        this.vel.limit(this.maxSpeed * moveFactor);
        this.pos.add(this.vel);
      } else {
        // Over target, start shifting
        this.isOverTarget = true;
        this.vel.set(0, 0);
        this.pos.y = targetPos.y; // Maintain hover height

        // Smooth left-right movement using sine function
        this.shiftPhase += this.shiftingSpeed * 0.05 * moveFactor;
        const shiftX = (sin(this.shiftPhase) * this.shiftingDistance) / 2;
        this.pos.x = targetPos.x + shiftX;
      }
    }
  }

  draw() {
    if (Scene3D.active) return;
    push();
    translate(this.pos.x, this.pos.y);

    const pulseSize = map(sin(this.pulsePhase), -1, 1, 1, this.maxPulseSize);
    const currentSize = this.size * pulseSize;

    fill(this.color);
    ellipse(0, 0, currentSize, currentSize);

    pop();
  }

  findNewTarget() {
    const possibleTargets = [...MoonBase.moonBases, ...turrets, ...Shield.shields, ...DrillRig.rigs];

    // Add active player drone
    if (activeDrone && activeDrone.active) {
      possibleTargets.push(activeDrone);
    }

    // Add base defense drones
    for (const base of MoonBase.moonBases) {
      if (base.drone && base.drone.active) {
        possibleTargets.push(base.drone);
      }
    }

    return possibleTargets.reduce(
      (closest, current) => {
        const d = worldDist(this.pos, current.pos);
        return d < closest.dist ? { target: current, dist: d } : closest;
      },
      { target: null, dist: Infinity }
    ).target;
  }

  isValidTarget(target) {
    return (
      (target instanceof MoonBase && MoonBase.moonBases.includes(target)) ||
      (target instanceof Turret && turrets.includes(target)) ||
      (target instanceof Shield && Shield.shields.includes(target)) ||
      (target instanceof DrillRig && DrillRig.rigs.includes(target)) ||
      (target instanceof Drone && target.active)
    );
  }

  getTargetPosition() {
    if (!this.target) return null;
    const targetCenter = this.getTargetCenter();
    return createVector(targetCenter.x, targetCenter.y - this.hoverHeight);
  }

  getTargetCenter() {
    if (this.target instanceof MoonBase) {
      return createVector(this.target.pos.x + this.target.width / 2, this.target.pos.y + this.target.height / 2);
    }
    return this.target.pos.copy();
  }

  checkShootingOpportunity() {
    if (this.target && this.shootCooldown <= 0 && this.isOverTarget) {
      this.shoot();
    }
    this.updateShootCooldown();
  }

  shoot() {
    const targetCenter = this.getTargetCenter();
    const bulletVel = vectorTo(this.pos, targetCenter).normalize().mult(5);
    Bullet.addBullet(this.pos.copy(), bulletVel, 5, false);
    soundManager.play('alienShooting');
    this.shootCooldown = random(60, 120); // Keeping original shooting rate
  }

  takeDamage(amount) {
    this.health -= amount;
    return this.health <= 0;
  }

  static spawnDestroyer() {
    const spawnPos = createVector(random(worldWidth), -50);
    const spawnVel = createVector(random(-1, 1), random(1, 2));
    const newDestroyer = new Destroyer(spawnPos, spawnVel);
    Destroyer.destroyers.push(newDestroyer);
    soundManager.play('destroyerSpawned');
    announcer.speak(`Destroyer`, 0, 0, 1000);
    debug.log(`Spawned ${newDestroyer.uniqueId} at position ${newDestroyer.pos.x.toFixed(0)}, ${newDestroyer.pos.y.toFixed(0)}`);
    return newDestroyer;
  }

  static updateDestroyers() {
    for (let i = Destroyer.destroyers.length - 1; i >= 0; i--) {
      const destroyer = Destroyer.destroyers[i];
      destroyer.update();

      if (destroyer.health <= 0) {
        explosions.push(new Explosion(destroyer.pos, destroyer.size, color(153, 255, 204), color(0, 255, 0)));
        money += 150;
        soundManager.play('alienDestruction');
        debug.log(`${destroyer.uniqueId} destroyed`);
        Destroyer.destroyers.splice(i, 1);
      }
    }
  }

  static drawDestroyers() {
    for (const destroyer of Destroyer.destroyers) {
      if (isInView(destroyer.pos, destroyer.size)) {
        destroyer.draw();
      }
    }
  }
}
