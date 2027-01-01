class Bomb extends Entity {
  static defaultExplosionRadius = 30;
  static defaultBombDamage = 3;
  static bombColour = [255, 255, 0]; // Default to yellow (Level 0)

  constructor(pos, vel, size) {
    super(pos, vel, size);
    this.explosionRadius = Bomb.defaultExplosionRadius;
    this.bombDamage = Bomb.defaultBombDamage;
    this.craterDepth = 25; // Maximum depth of the crater
    this.craterWidth = this.explosionRadius; // Width of the crater
  }

  update() {
    super.update();
    const under = wade(this, 0.04);
    this.vel.y += 0.05; // Gravity effect for slow fall
    this.vel.add(p5.Vector.mult(wind, 1 - under)); // Apply wind effect to the bomb
    Bubble.trail(this, 5);

    // Check if bomb is below the surface
    const surfaceY = getCachedSurfaceYAtX(this.pos.x);
    if (this.pos.y > surfaceY) {
      return true; // Trigger collision if below surface
    }

    return this.checkCollision() || this.checkAlienCollision();
  }

  draw() {
    if (Scene3D.active) return;
    fill(...Bomb.bombColour);
    ellipse(this.pos.x, this.pos.y, this.size, this.size);
  }

  static updateBombColour() {
    const bombDamageLevel = upgrades.availableUpgrades.bombDamage.level;

    const colours = [
      [255, 255, 0], // Level 0: Yellow
      [255, 200, 0], // Level 1: Orange-Yellow
      [255, 165, 0], // Level 2: Orange
      [255, 69, 0], // Level 3: Red-Orange
      [255, 0, 0], // Level 4: Red
      [180, 0, 0] // Level 5+: Dark Red
    ];

    Bomb.bombColour = colours[Math.min(bombDamageLevel, 5)];
  }

  checkCollision() {
    return touchesSurface(this.pos, this.size / 2);
  }

  checkAlienCollision() {
    const hits = target => overlaps(this, target);
    return (
      Nest.nests.some(hits) ||
      AlienFortress.fortresses.some(hits) ||
      AlienPlant.plants.some(plant => plant.touches(this)) ||
      flyingAliens().some(hits) ||
      [alienQueen, alienKing].some(boss => boss && hits(boss)) ||
      AlienWorm.worms.some(worm => worm.segments.some(hits))
    );
  }

  explode() {
    if (this.isWet) this.becomeDepthCharge();
    const colors = this.isWet ? [color(150, 200, 205), color(235, 245, 245)] : [];
    explosions.push(new Explosion(this.pos, this.explosionRadius * 2, ...colors));
    soundManager.play('shipBomb');
    digCrater(this.pos.x, this.craterWidth, this.craterDepth);
    settleOnSurface();
    this.damageAliens();
    AlienPlant.checkCollisionWithBomb(this);
  }

  // Water carries the blast further, and is thrown up by it. It softens the blow to the seabed
  becomeDepthCharge() {
    this.explosionRadius *= 1.7;
    this.craterDepth *= 0.5;
    const depth = this.pos.y - SEA_LEVEL;
    Splash.add(this.pos.x, constrain(5 - depth / 45, 1.5, 5));
    for (let i = 0; i < 30; i++) Bubble.add(createVector(this.pos.x + random(-25, 25), this.pos.y + random(-25, 10)), random(2, 7));
  }

  damageAliens() {
    const caught = target => isWithin(this.pos, target.pos, this.explosionRadius + target.size / 2);
    for (const targets of [flyingAliens(), Nest.nests, AlienFortress.fortresses]) {
      for (const target of targets) if (caught(target)) target.health -= this.bombDamage;
    }
    for (const boss of [alienQueen, alienKing]) if (boss && caught(boss)) boss.takeDamage(this.bombDamage);
    for (const worm of AlienWorm.worms) {
      if (worm.segments.some(segment => isWithin(this.pos, segment.pos, this.explosionRadius))) worm.takeDamage(this.bombDamage);
    }
  }

  static updateBombs() {
    for (let i = bombs.length - 1; i >= 0; i--) {
      const bomb = bombs[i];
      if (bomb.update()) {
        bomb.explode();
        bombs.splice(i, 1);
      } else if (bomb.pos.y > height) {
        bombs.splice(i, 1);
      }
    }
  }
}
