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

    if (distSqToTarget > circlingThresholdSq) {
      this.state = 'chase';
      const direction = vectorTo(this.pos, this.target.pos)
        .normalize()
        .mult(0.7 * moveFactor);
      this.vel.add(direction).limit(this.maxSpeed * moveFactor);
    } else {
      this.state = 'circle';
      this.circlingAngle += this.circlingSpeed;

      const targetPos = p5.Vector.add(this.target.pos, p5.Vector.fromAngle(this.circlingAngle).mult(this.circlingRadius));

      const direction = vectorTo(this.pos, targetPos)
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
    if (isWalking && !astronaut.isInShip) {
      this.target = astronaut;
    } else {
      this.target = ship;
    }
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
    if (this.shootCooldown <= 0 && this.isAboveSurface()) {
      const bulletVel = vectorTo(this.pos, target.pos).normalize().mult(5);
      Bullet.addBullet(this.pos.copy(), bulletVel, 8, false);
      soundManager.play('alienShooting');
      this.shootCooldown = random(60, 120);
    }
  }

  static spawnHunter() {
    const spawnPos = createVector(random(worldWidth), -50);
    const spawnVel = createVector(random(-1, 1), random(1, 2));
    const newHunter = new Hunter(spawnPos, spawnVel);
    Hunter.hunters.push(newHunter);
    soundManager.play('hunterSpawned');
    announcer.speak(`Hunter`, 0, 0, 1000);
    debug.log(`Spawned ${newHunter.uniqueId} at position ${newHunter.pos.x.toFixed(0)}, ${newHunter.pos.y.toFixed(0)}`);
    return newHunter;
  }

  static updateHunters() {
    for (let i = Hunter.hunters.length - 1; i >= 0; i--) {
      const hunter = Hunter.hunters[i];
      hunter.update();

      if (hunter.health <= 0) {
        explosions.push(new Explosion(hunter.pos, hunter.size, color(200, 255, 0), color(0, 255, 0)));
        money += 150;
        soundManager.play('alienDestruction');
        debug.log(`${hunter.uniqueId} destroyed`);
        Hunter.hunters.splice(i, 1);
      }
    }
  }

  static drawHunters() {
    for (const hunter of Hunter.hunters) {
      if (isInView(hunter.pos, hunter.size)) {
        hunter.draw();
      }
    }
  }
}
