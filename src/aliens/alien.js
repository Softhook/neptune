// Every alien in the air, apart from the queen and king
const flyingAliens = () => [...Alien.aliens, ...Hunter.hunters, ...Zapper.zappers, ...Destroyer.destroyers];

class Alien extends Entity {
  static totalAliens = 0;
  static MAX_ALIENS = 100;
  static aliens = [];
  static defaultAttackFrequency = 8200;
  static lastAttackAnnouncementTime = -Infinity;
  static ATTACK_ANNOUNCEMENT_COOLDOWN = 3600;
  static defaultDefensiveFrequency = 12000;
  static lastDefensiveAnnouncementTime = -Infinity;
  static lastDefensiveTriggerFrame = 0;
  static DEFENSIVE_ANNOUNCEMENT_COOLDOWN = 3600;

  constructor(pos, vel, size, shootingRange = 300, colory) {
    super(pos, vel, size);
    this.id = Alien.totalAliens++;
    this.uniqueId = `alien-${this.id}`;
    this.shootCooldown = 0;
    this.hasGrabbedPod = false;
    this.health = 1 + level;
    this.randomTarget = null;
    this.shootingRange = shootingRange;
    this.speed = random(1.5, 2.5);
    this.color = colory || color(0, 255, 0);

    // Dodge and prediction based on level
    this.dodgeChance = constrain(0.0 + (level - 1) * 0.01, 0, 0.3);
    this.predictionFactor = constrain(0 + (level - 1) * 0.01, 0, 0.5);

    this.attackMode = false;
    this.attackDuration = 0;
    this.lastDodgeTime = 0;
    this.dodgeCooldown = 60;

    // Defensive behavior properties
    this.defensiveMode = false;
    this.defensiveDuration = 0;
    this.assignedNest = null;
    this.defensiveOrbitAngle = random(TWO_PI);
    this.defensiveOrbitRadius = random(80, 150);

    // Freeze burst slow effect tracking
    this.isFrozen = false; // Represents an active slow debuff
    this.freezeTimer = 0;
    this.slowMovementFactor = 1;
    this.slowFireRecoveryFactor = 1;
    this.baseShootCooldownRecovery = 1;
  }

  freeze(duration) {
    this.isFrozen = true;
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this.slowMovementFactor = 0.45;
    this.slowFireRecoveryFactor = 0.5;
  }

  update() {
    const moveFactor = this.preUpdateMovement();

    super.update();
    this.vel.mult(0.98);
    this.pos.y = constrain(this.pos.y, 0, height);

    if (this.attackMode) {
      if (--this.attackDuration <= 0) {
        this.attackMode = false;
      }
    }

    if (this.defensiveMode) {
      if (--this.defensiveDuration <= 0) {
        this.defensiveMode = false;
        this.assignedNest = null;
      }
    }

    if (!this.dodgeBullets(moveFactor)) {
      this.updateBehavior();
    }

    if (this.health > 0) {
      this.checkInteractions();
    }
  }

  updateBehavior() {
    const moveFactor = this.getMovementSlowFactor();
    const targetPos = this.determineTargetPosition();
    if (!targetPos) return;

    const way = wayTo(this, targetPos);
    const direction = vectorTo(this.pos, way).normalize();

    if (way !== targetPos) {
      direction.mult(0.5 * this.speed * moveFactor); // There is rock to go round first
    } else if (this.attackMode) {
      // Use squared distance to avoid sqrt
      const distanceToTargetSq = distanceSq(targetPos, this.pos);
      const desiredDistance = isUnderground(targetPos) ? random(60, 85) : random(150, 220); // They come in after the player
      const speedFactor = 0.5 * this.speed * moveFactor;

      const upperBound = desiredDistance + 50;
      const lowerBound = desiredDistance - 50;
      if (distanceToTargetSq > upperBound * upperBound) {
        direction.mult(speedFactor);
      } else if (distanceToTargetSq < lowerBound * lowerBound) {
        direction.mult(-speedFactor);
      } else {
        direction.rotate(HALF_PI).mult(speedFactor);
      }
    } else if (this.defensiveMode) {
      // Defensive behavior: orbit around assigned nest
      // Use squared distance to avoid sqrt
      const distanceToNestSq = distanceSq(targetPos, this.pos);
      const speedFactor = 0.4 * this.speed * moveFactor;

      const upperBound = this.defensiveOrbitRadius + 30;
      const lowerBound = this.defensiveOrbitRadius - 30;
      if (distanceToNestSq > upperBound * upperBound) {
        // Too far, move closer
        direction.mult(speedFactor);
      } else if (distanceToNestSq < lowerBound * lowerBound) {
        // Too close, move away
        direction.mult(-speedFactor);
      } else {
        // Orbit around the nest
        this.defensiveOrbitAngle += 0.02;
        direction.rotate(HALF_PI).mult(speedFactor);
      }
    } else {
      direction.mult(0.5 * this.speed * moveFactor);
    }

    this.vel.add(direction).limit((this.speed + 3 * Math.tanh(0.2 * (level - 1))) * moveFactor);
  }

