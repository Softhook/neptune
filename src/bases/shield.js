class Shield {
  static shields = [];
  static MAX_SHIELDS = 3;

  constructor(pos) {
    this.pos = pos;
    this.radius = 100;
    this.health = 100;
  }

  // Whether it stops something there. Not if there is rock in between
  covers(pos) {
    return isWithin(pos, this.pos, this.radius) && canSee(pos, { x: this.pos.x, y: this.pos.y - 15 });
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
}
