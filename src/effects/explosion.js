class Explosion {
  constructor(pos, size, outerColor, innerColor) {
    this.pos = pos.copy();
    this.maxSize = size;
    this.currentSize = 0;
    this.lifetime = 30; // Animation duration in frames
    this.outerColor = outerColor || color(255, 200, 0); // Default to original color if not provided
    this.innerColor = innerColor || color(255, 100, 0); // Default to original color if not provided
  }

  update() {
    this.currentSize = map(this.lifetime, 30, 0, 0, this.maxSize);
    this.lifetime--;
  }

  draw() {
    if (Scene3D.active) return;
    push();
    noFill();
    const alpha = map(this.lifetime, 30, 0, 255, 0);

    // Outer circle
    stroke(this.outerColor.levels[0], this.outerColor.levels[1], this.outerColor.levels[2], alpha);
    strokeWeight(3);
    ellipse(this.pos.x, this.pos.y, this.currentSize);

    // Inner circle
    stroke(this.innerColor.levels[0], this.innerColor.levels[1], this.innerColor.levels[2], alpha);
    strokeWeight(2);
    ellipse(this.pos.x, this.pos.y, this.currentSize * 0.7);

    pop();
  }

  isFinished() {
    return this.lifetime <= 0;
  }

  static updateExplosions() {
    for (let i = explosions.length - 1; i >= 0; i--) {
      explosions[i].update();
      if (explosions[i].isFinished()) {
        explosions.splice(i, 1);
      }
    }
  }
}
