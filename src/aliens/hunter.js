class Hunter extends Alien {
  static hunters = [];

  constructor(pos, vel, size = 44, shootingRange = 300) {
    super(pos, vel, size, shootingRange);
    this.uniqueId = `hunter-${this.id}`;
    this.health = 10 + level * 2;
    this.circlingRadius = 300;
    this.circlingSpeed = 0.03;
    this.circlingAngle = random(TWO_PI);
    this.state = 'chase';
    this.pulsePhase = random(0, 1);
    this.pulseSpeed = 0.05;
    this.maxPulseSize = 1.4;
    this.maxSpeed = 3;
  }

  update() {
    const moveFactor = this.preUpdateMovement();

    this.updateTarget();
    // Use squared distance for comparison to avoid sqrt
    const distSqToTarget = distanceSq(this.target.pos, this.pos);
    const circlingThresholdSq = this.circlingRadius * 1.2 * (this.circlingRadius * 1.2);

    const way = wayTo(this, this.target.pos);

    const isCaveHunt = isUnderground(this.pos) || isUnderground(this.target.pos);

    if (isCaveHunt && way === this.target.pos && distSqToTarget < 130 * 130) {
      this.vel.mult(0.9); // There is no room to circle in a cave
    } else if (distSqToTarget > circlingThresholdSq || way !== this.target.pos || isCaveHunt) {
      this.state = 'chase';
      const direction = vectorTo(this.pos, way)
        .normalize()
        .mult(0.7 * moveFactor);
      this.vel.add(direction).limit(this.maxSpeed * moveFactor);
    } else {
      this.state = 'circle';
      this.circlingAngle += this.circlingSpeed;

      const targetPos = p5.Vector.add(this.target.pos, p5.Vector.fromAngle(this.circlingAngle).mult(this.circlingRadius));
      if (isRock(targetPos)) targetPos.y = this.target.pos.y - Math.abs(targetPos.y - this.target.pos.y); // Over the top again instead

      const direction = vectorTo(this.pos, wayTo(this, targetPos))
        .normalize()
        .mult(0.7 * moveFactor);
      this.vel.add(direction).limit(this.maxSpeed * 0.8 * moveFactor);
    }

    this.pos.add(this.vel);
    this.pos.y = constrain(this.pos.y, 0, height);
    this.pulsePhase = (this.pulsePhase + this.pulseSpeed) % TWO_PI;
    this.checkShootingOpportunity();
  }

  updateTarget() {
    this.target = thePlayer();
  }

  draw() {
    if (Scene3D.active) return;
    push();
    translate(this.pos.x, this.pos.y);

    const pulseSize = map(sin(this.pulsePhase), -1, 1, 1, this.maxPulseSize);
    const currentSize = this.size * pulseSize;
    fill(200, 255, 0);
    ellipse(0, 0, currentSize, currentSize);

    pop();
  }

  checkShootingOpportunity() {
    if (this.shootCooldown <= 0 && worldDist(this.pos, this.target.pos) < this.shootingRange) {
      this.shoot(this.target);
    }
    this.updateShootCooldown();
  }

  shoot(target) {
    if (this.shootCooldown <= 0 && this.isAboveSurface() && this.canSee(target)) {
      const bulletVel = vectorTo(this.pos, target.pos).normalize().mult(5);
      Bullet.addBullet(this.pos.copy(), bulletVel, 8, false);
      soundManager.play('alienShooting');
      this.shootCooldown = random(60, 120);
    }
  }

  // Zappers and destroyers arrive and die in the same way
  static arrive(list, sound) {
    const alien = new this(createVector(random(worldWidth), -50), createVector(random(-1, 1), random(1, 2)));
    list.push(alien);
    soundManager.play(sound);
    announcer.speak(this.name, 0, 0, 1000);
    debug.log(`Spawned ${alien.uniqueId} at position ${alien.pos.x.toFixed(0)}, ${alien.pos.y.toFixed(0)}`);
    return alien;
  }

  static updateAll(list, reward, outerColor, innerColor) {
    for (let i = list.length - 1; i >= 0; i--) {
      const alien = list[i];
      alien.update();
      if (alien.health > 0) continue;

      explosions.push(new Explosion(alien.pos, alien.size, color(...outerColor), color(...innerColor)));
      money += reward;
      soundManager.play('alienDestruction');
      debug.log(`${alien.uniqueId} destroyed`);
      list.splice(i, 1);
    }
  }

  static spawnHunter() {
    return this.arrive(Hunter.hunters, 'hunterSpawned');
  }

  static updateHunters() {
    this.updateAll(Hunter.hunters, 150, [200, 255, 0], [0, 255, 0]);
  }

  static drawHunters() {
    drawInView(Hunter.hunters);
  }
}
