class BaseDrone extends Drone {
  constructor(pos, vel, size, homeBase) {
    super(pos, vel, size);
    this.homeBase = homeBase;
    this.patrolRadius = homeBase.dronePatrolRadius;
    this.speed = 1.5;
    this.bombCooldown = 240; // 4 seconds between bombs
    this.bombTimer = 0;
    this.targetAcquisitionRange = 250;
    this.currentTarget = null;
    this.patrolAngle = random(TWO_PI);
    this.patrolSpeed = 0.01;
  }

  update() {
    // AI behavior first
    this.updateAI();

    // Apply wind
    this.applyWind();

    // Update position (Entity.update() without Drone input handling)
    this.pos.add(this.vel);

    // Handle bomb timer
    this.bombTimer = max(0, this.bombTimer - 1);

    // Check collision with surfaces or enemies
    if (this.checkCollision()) {
      this.destroy();
    }

    // Freeze burst defense
    updateBurst(this);
    if (this.burstDefenseCooldown <= 0 && this.hasTargetsInBurstRange()) freezeBurst(this);
  }

  updateAI() {
    // Find closest target
    this.currentTarget = this.findClosestTarget();

    if (this.currentTarget) {
      // Move toward target
      this.moveTowardTarget();

      // Try to drop bomb if above target
      if (this.bombTimer === 0 && this.isAboveTarget()) {
        this.dropBomb();
        this.bombTimer = this.bombCooldown;
      }
    } else {
      // Patrol around home base
      this.patrol();
    }

    // Constrain to patrol area
    this.constrainToPatrolArea();
  }

  findClosestTarget() {
    let closestTarget = null;
    let closestDist = Infinity;

    const checkEntity = entity => {
      if (entity && entity.pos) {
        const d = worldDist(this.pos, entity.pos);
        if (d < closestDist && d < this.targetAcquisitionRange) {
          closestTarget = entity;
          closestDist = d;
        }
      }
    };

    // Check all hostile entities
    Alien.aliens.forEach(checkEntity);
    Destroyer.destroyers.forEach(checkEntity);
    Zapper.zappers.forEach(checkEntity);
    Hunter.hunters.forEach(checkEntity);
    Nest.nests.forEach(checkEntity);
    AlienFortress.fortresses.forEach(checkEntity);

    return closestTarget;
  }

  moveTowardTarget() {
    if (!this.currentTarget || !this.currentTarget.pos) return;

    const targetPos = this.currentTarget.pos.copy();
    // Hover above target
    targetPos.y -= 50;

    const direction = vectorTo(this.pos, targetPos);
    direction.limit(this.speed);
    this.vel.add(direction).limit(this.speed);
  }

  isAboveTarget() {
    if (!this.currentTarget || !this.currentTarget.pos) return false;

    const horizontalDist = abs(wrapDx(this.pos.x - this.currentTarget.pos.x));
    const verticalDist = this.currentTarget.pos.y - this.pos.y;

    return horizontalDist < 30 && verticalDist > 0 && verticalDist < 200;
  }

  patrol() {
    // Patrol in a circle around the base
    this.patrolAngle += this.patrolSpeed;

    const baseCenter = createVector(this.homeBase.pos.x + this.homeBase.width / 2, this.homeBase.pos.y - 100);

    const targetPatrolPos = createVector(
      baseCenter.x + cos(this.patrolAngle) * (this.patrolRadius * 0.5),
      baseCenter.y + sin(this.patrolAngle) * (this.patrolRadius * 0.3)
    );

    const direction = vectorTo(this.pos, targetPatrolPos);
    direction.limit(this.speed * 0.5);
    this.vel.add(direction).limit(this.speed * 0.5);
  }

  constrainToPatrolArea() {
    // base.pos.x is now already at center
    const baseCenter = createVector(this.homeBase.pos.x, this.homeBase.pos.y);

    // Use squared distance to avoid sqrt
    const distFromBaseSq = distanceSq(this.pos, baseCenter);
    const patrolRadiusSq = this.patrolRadius * this.patrolRadius;

    if (distFromBaseSq > patrolRadiusSq) {
      const direction = vectorTo(this.pos, baseCenter);
      direction.setMag(this.speed);
      this.vel = direction;
    }
  }

  checkCollision() {
    return super.checkCollision();
  }

  destroy() {
    this.active = false;
    explosions.push(new Explosion(this.pos, 20));
    soundManager.play('shipBomb');

    // Notify home base
    if (this.homeBase) {
      this.homeBase.onDroneDestroyed();
    }
  }

  handleInput() {
    // BaseDrone is AI-controlled, no input handling
  }
}
