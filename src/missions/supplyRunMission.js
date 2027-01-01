class SupplyRunMission extends Mission {
  static missionDuration = 4 * 60 * 1000; // 4 minutes
  static missionTimerKey = 'supplyRunMission';
  static requiredSupplies = 5; // Number of supplies to deliver
  static supplies = [];
  static deliveredSupplies = 0;
  static savedValues = ['deliveredSupplies'];
  static savedThings = { supplies: 'supply' };

  static startMission() {
    if (this.isActive) return;
    if (MoonBase.moonBases.length === 0) {
      debug.log('SupplyRunMission cannot start: No Moon Bases available.');
      return;
    }

    this.isActive = true;
    this.deliveredSupplies = 0;
    this.supplies = [];

    announcer.speak(
      `Commander, urgent supplies for our forward bases have been dropped. Collect ${this.requiredSupplies} supplies within 4 minutes.`,
      1,
      2,
      0
    );

    this.spawnSupplies();

    this.startTimer();
  }

  static spawnSupplies() {
    for (let i = 0; i < this.requiredSupplies; i++) {
      const supplyPos = this.generateRandomSupplyPosition();
      const supplySize = 24; // Adjust size as needed
      const supply = new Supply(supplyPos, supplySize);
      this.supplies.push(supply);
      debug.log(`Supply ${i + 1} spawned at (${supplyPos.x.toFixed(2)}, ${supplyPos.y.toFixed(2)})`);
    }
  }

  static generateRandomSupplyPosition() {
    const x = random(worldWidth);
    const y = getCachedSurfaceYAtX(x) - 30; // Slightly above the surface
    return createVector(x, y);
  }

  static update() {
    if (!this.isActive) return;

    // Update and draw supplies
    for (const supply of this.supplies) {
      if (!supply.isCollected) {
        supply.update();
        // Check for collision with the ship (squared distance)
        if (overlaps(ship, supply)) {
          supply.collect();
          this.deliveredSupplies++;
          announcer.speak(`${this.deliveredSupplies} of ${this.requiredSupplies} supplies collected:`, 1, 2, 0);

          // Check if all supplies are collected
          if (this.deliveredSupplies >= this.requiredSupplies) {
            this.completeMission(true);
            return;
          }
        }
      }
    }
  }

  static completeMission(success = false) {
    this.isActive = false;
    GameTimer.clearTimer(this.missionTimerKey);

    if (success) {
      announcer.speak('Mission complete. Reward deposited.', 1, 2, 0);
      money += 10000;
      debug.log('SupplyRunMission succeeded.');
    } else {
      announcer.speak('Mission failed. Supplies were not delivered in time.', 1, 2, 0);
      money = Math.floor(money / 2);
      debug.log('SupplyRunMission failed.');
    }

    // Clean up supplies
    this.supplies = [];

    MissionControl.endCurrentMission();
    this.resetMission();
  }

  static resetMission() {
    this.isActive = false;
    this.deliveredSupplies = 0;
    this.supplies = [];
    GameTimer.clearTimer(this.missionTimerKey);
  }

  static draw() {
    if (!this.isActive) return;

    // Draw supplies
    for (const supply of this.supplies) {
      if (!supply.isCollected && isInView(supply.pos, supply.size)) {
        supply.draw();
      }
    }
  }
}

class Supply extends Entity {
  constructor(pos, size) {
    super(pos, createVector(0, 0), size);
    this.size = size;
    this.isCollected = false;
    this.sprite = this.createSprite();
  }

  createSprite() {
    const sprite = createSprite(this.size, this.size);
    sprite.fill(255, 215, 0); // Gold color for visibility
    sprite.noStroke();
    sprite.rect(0, 0, this.size, this.size, 5); // Rounded square
    sprite.fill(0);
    sprite.textSize(10);
    sprite.textAlign(CENTER, CENTER);
    sprite.text('H2O', this.size / 2, this.size / 2);
    return sprite;
  }

  update() {
    // a slight floating animation
    this.pos.y += sin(gameFrame * 0.05) * 0.5;
  }

  draw() {
    if (!this.isCollected && !Scene3D.active) {
      push();
      translate(this.pos.x, this.pos.y);
      imageMode(CENTER);
      image(this.sprite, 0, 0);
      pop();
    }
  }

  collect() {
    this.isCollected = true;
    // Play collection sound
    soundManager.play('supplyCollect');
  }
}
