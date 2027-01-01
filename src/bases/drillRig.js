class DrillRig extends Entity {
  static rigs = [];
  static MAX_RIGS = Object.freeze(4);
  static ENERGY_GENERATION_RATE = 0.1; // Energy units per frame

  constructor(pos) {
    super(pos, createVector(0, 0), 30);
    this.health = 100;
    this.isInCluster = false;
    this.energyGenerated = 0;
    this.placementTime = millis(); // Record the time when the rig was placed
  }

  update() {
    if (this.health > 0) {
      if (this.isInCluster) {
        this.generateEnergy();
      }
      this.checkCollisions();
    }
  }

  draw() {
    push();
    translate(this.pos.x, this.pos.y);

    // Base - rectangular shape
    fill(200, 200, 255);
    rect(-15, 0, 30, 15);
    const energyFillHeight = map(this.energyGenerated, 0, 100, 0, 15); // Base filling as energy is extracted
    fill(255, 0, 0);
    rect(-15, 15 - energyFillHeight, 30, energyFillHeight); // Energy indicator in the base

    // Trapezoid on top
    fill(200, 200, 255);
    const topOffset = this.isInCluster ? sin(millis() / 200) * 5 : 0; // Animate top points if extracting energy
    beginShape();
    vertex(-10, 1); // Bottom-left of trapezoid
    vertex(10, 1); // Bottom-right of trapezoid
    vertex(6, -20 + topOffset); // Top-right, animated
    vertex(-6, -20 + topOffset); // Top-left, animated
    endShape(CLOSE);

    pop();
  }

  drawHealthBar() {
    push();
    translate(this.pos.x, this.pos.y - 45);
    fill(255, 0, 0);
    rect(-15, 0, 30, 5);
    fill(0, 255, 0);
    rect(-15, 0, map(this.health, 0, 100, 0, 30), 5);
    pop();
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
      // Remove the oldest rig
      DrillRig.rigs.sort((a, b) => a.placementTime - b.placementTime);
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

  static drawRigs() {
    if (Scene3D.active) return;
    for (const rig of DrillRig.rigs) {
      if (isInView(rig.pos, rig.size)) {
        rig.draw();
      }
    }
  }
}
