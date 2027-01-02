// The player's own drone and those that guard bases
const flyingDrones = () => [activeDrone, ...MoonBase.moonBases.map(base => base.drone)].filter(drone => drone && drone.active);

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
    if (isUnderground(this.pos)) this.keepOffRock();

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
      if (this.bombTimer === 0 && this.isAboveTarget() && !isUnderground(this.pos)) { // In a cave they would bring the roof down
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
    const targets = [...flyingAliens(), ...Nest.nests, ...AlienFortress.fortresses];
    return closestTo(this.pos, inSight(this.pos, targets, this.targetAcquisitionRange));
  }

  moveTowardTarget() {
    if (!this.currentTarget || !this.currentTarget.pos) return;

    const targetPos = this.currentTarget.pos.copy();
    // Hover above target
    targetPos.y -= 50;
    if (isUnderground(this.pos)) targetPos.y = Math.max(targetPos.y, airAt(this.pos).roof + this.size);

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

    const baseCenter = createVector(this.homeBase.pos.x, this.homeBase.pos.y - 100);

    const targetPatrolPos = createVector(
      baseCenter.x + cos(this.patrolAngle) * (this.patrolRadius * 0.5),
      baseCenter.y + sin(this.patrolAngle) * (this.patrolRadius * 0.3)
    );

    const direction = vectorTo(this.pos, isUnderground(this.homeBase.pos) ? this.cavePatrolPos(targetPatrolPos.x) : targetPatrolPos);
    direction.limit(this.speed * 0.5);
    this.vel.add(direction).limit(this.speed * 0.5);
  }

  // In a cave it goes back and forth half way up, as far as it can see from the base
  cavePatrolPos(x) {
    const middleAt = (along, y) => {
      const { roof, floor } = airAt({ x: along, y });
      return createVector(along, (Math.max(roof, floor - 120) + floor) / 2);
    };
    const { pos } = this.homeBase, home = middleAt(pos.x, pos.y - 10), goal = middleAt(x, home.y);
    const beyond = { x: x + Math.sign(x - home.x) * 25, y: goal.y };
    return canSee(home, beyond) && canSee(this.pos, goal) ? goal : home;
  }

  keepOffRock() {
    const { roof, floor } = airAt(this.pos), gap = this.size;
    this.pos.y = floor - roof > gap * 2 ? constrain(this.pos.y, roof + gap, floor - gap) : (roof + floor) / 2;
    const wall = touchesCave(this.pos, this.size * 0.75);
    if (wall) this.pos.add(wall.x * wall.depth, wall.y * wall.depth);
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