  preUpdateMovement() {
    this.updateFreezeState();
    const moveFactor = this.getMovementSlowFactor();
    if (moveFactor < 1) {
      this.vel.mult(moveFactor);
    }
    return moveFactor;
  }

  updateFreezeState() {
    if (!this.isFrozen) {
      return;
    }
    this.freezeTimer--;
    if (this.freezeTimer <= 0) {
      this.resetSlow();
    }
  }

  resetSlow() {
    this.isFrozen = false;
    this.freezeTimer = 0;
    this.slowMovementFactor = 1;
    this.slowFireRecoveryFactor = 1;
  }

  getMovementSlowFactor() {
    return this.slowMovementFactor;
  }

  getShootCooldownRecovery() {
    return this.baseShootCooldownRecovery * this.slowFireRecoveryFactor;
  }

  updateShootCooldown() {
    const recovery = this.getShootCooldownRecovery();
    if (recovery <= 0) {
      return;
    }
    this.shootCooldown = Math.max(0, this.shootCooldown - recovery);
  }

  dodgeBullets(moveFactor = 1) {
    const currentTime = gameFrame;
    if (currentTime - this.lastDodgeTime < this.dodgeCooldown) {
      return false;
    }

    // Throttle expensive bullet checking to every 3rd frame for better performance
    if (gameFrame % 3 !== 0) {
      return false;
    }

    for (const bullet of Bullet.activeObjects) {
      // Use squared distance to avoid sqrt (first check)
      const distSq = distanceSq(this.pos, bullet.pos);

      if (bullet.isPlayerBullet && distSq < 10000 && random() < this.dodgeChance) {
        // 100 * 100 = 10000
        // Only calculate actual distance when we need it for time calculation
        const distance = Math.sqrt(distSq);
        const timeToImpact = distance / bullet.vel.mag();
        const futurePos = p5.Vector.add(bullet.pos, p5.Vector.mult(bullet.vel, timeToImpact));
        this.vel
          .add(
            vectorTo(futurePos, this.pos)
              .normalize()
              .mult(3 * moveFactor)
          )
          .limit(this.speed * 2 * moveFactor);
        this.lastDodgeTime = currentTime;
        return true;
      }
    }
    return false;
  }

  determineTargetPosition() {
    if (this.attackMode) {
      return thePlayer().pos;
    }
    if (this.defensiveMode && this.assignedNest && this.assignedNest.pos) {
      // Calculate orbital position around the nest
      const nestPos = this.assignedNest.pos.copy();
      const orbitOffset = p5.Vector.fromAngle(this.defensiveOrbitAngle).mult(this.defensiveOrbitRadius);
      return nestPos.add(orbitOffset);
    }
    if (this.hasGrabbedPod) {
      return this.findNearestNest();
    }
    if (!pod.pickedUpByAlien) {
      if (this.isClosestToPod()) {
        return pod.pos ? pod.pos.copy() : null;
      }
    }
    return this.getRandomTarget();
  }

  shoot(target) {
    if (this.shootCooldown <= 0 && this.isAboveSurface() && target && target.pos && this.canSee(target)) {
      const predictedPos = this.predictTargetPosition(target);
      const bulletVel = vectorTo(this.pos, predictedPos).normalize().mult(5);
      Bullet.addBullet(this.pos.copy(), bulletVel, 5, false);
      soundManager.play('alienShooting');
      this.shootCooldown = random(60, 120);
    }
  }

