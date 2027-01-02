class DrillRig extends Entity {
  static rigs = [];
  static MAX_RIGS = Object.freeze(4);
  static ENERGY_GENERATION_RATE = 0.1; // Energy units per frame

  constructor(pos) {
    super(pos, createVector(0, 0), 30);
    this.health = 100;
    this.isInCluster = false;
    this.energyGenerated = 0;
  }

  update() {
    if (this.health <= 0) {
      this.destroy(); // Worn down by the weather, or shaken apart
      return;
    }
    if (this.isInCluster) {
      this.generateEnergy();
    }
    this.checkCollisions();
  }

  generateEnergy() {
    this.energyGenerated += DrillRig.ENERGY_GENERATION_RATE;
    if (this.energyGenerated >= 100) {
      energy = Math.min(energy + 100, maxEnergy);
      this.energyGenerated = 0;
    }
  }

  checkCollisions() {
    // Check collisions with AlienWorms
    for (const worm of AlienWorm.worms) {
      for (const segment of worm.segments) {
        // Use squared distance to avoid sqrt
        if (overlaps(this, segment)) {
          this.takeDamage(1);
          break;
        }
      }
    }

    // Check collisions with alien bullets
    for (const bullet of [...Bullet.activeObjects]) {
      if (!bullet.isPlayerBullet) {
        // Use squared distance to avoid sqrt
        if (overlaps(this, bullet)) {
          this.takeDamage(10);
          Bullet.recycle(bullet);
        }
      }
    }
  }

  takeDamage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      this.destroy();
    }
  }

  destroy() {
    const index = DrillRig.rigs.indexOf(this);
    if (index !== -1) {
      DrillRig.rigs.splice(index, 1);
      explosions.push(new Explosion(this.pos, this.size, color(100, 100, 100), color(50, 50, 50)));
    }
  }

  static placeRig(pos) {
    if (DrillRig.rigs.length >= DrillRig.MAX_RIGS) {
      // Remove the oldest rig, which is the first in the list
      const oldestRig = DrillRig.rigs.shift();
      // Create explosion directly without calling destroy() since we already removed it
      explosions.push(new Explosion(oldestRig.pos, oldestRig.size, color(100, 100, 100), color(50, 50, 50)));
    }

    const rig = new DrillRig(pos);
    DrillRig.rigs.push(rig);
    rig.isInCluster = AlienPlant.isInCluster(pos);
    return true;
  }

  static updateRigs() {
    for (const rig of [...DrillRig.rigs]) {
      rig.update(); // Which may remove it
    }
  }
}
