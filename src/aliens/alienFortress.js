class AlienFortress extends Nest {
  static fortresses = [];
  static FORTRESS_SPAWN_CHANCE = 0.000003; // Small chance per frame per nest

  constructor(pos, size, colory, attachedReedId = null) {
    super(pos, size * 2, colory, attachedReedId); // 2x larger than nest
    this.uniqueId = `fortress-${Math.floor(random(1e9))}`;

    // Much higher health
    this.health = 40; // 8x nest health
    this.maxHealth = 40;

    // Stronger burst response
    this.burstDefenseRadius = 400; // 2x nest radius
    this.burstDefenseMaxCooldown = 180; // Faster cooldown
    this.burstDefenseForce = 6; // 2x nest force
    this.burstDefenseAnimationFrames = 40;

    // Larger and more damaging bullets
    this.bulletVelocity = 8; // Faster bullets
    this.bulletSize = 12; // bigger bullet size
    this.bulletDamage = 3; // More damage
    this.maxShootCooldown = 45; // Shoots more frequently

    // Higher worm spawn chance
    this.wormSpawnChance = 0.005; // 5x nest chance

    // Visual distinction
    this.color = colory || color(200, 0, 0); // Red color
    this.color.setAlpha(255);
  }

  draw() {
    push();
    translate(this.pos.x, this.pos.y + 10);
    fill(this.color);

    // Draw the blobby shape (similar to nest but larger)
    if (!Scene3D.active) {
      beginShape();
      for (let i = 0; i < this.blobPoints.length; i++) {
        const p = this.blobPoints[i];
        curveVertex(p.x, p.y);
      }
      curveVertex(this.blobPoints[0].x, this.blobPoints[0].y);
      curveVertex(this.blobPoints[1].x, this.blobPoints[1].y);
      endShape(CLOSE);
    }

    // Draw health bar (adjusted for higher max health)
    fill(255, 0, 0);
    rect(-this.size / 2, -this.size / 2 - 15, this.size * (this.health / this.maxHealth), 8);

    pop();

    drawBurst(this, [255, 50, 50], 5);
  }

  shoot() {
    if (this.shootCooldown <= 0) {
      let target;
      if (isWalking && !astronaut.isInShip && worldDist(this.pos, astronaut.pos) < 700) {
        target = astronaut;
      } else {
        target = ship;
      }

      const bulletVel = vectorTo(this.pos, target.pos).normalize().mult(this.bulletVelocity);
      // Create larger, more damaging bullet
      Bullet.addBullet(this.pos.copy(), bulletVel, this.bulletSize, false);
      this.shootCooldown = random(90, this.maxShootCooldown);
    }
  }

  static updateFortresses() {
    for (let i = AlienFortress.fortresses.length - 1; i >= 0; i--) {
      const fortress = AlienFortress.fortresses[i];
      fortress.update();

      if (fortress.health <= 0) {
        soundManager.play('nestDestruction');
        AlienFortress.fortresses.splice(i, 1);
        money += 1200; // 4x nest reward
      }
    }
  }

  static drawFortresses() {
    for (const fortress of AlienFortress.fortresses) {
      if (isInView(fortress.pos, fortress.size)) {
        fortress.draw();
      }
    }
  }

  static createFromNest(nest) {
    // Create fortress at nest position
    const fortress = new AlienFortress(nest.pos.copy(), 40, nest.color, nest.attachedReedId || null);
    AlienFortress.fortresses.push(fortress);

    // Announce the transformation
    soundManager.play('nestBurstDefense'); // Reuse sound effect

    return fortress;
  }
}
