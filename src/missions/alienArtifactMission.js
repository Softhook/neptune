class AlienArtifactMission extends Mission {
  static missionDuration = 5 * 60 * 1000; // 5 minutes in milliseconds
  static missionTimerKey = 'alienArtifactMission';
  static artifact = null;
  static savedThings = { artifact: 'alienArtifact' };

  static startMission() {
    if (this.isActive) return;

    this.isActive = true;

    announcer.speak(
      'Commander, a giant alien artifact has appeared. We think only bullets can harm it. Destroy it quickly before something bad happens.',
      1,
      2,
      0
    );

    this.spawnArtifact();

    this.startTimer();
  }

  static spawnArtifact() {
    // Generate a random position on the surface
    const position = this.generateRandomArtifactPosition();
    const size = 70; // Adjust size as needed
    this.artifact = new AlienArtifact(position, size);
    debug.log(`Alien artifact spawned at (${position.x.toFixed(2)}, ${position.y.toFixed(2)})`);
  }

  static generateRandomArtifactPosition() {
    let x, y;
    let attempts = 0;
    do {
      x = dryLand(random(worldWidth));
      y = getCachedSurfaceYAtX(x) - 25; // Slightly above the surface
      attempts++;
      if (attempts > 100) break; // Prevent infinite loop
    } while (this.isInvalidPosition(x, y));

    return createVector(x, y);
  }

  static isInvalidPosition(x, y) {
    // Define any invalid positions if necessary (e.g., too close to player start)
    // For now, we'll assume all positions are valid except off the surface
    return y < 0 || y > height;
  }

  static update() {
    if (!this.isActive) return;

    // Update the artifact
    if (this.artifact && !this.artifact.isDestroyed) {
      this.artifact.update();
    } else {
      debug.log('Artifact is either null or destroyed.');
    }

    // Iterate through active bullets to check for collisions with the artifact
    for (let i = Bullet.activeObjects.length - 1; i >= 0; i--) {
      const bullet = Bullet.activeObjects[i];

      // Only player bullets can damage the artifact
      if (bullet.isPlayerBullet && bullet.active && this.artifact && !this.artifact.isDestroyed) {
        if (isWithin(bullet.pos, this.artifact.pos, bullet.size / 2 + this.artifact.size)) {
          this.artifact.takeDamage(Bullet.damageMultiplier);

          // Recycle the bullet
          Bullet.recycle(bullet);

          // Check if artifact is destroyed
          if (this.artifact.isDestroyed) {
            this.completeMission(true);
            break; // Exit the loop as the mission is complete
          }
        }
      }
    }
  }

  static completeMission(success = false) {
    this.isActive = false;
    GameTimer.clearTimer(this.missionTimerKey);

    if (this.artifact && !this.artifact.isDestroyed) {
      this.artifact.takeDamage(1000);
      Alien.createAliens(6);
      for (let i = 0; i < 4; i++) Destroyer.spawnDestroyer();
      for (let i = 0; i < 4; i++) Hunter.spawnHunter();
      for (let i = 0; i < 4; i++) Zapper.spawnZapper();
    }

    if (success) {
      announcer.speak('Mission complete. Alien artifact destroyed successfully. Reward deposited.', 1, 2, 0);
      money += 15000;
      debug.log('AlienArtifactMission succeeded.');
    } else {
      announcer.speak('Mission failed the aliens have launched an attack.', 1, 2, 2000);
      debug.log('AlienArtifactMission failed.');
    }

    // Clean up artifact
    this.artifact = null;

    MissionControl.endCurrentMission();
    this.resetMission();
  }

  static resetMission() {
    this.isActive = false;
    this.artifact = null;
    GameTimer.clearTimer(this.missionTimerKey);
  }

  static draw() {
    if (!this.isActive) return;
    // Draw the alien artifact
    if (this.artifact && !this.artifact.isDestroyed && isInView(this.artifact.pos, this.artifact.size)) {
      this.artifact.draw();
    }
  }
}

class AlienArtifact extends Entity {
  constructor(pos, size) {
    super(pos, createVector(0, 0), size);
    this.size = size;
    this.health = 100;
    this.isDestroyed = false;
    this.rotation = 0;
    this.rotationSpeed = 0.008; // Slightly slower rotation for a more menacing presence
  }

  update() {
    if (this.isDestroyed) return;
    this.rotation += this.rotationSpeed;
    if (this.rotation > TWO_PI) this.rotation -= TWO_PI;
  }

  draw() {
    if (this.isDestroyed) return;

    // Display health bar above the artifact
    drawAt(this.pos, () => this.drawHealthBar());
  }

  drawHealthBar() {
    const barWidth = this.size * 3;
    const barHeight = 8;
    const healthRatio = this.health / 100; // Updated max health

    push();
    translate(this.pos.x - this.size * 1.5, this.pos.y - this.size * 1.5 - 20);
    noStroke();
    fill(255, 0, 0);
    rect(0, 0, barWidth, barHeight);
    fill(0, 255, 0);
    rect(0, 0, barWidth * healthRatio, barHeight);
    pop();
  }

  takeDamage(amount) {
    if (this.isDestroyed) return;
    this.health -= amount;
    if (this.health <= 0) {
      this.destroy();
    }
  }

  destroy() {
    this.isDestroyed = true;
    // Play destruction sound
    soundManager.play('artifactDestroy');
    // Add explosion effect
    explosions.push(new Explosion(this.pos.copy(), this.size * 3, color(0, 255, 0), color(50, 150, 50)));
  }
}
