class Shield {
  static shields = [];
  static MAX_SHIELDS = 3;

  constructor(pos) {
    this.pos = pos;
    this.radius = 100;
    this.health = 100;
  }

  draw() {
    push();
    noFill();
    stroke(0, 100, 255);
    strokeWeight(2);
    arc(this.pos.x, this.pos.y, this.radius * 2, this.radius * 2, PI, TWO_PI);
    pop();
  }

  takeDamage(amount) {
    this.health -= amount;
  }

  isDestroyed() {
    return this.health <= 0;
  }

  static createShield(pos) {
    if (Shield.shields.length < Shield.MAX_SHIELDS) {
      Shield.shields.push(new Shield(pos));
    } else {
      Shield.shields.shift(); // Remove the oldest shield
      Shield.shields.push(new Shield(pos));
    }
  }

  static updateShields() {
    for (let i = Shield.shields.length - 1; i >= 0; i--) {
      if (Shield.shields[i].isDestroyed()) {
        Shield.shields.splice(i, 1);
      }
    }
  }

  static drawShields() {
    if (Scene3D.active) return;
    for (const shield of Shield.shields) {
      if (isInView(shield.pos, shield.radius)) {
        shield.draw();
      }
    }
  }
}