  predictTargetPosition(target) {
    if (!target || !target.pos) {
      return this.pos.copy();
    }
    // Use squared distance and only take sqrt when we need it
    const dx = wrapDx(target.pos.x - this.pos.x);
    const dy = target.pos.y - this.pos.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const timeToReach = distance / 5;
    return target.vel ? target.pos.copy().add(target.vel.copy().mult(timeToReach * this.predictionFactor)) : target.pos.copy();
  }

  isAboveSurface() {
    return !isRock(this.pos);
  }

  // In and around caves they only shoot at what they can see
  canSee(target) {
    return !(isUnderground(this.pos) || isUnderground(target.pos)) || hasClearView(this.pos, target.pos);
  }

  findNearestNest() {
    return closestTo(this.pos, Nest.nests)?.pos.copy();
  }

  getRandomTarget() {
    const somewhere = () => {
      const x = random(worldWidth);
      return createVector(x, min(random(height / 4, (3 * height) / 4), getSurfaceYAtX(x) - 60));
    };
    if (!this.randomTarget) {
      this.randomTarget = somewhere();
    } else {
      // Use squared distance for comparison
      const dx = wrapDx(this.pos.x - this.randomTarget.x);
      const dy = this.pos.y - this.randomTarget.y;
      if (dx * dx + dy * dy < 2500 || this.randomTarget.y > getCachedSurfaceYAtX(this.randomTarget.x) - 20) { // Or the ground has risen over it
        // 50 * 50 = 2500
        this.randomTarget = somewhere();
      }
    }
    return this.randomTarget;
  }

  checkInteractions() {
    this.checkPodInteraction();
    this.checkNestInteraction();
    this.checkShootingOpportunity();
  }

  checkPodInteraction() {
    if (!pod || !pod.pos) {
      this.hasGrabbedPod && (this.hasGrabbedPod = false);
      return;
    }

    if (!this.hasGrabbedPod && !pod.isPickedUp()) {
      // Use squared distance to avoid sqrt
      if (overlaps(this, pod)) {
        this.hasGrabbedPod = true;
        pod.updatePickupState('alien');
        soundManager.play('alienPodPickup');
        pod.pos = this.pos.copy();
      }
    } else if (this.hasGrabbedPod) {
      pod.pos = this.pos.copy();
    }
  }

  checkNestInteraction() {
    if (!this.hasGrabbedPod) return;

    for (const nest of Nest.nests) {
      if (!nest || !nest.pos) continue;

      // Use squared distance to avoid sqrt
      if (overlaps(this, nest)) {
        this.hasGrabbedPod = false;
        soundManager.play('alienPodDropOff');
        nest.podsCollected++;

        if (nest.podsCollected % 3 === 0) {
          const aliensToSpawn = level * 2;
          Alien.createAliensAtNest(aliensToSpawn, nest);
          nest.podsCollected = 0;
        }

        placePodOnSurface();
        break;
      }
    }
  }

  checkShootingOpportunity() {
    if (this.shootCooldown <= 0 && this.isAboveSurface()) {
      const target = this.findNearestTarget();
      target && this.shoot(target);
    }
    this.updateShootCooldown();
  }

  findNearestTarget() {
    const targets = [
      ship,
      ...Wingman.wingmen,
      ...(isWalking ? [astronaut] : []),
      ...flyingDrones(),
      ...MoonBase.moonBases,
      ...MoonBase.moonBases.flatMap(base => base.balloons),
      ...turrets
    ];
    return closestTo(this.pos, targets.filter(target => this.canSee(target)), this.shootingRange);
  }

  takeDamage(amount) {
    this.health -= amount;
    return this.health <= 0;
  }

  isClosestToPod() {
    return Alien.getClosestAlienToPod() === this;
  }

  static calculateAttackInterval() {
    return Math.max(Alien.defaultAttackFrequency - level * 500, 1200);
  }

  static calculateDefensiveInterval() {
    return Math.max(Alien.defaultDefensiveFrequency - level * 600, 2000);
  }

  // Regularly, sometimes a little early, and much sooner if the player comes near a nest
  static isTimeToDefend() {
    if (!Nest.nests.length) return false;
    const waited = (gameFrame - Alien.lastDefensiveTriggerFrame) / this.calculateDefensiveInterval(); // 1 when it is due
    if (waited > 0.35 && closestTo(thePlayer().pos, Nest.nests, 260)) return true;
    if (waited >= 1) return true;
    return waited > 0.55 && random() < 0.0004 * (1 + (waited - 0.55) * 2.5);
  }

