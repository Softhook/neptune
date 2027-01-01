class BarrageBalloon extends Bomb {
  constructor(pos, size = 30) {
    super(pos, createVector(0, -1), size);
    this.anchorX = pos.x;
    this.tetherLength = 0;
    this.maxTetherLength = random(100, 300);
    this.maxHeight = pos.y - this.maxTetherLength;
    this.windInfluence = 3;
    this.swayAngle = 0;
    this.swaySpeed = 0.02;
    this.swayAmount = 3;
    this.riseSpeed = 0.2;
    this.isRising = true;
    this.health = 1;
  }

  update() {
    const surfaceY = getCachedSurfaceYAtX(this.anchorX);

    if (this.isRising) {
      this.pos.y -= this.riseSpeed;
      if (this.pos.y <= this.maxHeight) {
        this.pos.y = this.maxHeight;
        this.isRising = false;
      }
    } else {
      // Calculate wind effect, now including vertical component
      const windOffset = wind.copy().mult(this.windInfluence * this.maxTetherLength);
      const basePos = createVector(this.anchorX + windOffset.x, surfaceY - this.maxTetherLength + windOffset.y);

      // Apply sway
      this.swayAngle += this.swaySpeed;
      const swayOffset = createVector(cos(this.swayAngle) * this.swayAmount, sin(this.swayAngle) * this.swayAmount);

      this.pos = p5.Vector.add(basePos, swayOffset);

      // Apply wind resistance
      const distanceFromAnchor = p5.Vector.sub(this.pos, createVector(this.anchorX, surfaceY));
      const resistance = distanceFromAnchor.copy().mult(-0.01);
      this.pos.add(resistance);
    }

    // Constrain balloon position based on tether length
    const anchorPos = createVector(this.anchorX, surfaceY);
    const toAnchor = p5.Vector.sub(anchorPos, this.pos);
    if (toAnchor.mag() > this.maxTetherLength) {
      toAnchor.setMag(this.maxTetherLength);
      this.pos = p5.Vector.sub(anchorPos, toAnchor);
    }

    this.pos.y = constrain(this.pos.y, 0, height);

    return this.checkAlienCollision();
  }

  draw() {
    if (Scene3D.active) return;
    push();
    // Draw tether
    strokeWeight(0.3);
    stroke(150);
    const surfaceY = getCachedSurfaceYAtX(this.anchorX);
    line(this.anchorX, surfaceY, this.pos.x, this.pos.y);

    // Draw balloon
    fill(200, 200, 0);
    ellipse(this.pos.x, this.pos.y, this.size);

    pop();
  }

  takeDamage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      this.explode();
    }
  }

  checkAlienCollision() {
    const alienTypes = [Alien.aliens, Hunter.hunters, Zapper.zappers, Destroyer.destroyers, AlienFortress.fortresses];
    for (const alienGroup of alienTypes) {
      for (let i = alienGroup.length - 1; i >= 0; i--) {
        const alien = alienGroup[i];
        // Use squared distance to avoid sqrt
        if (overlaps(this, alien)) {
          // Damadge the alien
          alien.health -= 5;
          soundManager.play('alienDestruction');
          explosions.push(new Explosion(alien.pos, alien.size, color(0, 255, 0), color(0, 100, 0)));

          // Destroy the balloon
          this.explode();
          return true; // Collision detected and handled
        }
      }
    }

    // Check collision with AlienWorms
    for (let i = AlienWorm.worms.length - 1; i >= 0; i--) {
      const worm = AlienWorm.worms[i];
      for (const segment of worm.segments) {
        // Use squared distance to avoid sqrt
        if (overlaps(this, segment)) {
          // Damage the worm
          if (worm.takeDamage(2)) {
            // Assuming 2 damage per collision
            AlienWorm.worms.splice(i, 1);
            soundManager.play('wormDead');
          }

          // Destroy the balloon
          this.explode();
          return true; // Collision detected and handled
        }
      }
    }

    return false;
  }

  explode() {
    explosions.push(new Explosion(this.pos, this.explosionRadius * 2, color(200, 200, 0), color(150, 150, 0)));
  }
}
