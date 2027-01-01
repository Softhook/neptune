class Turret extends Entity {
  static defaultHealth = 4;
  static defaultRange = 200;
  static ShootCooldown = 120;

  constructor(pos) {
    super(pos, createVector(0, 0), 20);
    this.shootCooldown = 0;
    this.maxShootCooldown = Turret.ShootCooldown;
    this.range = Turret.defaultRange;
    this.angle = -PI / 2; // Default angle pointing upwards
    this.health = Turret.defaultHealth;
    this.accuracy = 0.04; // 0.1 = 18 degrees deviation, lower means more accurate

    // Freeze Burst properties
    this.burstDefenseRadius = Turret.defaultRange;
    this.burstDefenseCooldown = 0;
    this.burstDefenseMaxCooldown = 300; // 5 seconds cooldown
    this.freezeDuration = 180; // 3 seconds frozen
    this.burstDefenseAnimationFrames = 30;
    this.currentBurstFrame = 0;
  }

  update() {
    if (this.shootCooldown > 0) {
      this.shootCooldown--;
    }
    updateBurst(this);

    const closestTarget = this.findClosestTarget();
    if (closestTarget) {
      if (this.burstDefenseCooldown <= 0) {
        freezeBurst(this);
      }
      // Ensure the target has a valid position
      const targetPos = this.getTargetPosition(closestTarget);
      if (targetPos) {
        this.angle = vectorTo(this.pos, targetPos).heading();
        if (this.shootCooldown <= 0) {
          this.shoot(closestTarget);
        }
      }
    }
  }

  draw() {
    if (Scene3D.active) return;
    push();
    translate(this.pos.x, this.pos.y);
    fill(200);
    triangle(0, -10, -10, 10, 10, 10);
    pop();

    drawBurst(this);
  }

  findClosestTarget() {
    let closestTarget = null;
    let closestDist = Infinity;

    const checkEntity = entity => {
      if (entity && entity.pos) {
        const d = worldDist(this.pos, entity.pos);
        if (d < closestDist && d < this.range) {
          closestTarget = entity;
          closestDist = d;
        }
      }
    };

    // Prioritize fortresses first (highest threat)
    for (const fortress of AlienFortress.fortresses) {
      checkEntity(fortress);
    }
    if (closestTarget) return closestTarget; // Return fortress if found

    // Then prioritize nests
    for (const nest of Nest.nests) {
      checkEntity(nest);
    }
    if (closestTarget) return closestTarget; // Return nest if found

    Alien.aliens.forEach(checkEntity);
    Destroyer.destroyers.forEach(checkEntity);
    Zapper.zappers.forEach(checkEntity);
    Hunter.hunters.forEach(checkEntity);
    Nest.nests.forEach(checkEntity);

    AlienWorm.worms.forEach(worm => {
      if (worm && worm.segments && worm.segments.length > 0) {
        checkEntity({ pos: worm.segments[0].pos });
      }
    });

    return closestTarget;
  }

  getTargetPosition(target) {
    if (target instanceof AlienWorm) {
      return target.segments[0].pos;
    } else if (target instanceof AlienFortress) {
      return createVector(target.pos.x + target.size / 2, target.pos.y + target.size / 2);
    } else if (target instanceof Nest) {
      return createVector(target.pos.x + target.size / 2, target.pos.y + target.size / 2);
    } else if (target && target.pos) {
      return target.pos;
    }
    return null;
  }

  shoot(target) {
    const targetPos = this.getTargetPosition(target);
    if (!targetPos) return;

    const bulletVel = vectorTo(this.pos, targetPos).normalize().mult(6);

    // Add randomness to bullet direction
    const randomAngle = random(-PI * this.accuracy, PI * this.accuracy);
    bulletVel.rotate(randomAngle);

    Bullet.addBullet(this.pos.copy(), bulletVel, 5, true);

    this.shootCooldown = this.maxShootCooldown;
  }

  static updateTurrets() {
    for (let i = turrets.length - 1; i >= 0; i--) {
      if (turrets[i]) {
        turrets[i].update();
        if (turrets[i].health <= 0) {
          explosions.push(new Explosion(turrets[i].pos, 30, color(0, 255, 255), color(0, 100, 100)));
          turrets.splice(i, 1);
        }
      }
    }
  }
}
