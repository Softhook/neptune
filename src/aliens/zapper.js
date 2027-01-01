class Zapper extends Hunter {
  static zappers = [];

  constructor(pos, vel, size = 25, shootingRange = 100) {
    super(pos, vel, size, shootingRange);
    this.uniqueId = `zapper-${this.id}`;
    this.health = 10;
    this.color = color(255, 205, 255);
    this.zapCooldown = 0;
    this.maxZapCooldown = 600; // 10 seconds at 60 fps
    this.zapDuration = 360; // 6 seconds at 60 fps
    this.zapRadius = 200; // Radius of the forcefield
    this.isZapping = false;
    this.zapExplosionDuration = 50; // Duration of zap explosion effect
    this.zapExplosionTimer = 0;
    this.runAwaySpeed = 3; // Speed at which the Zapper runs away
  }

  update() {
    super.update();

    const moveFactor = this.getMovementSlowFactor();

    if (this.zapCooldown > 0) {
      this.zapCooldown--;
      // Run away from the ship
      const awayFromShip = vectorTo(ship.pos, this.pos)
        .normalize()
        .mult(this.runAwaySpeed * moveFactor);
      this.vel = awayFromShip;
    } else {
      // Move towards the ship when not on cooldown
      const direction = vectorTo(this.pos, wayTo(this, ship.pos))
        .normalize()
        .mult(0.5 * moveFactor);
      this.vel.add(direction).limit(2 * moveFactor);

      // Check if close enough to zap - use squared distance
      if (isWithin(this.pos, ship.pos, this.zapRadius) && this.canSee(ship)) {
        this.zap();
      }
    }

    if (this.zapExplosionTimer > 0) {
      this.zapExplosionTimer--;
    }

    this.pos.y = constrain(this.pos.y, 0, height);
  }

  zap() {
    ship.applyZapEffect(this.zapDuration);
    this.zapCooldown = this.maxZapCooldown;
    this.isZapping = true;
    this.zapExplosionTimer = this.zapExplosionDuration;
  }

  draw() {
    if (Scene3D.active) return;
    push();
    translate(this.pos.x, this.pos.y);

    fill(this.color);
    ellipse(0, 0, this.size, this.size);

    // Draw zap explosion effect
    if (this.zapExplosionTimer > 0) {
      const explosionSize = map(this.zapExplosionTimer, this.zapExplosionDuration, 0, 0, this.zapRadius * 2);
      noFill();
      stroke(0, 255, 255, map(this.zapExplosionTimer, this.zapExplosionDuration, 0, 255, 0));
      strokeWeight(2);
      ellipse(0, 0, explosionSize);
    }
    pop();
  }

  shoot() {} // Overwriting the default hunter shoot to do nothing

  static spawnZapper() {
    return this.arrive(Zapper.zappers, 'zapperSpawned');
  }

  static updateZappers() {
    this.updateAll(Zapper.zappers, 200, [235, 205, 255], [235, 255, 100]);
  }

  static drawZappers() {
    drawInView(Zapper.zappers);
  }
}
