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
      if (isWithin(this.pos, ship.pos, this.zapRadius) && canSee(this.pos, ship.pos)) {
        this.zap();
      }
    }

    if (this.zapExplosionTimer > 0) {
      this.zapExplosionTimer--;
    }

    this.pos.y = constrain(this.pos.y, 0, GROUND_BOTTOM);
  }

  zap() {
    ship.applyZapEffect(this.zapDuration);
    this.zapCooldown = this.maxZapCooldown;
    this.isZapping = true;
    this.zapExplosionTimer = this.zapExplosionDuration;
  }

  shoot() {} // Overwriting the default hunter shoot to do nothing

  static spawnZapper() {
    return this.arrive(Zapper.zappers, 'zapperSpawned');
  }

  static updateZappers() {
    this.updateAll(Zapper.zappers, 200, [235, 205, 255], [235, 255, 100]);
  }
}