  static updateAliens() {
    // Group attack trigger (unchanged cadence)
    if (gameFrame % this.calculateAttackInterval() === 0) {
      this.organizeGroupAttack();
    }

    if (Alien.isTimeToDefend()) {
      this.organizeDefensiveBehavior();
      Alien.lastDefensiveTriggerFrame = gameFrame;
      debug.log(`Aliens defend their nests at step ${gameFrame}`);
    }

    for (let i = Alien.aliens.length - 1; i >= 0; i--) {
      const alien = Alien.aliens[i];
      if (alien.update() || alien.health <= 0) {
        if (alien.hasGrabbedPod) {
          pod.carrierKilled(alien.pos.copy());
        }
        explosions.push(new Explosion(alien.pos, alien.size, color(100, 255, 0), color(0, 255, 0)));
        soundManager.play('alienDestruction');
        money += 100;
        Alien.aliens.splice(i, 1);
      }
    }
  }

  static organizeGroupAttack() {
    const currentTime = GameTimer.now;
    if (currentTime - this.lastAttackAnnouncementTime >= this.ATTACK_ANNOUNCEMENT_COOLDOWN) {
      announcer.speak(`Coordinated Attack.`, 0, 1, 0);
      this.lastAttackAnnouncementTime = currentTime;
    }

    const availableAliens = Alien.aliens.filter(alien => !alien.hasGrabbedPod && alien !== Alien.getClosestAlienToPod());

    for (const alien of availableAliens) {
      if (random() < 0.5) {
        alien.attackMode = true;
        alien.attackDuration = random(500, 1200);
      }
    }
  }

  static organizeDefensiveBehavior() {
    // Only organize defensive behavior if there are nests to defend
    if (Nest.nests.length === 0) return;

    const currentTime = GameTimer.now;
    if (currentTime - this.lastDefensiveAnnouncementTime >= this.DEFENSIVE_ANNOUNCEMENT_COOLDOWN) {
      announcer.speak(`Coordinated Defence.`, 0, 1, 0);
      this.lastDefensiveAnnouncementTime = currentTime;
    }

    const availableAliens = Alien.aliens.filter(alien => !alien.hasGrabbedPod && alien !== Alien.getClosestAlienToPod());

    for (const alien of availableAliens) {
      if (random() < 0.4) {
        // 40% chance to adopt defensive behavior
        alien.defensiveMode = true;
        alien.defensiveDuration = random(600, 1500); // Longer duration for defensive behavior
        // Assign a random nest to defend
        alien.assignedNest = Nest.nests[floor(random(Nest.nests.length))];
        // Randomize orbit parameters for variety
        alien.defensiveOrbitAngle = random(TWO_PI);
        alien.defensiveOrbitRadius = random(80, 150);
      }
    }
  }

  static getClosestAlienToPod() {
    return pod && pod.pos ? closestTo(pod.pos, Alien.aliens) : null;
  }

  static createAliens(count, color) {
    const aliensToCreate = Math.min(count, Alien.MAX_ALIENS - Alien.aliens.length);
    for (let i = 0; i < aliensToCreate; i++) {
      let pos;
      do {
        pos = createVector(random(worldWidth), random(height / 2));
      } while (ship && ship.pos && worldDist(pos, ship.pos) < 400);

      const vel = p5.Vector.random2D().mult(2 + (level - 1) * 0.5);
      Alien.aliens.push(new Alien(pos, vel, 30, 300, color));
    }
  }

  static createAliensAtNest(count, nest) {
    const room = Alien.MAX_ALIENS - Alien.aliens.length;
    for (let i = 0; i < Math.min(count, room); i++) {
      const pos = nest.pos.copy().add(random(-50, 50), random(-50, 0));
      const vel = p5.Vector.random2D().mult(2 + (level - 1) * 0.5);
      Alien.aliens.push(new Alien(pos, vel, 30, 300, nest.color));
    }
  }

  static drawAliens() {
    drawInView(Alien.aliens);
  }

  draw() {
    if (!Scene3D.active) {
      fill(this.color);
      ellipse(this.pos.x, this.pos.y, this.size, this.size);
    }
    if (this.hasGrabbedPod && !Scene3D.active) {
      fill(255, 0, 0);
      ellipse(this.pos.x, this.pos.y - this.size / 2, pod.size / 2, pod.size / 2);
    }
  }
}
