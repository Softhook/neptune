class Wingman extends Ship {
  static wingmen = [];
  static MAX_WINGMEN = 0;
  static spawnCooldown = 300; // 5 seconds at 60 fps
  static canSpawn = true;

  constructor(pos, vel, size) {
    super(pos, vel, size);
    this.targetPosition = null;
    this.state = 'follow';
    this.attackRange = 300;
    this.defendRange = 200;
    this.shootCooldown = 0;
    this.bombCooldown = 0;
    this.bombCooldownTime = 300;
    this.health = 150;
    this.maxHealth = 150;
    this.isActive = false;
    this.maxSpeed = random(1.8, 2.3);
    this.cautionDistance = 200;
    this.minAltitude = 30;
    this.arrivalThreshold = 5;
    this.maxForce = 0.09;
    this.thrustPower = 0.09;
    this.isThrusting = false;
    this.stuckTimer = 0;
    this.stuckThreshold = 60;
    this.correctionDuration = 30;
    this.isCorrectingStuckState = false;

    this.hoverOffset = createVector(0, 0);
    this.hoverAngle = 0;
    this.hoverSpeed = 0.05;
    this.hoverRadius = 30;
    this.wingmanIndex = 0;

    this.currentTarget = null;
    this.targetAngle = 0;
    this.bulletSpeed = 10;

    this.healthBarWidth = 30;
    this.healthBarHeight = 3;
    this.healthBarOffset = 20; // Distance above the wingman
  }

  static updateWingmen() {
    for (const wingman of [...Wingman.wingmen]) {
      wingman.update(); // Which may remove it
    }
  }

  static drawWingmen() {
    for (const wingman of Wingman.wingmen) {
      wingman.draw();
    }
  }

  handleInput() {}

  update() {
    if (this.isActive) {
      this.updateAI();
      this.applyBehaviors();
      this.checkIfStuck();
      this.ensureAboveSurface();
      super.update();

      if (this.shootCooldown > 0) this.shootCooldown--;
      if (this.bombCooldown > 0) this.bombCooldown--;

      this.checkCollisions();
      this.performAction();
    }
  }

  updateAI() {
    const playerPos = this.getPlayerPosition();

    if (ship.isLanded) {
      this.state = 'hover';
      this.targetPosition = this.calculateHoverPosition(playerPos);
    } else {
      const nearestEnemy = this.findNearestEnemy();
      // Use squared distance for comparisons to avoid sqrt
      const distSqToPlayer = distanceSq(this.pos, playerPos);

      if (nearestEnemy) {
        const distSqToEnemy = distanceSq(this.pos, nearestEnemy.pos);
        const attackRangeSq = this.attackRange * this.attackRange;

        if (distSqToEnemy < attackRangeSq) {
          this.state = 'attack';
          this.targetPosition = nearestEnemy.pos;
        } else if (distSqToPlayer > this.defendRange * this.defendRange) {
          this.state = 'follow';
          this.targetPosition = playerPos;
        } else {
          this.state = 'defend';
          this.targetPosition = this.calculateDefendPosition(playerPos);
        }
      } else if (distSqToPlayer > this.defendRange * this.defendRange) {
        this.state = 'follow';
        this.targetPosition = playerPos;
      } else {
        this.state = 'defend';
        this.targetPosition = this.calculateDefendPosition(playerPos);
      }

      const bombTarget = this.findBombTarget();
      if (bombTarget) {
        this.state = 'bomb';
        const targetPos = bombTarget instanceof AlienWorm ? bombTarget.segments[1].pos : bombTarget.pos;
        this.targetPosition = createVector(targetPos.x, targetPos.y - 100);
      }
    }

    if (this.currentTarget) {
      const angleToTarget = vectorTo(this.pos, this.currentTarget.pos).heading();
      let angleDifference = angleToTarget - this.angle;
      angleDifference = ((angleDifference + PI) % TWO_PI) - PI; // Normalize to -PI to PI
      this.angle += angleDifference * 0.1; // Gradually turn towards target
    }

    this.updateTargeting();
  }

  updateTargeting() {
    this.currentTarget = this.findNearestEnemy();
    if (this.currentTarget) {
      const targetDirection = vectorTo(this.pos, this.currentTarget.pos);
      this.targetAngle = targetDirection.heading();
    } else {
      this.targetAngle = this.state === 'hover' ? this.angle : this.vel.heading();
    }
  }

  getPlayerPosition() {
    return isWalking && !astronaut.isInShip ? astronaut.pos : ship.pos;
  }

  calculateHoverPosition(playerPos) {
    const hoverDistance = ship.size * 2;
    const baseAngle = (this.wingmanIndex * PI) / 2;
    const x = playerPos.x + cos(baseAngle) * hoverDistance;
    const y = playerPos.y + sin(baseAngle) * hoverDistance;
    return createVector(x, y);
  }

  applyBehaviors() {
    let desiredVelocity;

    if (this.state === 'hover') {
      desiredVelocity = this.hover(this.targetPosition);
    } else {
      desiredVelocity = this.seek(this.targetPosition);
    }

    desiredVelocity.add(this.separate());

    // Apply terrain avoidance with higher priority
    const terrainAvoidance = this.avoidTerrain();
    terrainAvoidance.mult(2); // Increase the weight of terrain avoidance
    desiredVelocity.add(terrainAvoidance);

    const steer = p5.Vector.sub(desiredVelocity, this.vel);
    steer.limit(this.maxForce);

    this.vel.add(steer);

    // Apply minimum altitude constraint
    this.ensureAboveSurface();

    if (this.state !== 'hover') {
      if (this.vel.mag() < this.maxSpeed * 0.8) {
        this.applyThrust();
      } else {
        this.isThrusting = false;
      }
    }

    this.vel.limit(this.state === 'hover' ? this.maxSpeed * 0.5 : this.maxSpeed);

    let angleDiff = this.targetAngle - this.angle;
    angleDiff = ((angleDiff + PI) % TWO_PI) - PI;
    this.angle += angleDiff * 0.1;
  }

  hover(target) {
    const desired = vectorTo(this.pos, target);
    const d = desired.mag();

    if (d < this.arrivalThreshold) {
      this.hoverAngle += this.hoverSpeed;
      this.hoverOffset.x = cos(this.hoverAngle) * this.hoverRadius;
      this.hoverOffset.y = sin(this.hoverAngle) * this.hoverRadius;
      desired.add(this.hoverOffset);
    }

    desired.setMag(this.maxSpeed * 0.5);
    return desired;
  }

  seek(target) {
    const desired = vectorTo(this.pos, target);
    const d = desired.mag();

    if (d < this.arrivalThreshold) {
      return createVector(0, 0);
    } else if (d < this.cautionDistance) {
      const m = map(d, 0, this.cautionDistance, 0, this.maxSpeed);
      desired.setMag(m);
    } else {
      desired.setMag(this.maxSpeed);
    }

    return desired;
  }

  separate() {
    const desiredSeparation = this.size * 2;
    const sum = createVector();
    let count = 0;

    // Pre-calculate squared separation distance to avoid sqrt in distance checks
    const separationSq = desiredSeparation * desiredSeparation;

    for (const other of [...Alien.aliens, ...Hunter.hunters, ...Zapper.zappers, ...Destroyer.destroyers]) {
      // Use squared distance for performance (avoids expensive sqrt)
      const dx = wrapDx(this.pos.x - other.pos.x);
      const dy = this.pos.y - other.pos.y;
      const distSq = dx * dx + dy * dy;

      if (distSq > 0 && distSq < separationSq) {
        const d = Math.sqrt(distSq); // Only calculate sqrt when needed
        const diff = vectorTo(other.pos, this.pos);
        diff.normalize();
        diff.div(d);
        sum.add(diff);
        count++;
      }
    }

    if (count > 0) {
      sum.div(count);
      sum.setMag(this.maxSpeed);
      const steer = p5.Vector.sub(sum, this.vel);
      steer.limit(0.3);
      return steer;
    }
    return createVector();
  }

  avoidTerrain() {
    const lookAhead = this.vel.copy().setMag(100); // Increased look-ahead distance
    const futurePos = p5.Vector.add(this.pos, lookAhead);
    const surfaceY = getCachedSurfaceYAtX(futurePos.x);

    if (futurePos.y > surfaceY - this.minAltitude * 2) {
      // Increased safety margin
      const avoidForce = createVector(0, -1).setMag(this.maxSpeed);
      return avoidForce;
    }

    return createVector(0, 0); // No force if not near terrain
  }

  performAction() {
    if (this.currentTarget && this.canShootTarget()) {
      this.attackBehavior();
    }

    if (this.state === 'bomb') {
      this.bombBehavior();
    }
  }

  canShootTarget() {
    if (!this.currentTarget) {
      return false;
    }

    // Use squared distance to avoid sqrt
    const distanceToTargetSq = distanceSq(this.currentTarget.pos, this.pos);
    const attackRangeSq = this.attackRange * this.attackRange;

    const angleToTarget = vectorTo(this.pos, this.currentTarget.pos).heading();
    let angleDifference = (angleToTarget - this.angle + TWO_PI) % TWO_PI;
    if (angleDifference > PI) angleDifference = TWO_PI - angleDifference;

    return distanceToTargetSq <= attackRangeSq && angleDifference < 0.3;
  }

  attackBehavior() {
    if (this.shootCooldown <= 0) {
      this.shoot();
      this.shootCooldown = 30;
    }
  }

  shoot() {
    if (this.currentTarget) {
      const bulletSpawnPos = this.calculateBulletSpawnPosition();
      const targetPos = this.currentTarget.pos.copy();

      targetPos.x += random(-20, 20);
      targetPos.y += random(-20, 20);

      const bulletVel = vectorTo(bulletSpawnPos, targetPos).normalize().mult(this.bulletSpeed);
      Bullet.addBullet(bulletSpawnPos, bulletVel, 5, true);
    }
  }

  bombBehavior() {
    if (this.bombCooldown <= 0) {
      const targetBelow = this.findBombTarget();
      if (targetBelow) {
        this.dropBomb();
        this.bombCooldown = this.bombCooldownTime;
      }
    }
  }

  dropBomb() {
    const bombPos = this.pos.copy();
    const bombVel = createVector(0, 2);
    bombVel.x = random(-0.5, 0.5);
    bombs.push(new Bomb(bombPos, bombVel, 10));
  }

  checkCollisions() {
    for (const alien of Alien.aliens) {
      // Use squared distance to avoid sqrt
      if (overlaps(this, alien)) {
        this.takeDamage(10);
        break;
      }
    }
  }

  takeDamage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      this.crash();
    }
  }

  crash() {
    if (this.isActive) {
      this.isActive = false;
      explosions.push(new Explosion(this.pos, this.size * 2));
      soundManager.play('shipDestruction');
      const index = Wingman.wingmen.indexOf(this);
      if (index > -1) {
        Wingman.wingmen.splice(index, 1);
      }
      announcer.speak(`Wingman down`, 0, 1);

      // Start the spawn cooldown when the wingman is destroyed
      Wingman.canSpawn = false;
      GameTimer.create('wingmanReady', () => (Wingman.canSpawn = true), Wingman.spawnCooldown * STEP_MS);
    }
  }

  draw() {
    if (this.isActive) {
      if (!Scene3D.active) {
        push();
        translate(this.pos.x, this.pos.y);
        rotate(this.angle);

        fill(200);
        triangle(-this.size / 2, -this.size / 2, this.size, 0, -this.size / 2, this.size / 2);

        if (this.state === 'bomb') {
          fill(0, 0, 255);
          ellipse(0, 0, this.size / 4);
        }

        if (this.currentTarget) {
          fill(255, 0, 0);
          ellipse(0, 0, this.size / 4);
        }
        pop();
      }

      this.drawHealthBar();
    }
  }

  drawHealthBar() {
    push();
    translate(this.pos.x, this.pos.y - this.size - this.healthBarOffset);

    // Draw background of health bar
    fill(255, 0, 0);
    rect(0, 0, this.healthBarWidth, this.healthBarHeight);
    // Draw health
    fill(200);
    const healthWidth = map(this.health, 0, this.maxHealth, 0, this.healthBarWidth);
    rect(0, 0, healthWidth, this.healthBarHeight);

    pop();
  }

  checkIfStuck() {
    const nearSurface = this.pos.y + this.size / 2 > getCachedSurfaceYAtX(this.pos.x) - 10;
    const movingSlowly = this.vel.mag() < 0.2;
    const velocityStagnant = this.vel.mag() < 0.2 && this.stuckTimer > 20;

    if ((nearSurface && movingSlowly) || velocityStagnant) {
      this.stuckTimer++;
      if (this.stuckTimer >= this.stuckThreshold) {
        this.initiateStuckCorrection();
      }
    } else {
      this.stuckTimer = 0;
    }
  }

  initiateStuckCorrection() {
    this.isCorrectingStuckState = true;
    this.correctionDuration = 30;
  }

  findNearestEnemy() {
    let nearest = null;
    let minDistSq = Infinity;
    const attackRangeSq = this.attackRange * this.attackRange;
    const enemies = [...Alien.aliens, ...Hunter.hunters, ...Zapper.zappers, ...Destroyer.destroyers, ...AlienFortress.fortresses];

    for (const enemy of enemies) {
      // Use squared distance to avoid sqrt
      const distSq = distanceSq(this.pos, enemy.pos);
      if (distSq < minDistSq && distSq < attackRangeSq) {
        minDistSq = distSq;
        nearest = enemy;
      }
    }

    return nearest;
  }

  findBombTarget() {
    const targets = [...Nest.nests, ...AlienFortress.fortresses, ...AlienWorm.worms];
    let nearestTarget = null;
    let minDistSq = Infinity;
    const attackRangeSq = this.attackRange * this.attackRange;

    for (const target of targets) {
      const targetPos = target instanceof AlienWorm ? target.segments[1].pos : target.pos;
      // Use squared distance to avoid sqrt
      const distSq = distanceSq(this.pos, targetPos);
      if (distSq < minDistSq && distSq < attackRangeSq) {
        minDistSq = distSq;
        nearestTarget = target;
      }
    }

    return nearestTarget;
  }

  calculateDefendPosition(playerPos) {
    const angle = random(TWO_PI);
    const x = playerPos.x + cos(angle) * this.defendRange;
    const y = playerPos.y + sin(angle) * this.defendRange;
    return createVector(x, y);
  }

  calculateBulletSpawnPosition() {
    const spawnPos = this.pos.copy();
    spawnPos.add(p5.Vector.fromAngle(this.angle, this.size));
    return spawnPos;
  }

  applyThrust() {
    if (!this.isZapped) {
      const thrust = p5.Vector.fromAngle(this.angle, this.thrustPower);
      this.vel.add(thrust);

      if (this.isLanded) {
        this.takeOff();
      }

      this.isThrusting = true;
    } else {
      this.isThrusting = false;
    }
  }

  takeOff() {
    this.isLanded = false;
    this.vel.set(0, -1); // Initial upward velocity
    this.pos.y -= 1; // Slight boost to ensure takeoff
  }

  land(surfaceY) {
    this.pos.y = surfaceY - this.size / 2;
    this.vel.set(0, 0);
    this.isLanded = true;
  }

  getSurfaceY() {
    return getCachedSurfaceYAtX(this.pos.x);
  }

  aCrashOrAlanding() {
    return this.vel.mag() < 1; // Consider it a landing if velocity is low
  }

  checkImpact() {
    const surfaceY = this.getSurfaceY();
    if (this.pos.y + this.size / 2 > surfaceY) {
      if (this.aCrashOrAlanding()) {
        this.land(surfaceY);
        return true;
      } else {
        this.crash();
        return false;
      }
    }
    return false;
  }

  ensureAboveSurface() {
    const surfaceY = getCachedSurfaceYAtX(this.pos.x);
    const minHeight = surfaceY - this.minAltitude;

    if (this.pos.y > minHeight) {
      this.pos.y = minHeight;
      if (this.vel.y > 0) {
        this.vel.y = -this.vel.y; // Bounce off the surface
      }
    }
  }

  handlePodInteraction() {
    // Wingmen don't interact with pods
  }

  shootBomb() {
    // Wingmen don't shoot bombs directly
  }

  static spawnWingman() {
    if (Wingman.canSpawn && Wingman.wingmen.length < Wingman.MAX_WINGMEN) {
      energy -= 200;
      let spawnPos;

      if (isWalking && !astronaut.isInShip) {
        // Spawn near astronaut
        spawnPos = createVector(
          astronaut.pos.x + random(-50, 50),
          astronaut.pos.y - 50 // Spawn slightly above the astronaut
        );
      } else {
        // Spawn near ship
        spawnPos = createVector(ship.pos.x, ship.pos.y);
      }

      const newWingman = new Wingman(spawnPos, createVector(0, 0), 14);
      newWingman.health = newWingman.maxHealth;
      newWingman.isActive = true;
      newWingman.wingmanIndex = Wingman.wingmen.length;
      Wingman.wingmen.push(newWingman);

      announcer.speak(`Wingman deployed`, 0, 1);
    }
  }

  static missionSpawn() {
    for (let i = 0; i < 10; i++) {
      const spawnPos = createVector(ship.pos.x, ship.pos.y);
      const newWingman = new Wingman(spawnPos, createVector(0, 0), 14);
      newWingman.health = newWingman.maxHealth;
      newWingman.isActive = true;
      newWingman.wingmanIndex = i;
      Wingman.wingmen.push(newWingman);
    }
  }

  static resetWingmen() {
    Wingman.wingmen = [];
    Wingman.canSpawn = true;
  }
}
