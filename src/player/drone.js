class Drone extends Entity {
  constructor(pos, vel, size) {
    super(pos, vel, size);
    this.speed = 2;
    this.bombCooldown = 30;
    this.bombTimer = 0;
    this.active = false; // Active state for tracking if drone is in the game

    // Freeze Burst properties
    this.burstDefenseRadius = 200; // Same as Turret.defaultRange
    this.burstDefenseCooldown = 0;
    this.burstDefenseMaxCooldown = 300; // 5 seconds cooldown
    this.freezeDuration = 180; // 3 seconds frozen
    this.burstDefenseAnimationFrames = 30;
    this.currentBurstFrame = 0;
  }

  update() {
    this.applyWind();
    this.handleInput();
    super.update();

    // Handle bomb timer
    this.bombTimer = max(0, this.bombTimer - 1);

    // Check collision with surfaces or enemies
    if (this.checkCollision()) {
      this.destroy();
    }

    updateBurst(this);
    if (this.burstDefenseCooldown <= 0 && this.hasTargetsInBurstRange()) freezeBurst(this);
  }

  applyWind() {
    const windEffect = wind.copy().mult(0.2); // Scale wind down to a reasonable force
    this.vel.add(windEffect); // Directly add a small portion of wind force
    this.vel.limit(0.4); // Prevent excessive acceleration
  }

  handleInput() {
    if (keyIsDown(LEFT_ARROW)) this.pos.x -= this.speed;
    if (keyIsDown(RIGHT_ARROW)) this.pos.x += this.speed;
    if (keyIsDown(UP_ARROW)) this.pos.y -= this.speed;
    if (keyIsDown(DOWN_ARROW)) this.pos.y += this.speed;

    // Bomb drop with spacebar
    if (keyIsDown(32) && this.bombTimer === 0) {
      this.dropBomb();
      this.bombTimer = this.bombCooldown;
    }
  }

  dropBomb() {
    const bombPos = createVector(this.pos.x, this.pos.y + this.size / 2);
    const bombVel = createVector(0, 2);
    const bombSize = 10;
    bombs.push(new Bomb(bombPos, bombVel, bombSize));
  }

  checkCollision() {
    // Check for collision with moon surface or enemies
    if (touchesSurface(this.pos, this.size / 2)) return true;

    const entities = [
      ...Nest.nests,
      ...AlienFortress.fortresses,
      ...Alien.aliens,
      ...Hunter.hunters,
      ...Zapper.zappers,
      ...Destroyer.destroyers
    ];
    for (const entity of entities) {
      if (overlaps(this, entity)) {
        return true;
      }
    }
    return false;
  }

  destroy() {
    this.active = false;
    cameraFollowsDrone = false;
    explosions.push(new Explosion(this.pos, 20)); // Explosion effect
    soundManager.play('shipBomb');
  }

  draw() {
    if (Scene3D.active) return;
    push();
    translate(this.pos.x, this.pos.y);

    fill(255);
    // Draw the main body (a saucer-like shape)
    ellipse(0, 0, this.size * 2, this.size); // Main body

    // Draw some propellers or details on the drone (e.g., smaller circles)
    fill(150);
    ellipse(0, -this.size / 2, 10, 5); // Top propeller
    ellipse(0, this.size / 2, 10, 5); // Bottom propeller
    pop();

    drawBurst(this);
  }

  hasTargetsInBurstRange() {
    const inRing = pos => isWithin(this.pos, pos, this.burstDefenseRadius);
    return flyingAliens().some(alien => inRing(alien.pos)) || AlienWorm.worms.some(worm => inRing(worm.segments[0].pos));
  }

  static launchDrone() {
    if (activeDrone && activeDrone.active) {
      activeDrone.destroy(); // Destroy the current active drone
      return; // Return without launching a new drone
    }

    let dronePos;
    if (isWalking) {
      dronePos = astronaut.pos.copy().add(0, -astronaut.size);
    } else {
      dronePos = ship.pos.copy().add(0, -ship.size);
    }

    const startVelocity = createVector(0, 0);
    const size = 12;
    activeDrone = new Drone(dronePos, startVelocity, size);
    activeDrone.active = true; // Make sure activeDrone is initialized correctly
    cameraFollowsDrone = true;
  }

  static updateDrone() {
    if (activeDrone && activeDrone.active) {
      activeDrone.update();
    }
  }

  static drawDrone() {
    if (activeDrone && activeDrone.active) {
      activeDrone.draw();
    }
  }
}
