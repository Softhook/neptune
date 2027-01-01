class WalkerRobot extends Entity {
  static walkerCounter = 0;
  static walkers = [];
  static MAX_WALKERS = 0;
  static spawnCooldown = 0;
  static SPAWN_COOLDOWN_TIME = 600; // 10 seconds at 60 fps
  static SHOOT_SPEED = 40;

  constructor(pos) {
    super(pos, createVector(0, 0), 60);
    this.uniqueId = `walker-${++WalkerRobot.walkerCounter}`;
    this.health = 300;
    this.maxHealth = 300;
    this.speed = 0.5;
    this.direction = random() < 0.5 ? -1 : 1; // -1 for left, 1 for right
    this.legAngle = 0;
    this.legSpeed = 0.03;
    this.shootCooldown = 0;
    this.shootRange = 250;
    this.bodyHeight = 20;
    this.legLength = 20;
    this.footLength = 10;
    this.stepHeight = 5;
    this.legPhase = 0;
    this.rotationAngle = 0;
    this.targetRotationAngle = 0;
    this.rotationDamping = 0.1; // Adjust this value to change dampening strength
    this.maxRotationAngle = PI / 6; // Maximum rotation angle (30 degrees)
    this.rider = null;
    this.surfacePoints = []; // Store surface points for smooth movement

    // Freeze Burst properties
    this.burstDefenseRadius = 200; // Range of the freeze burst
    this.burstDefenseCooldown = 0; // Current cooldown timer
    this.burstDefenseMaxCooldown = 300; // Cooldown time (5 seconds at 60 fps)
    this.freezeDuration = 180; // Duration of the freeze effect (3 seconds at 60 fps)
    this.burstDefenseAnimationFrames = 30; // Number of frames for the animation
    this.currentBurstFrame = 0; // Current frame of the animation
  }

  update() {
    this.move();
    this.shoot();
    this.checkBulletCollision();
    this.updateLegPhase();

    updateBurst(this);

    if (this.rider) {
      this.updateRiderPosition();
    }
  }

  move() {
    if (this.rider) {
      // If there's a rider and the camera is NOT following a missile or drone, allow control
      if (!(cameraFollowsMissile || cameraFollowsDrone)) {
        if (keyIsDown(LEFT_ARROW)) {
          this.direction = -1;
        } else if (keyIsDown(RIGHT_ARROW)) {
          this.direction = 1;
        }
      }
    }

    // Calculate new position
    const moveAmount = this.speed * this.direction;
    let newX = this.pos.x + moveAmount;

    // Get surface points for new position
    this.updateSurfacePoints(newX);

    // Calculate new Y position based on surface points
    let newY = this.calculateNewYPosition(newX);

    // Check if the new position is valid (not too steep)
    const currentY = this.calculateNewYPosition(this.pos.x);
    const slope = Math.abs(newY - currentY) / Math.abs(newX - this.pos.x);

    if (slope > 12) {
      // If slope is too steep
      this.direction *= -1;
      newX = this.pos.x + this.speed * this.direction;
      this.updateSurfacePoints(newX);
      newY = this.calculateNewYPosition(newX);
    }

    // Update position
    this.pos.x = newX;
    // Smooth vertical motion to avoid small bucket-induced steps
    this.pos.y = lerp(this.pos.y, newY, 0.5);

    // Update rotation angle
    this.updateRotationAngle();
  }

  updateSurfacePoints(centerX) {
    this.surfacePoints = [];
    for (let i = -30; i <= 30; i += 10) {
      const x = centerX + i;
      this.surfacePoints.push({ x: x, y: getCachedSurfaceYAtX(x) });
    }
  }

  calculateNewYPosition(newX) {
    // Find the two closest points
    const leftPoint = this.surfacePoints[2]; // Center point
    const rightPoint = this.surfacePoints[3];

    // Interpolate Y position
    const xDiff = rightPoint.x - leftPoint.x;
    if (xDiff === 0) {
      // If points are at same x position, just use leftPoint y
      return leftPoint.y - this.size / 2;
    }
    const t = (newX - leftPoint.x) / xDiff;
    return lerp(leftPoint.y, rightPoint.y, t) - this.size / 2;
  }

  updateRotationAngle() {
    const leftPoint = this.surfacePoints[2];
    const rightPoint = this.surfacePoints[3];
    const angle = atan2(rightPoint.y - leftPoint.y, rightPoint.x - leftPoint.x);

    // Clamp the target rotation angle
    this.targetRotationAngle = constrain(angle, -this.maxRotationAngle, this.maxRotationAngle);

    // Smoothly interpolate between current rotation and target rotation
    const rotationDifference = this.targetRotationAngle - this.rotationAngle;
    this.rotationAngle += rotationDifference * this.rotationDamping;
  }

  updateLegPhase() {
    this.legPhase = (this.legPhase + this.legSpeed * this.direction) % (2 * Math.PI);
  }

  updateRiderPosition() {
    const riderOffsetY = -this.bodyHeight - this.rider.size / 2;

    // Apply rotation to the offset
    const rotatedOffsetX = cos(this.rotationAngle) - riderOffsetY * sin(this.rotationAngle);
    const rotatedOffsetY = sin(this.rotationAngle) + riderOffsetY * cos(this.rotationAngle);

    this.rider.pos.x = this.pos.x + rotatedOffsetX;
    this.rider.pos.y = this.pos.y + rotatedOffsetY;
  }

  shoot() {
    if (this.shootCooldown > 0) {
      this.shootCooldown--;
      return;
    }

    const target = this.findTarget();
    if (target && target.pos && wrapDx(target.pos.x - this.pos.x) * this.direction > 0) {
      const bulletVel = vectorTo(this.pos, target.pos).normalize().mult(8);
      Bullet.addBullet(this.pos.copy(), bulletVel, 5, true);
      this.shootCooldown = WalkerRobot.SHOOT_SPEED;
      soundManager.play('walkerShoot');

      // Activate freeze burst if cooldown is ready
      if (this.burstDefenseCooldown <= 0) {
        freezeBurst(this);
      }
    }
  }

  findTarget() {
    const targets = [...(Alien.aliens || []), ...(Nest.nests || []), ...(AlienFortress.fortresses || [])];

    // Include worm segments as individual targets
    for (const worm of AlienWorm.worms) {
      targets.push(...worm.segments);
    }

    let closestTarget = null;
    let closestDistanceSq = this.shootRange * this.shootRange;

    for (const target of targets) {
      if (target && target.pos) {
        // Use squared distance to avoid sqrt
        const away = distanceSq(this.pos, target.pos);
        if (away < closestDistanceSq) {
          closestTarget = target;
          closestDistanceSq = away;
        }
      }
    }

    return closestTarget;
  }

  draw() {
    if (!Scene3D.active) this.drawBody();
    this.drawHealthBar();

    drawBurst(this);
  }

  drawBody() {
    push();
    translate(this.pos.x, this.pos.y);
    rotate(this.rotationAngle);
    scale(this.direction, 1);

    // Draw legs
    this.drawLegs();

    // Draw main body (cockpit)
    fill(200);
    beginShape();
    vertex(-15, -this.bodyHeight);
    vertex(15, -this.bodyHeight);
    vertex(18, -this.bodyHeight / 2);
    vertex(12, -5);
    vertex(-12, -5);
    vertex(-18, -this.bodyHeight / 2);
    endShape(CLOSE);

    // Draw chin
    fill(180);
    beginShape();
    vertex(-12, -5);
    vertex(12, -5);
    vertex(10, 0);
    vertex(-10, 0);
    endShape(CLOSE);

    // Draw front viewport (circular)
    fill(100);
    ellipse(0, -this.bodyHeight * 0.6, 15, 15);

    // Draw top hatch
    fill(170);
    rect(-10, -this.bodyHeight - 5, 20, 5);

    pop();
  }

  drawLegs() {
    this.drawLeg(-10, 0, this.legPhase);
    this.drawLeg(10, 0, this.legPhase - Math.PI);
    this.drawLeg(10, 0, this.legPhase - Math.PI / 2);
    this.drawLeg(-10, 0, this.legPhase - Math.PI / 2);
  }

  drawLeg(startX, startY, phase) {
    const footForward = 15;
    const footBackward = -15;

    const footX = map(cos(phase), -1, 1, footBackward, footForward);
    const footY = abs(sin(phase)) * this.stepHeight;

    const kneeX = footX / 2;
    const kneeY = this.legLength / 2 - footY / 2;

    stroke(160);
    strokeWeight(4);

    // Draw thigh
    line(startX, startY, startX + kneeX, startY + kneeY);

    // Draw shin
    line(startX + kneeX, startY + kneeY, startX + footX, startY + this.legLength - footY);

    // Draw foot
    const footAngle = atan2(footY, footX) + PI / 2;
    const toeX = startX + footX + cos(footAngle) * this.footLength;
    const toeY = startY + this.legLength - footY + sin(footAngle) * this.footLength;
    line(startX + footX, startY + this.legLength - footY, toeX, toeY);

    // Draw joints
    fill(140);
    noStroke();
    ellipse(startX, startY, 8, 8); // Hip joint
    ellipse(startX + kneeX, startY + kneeY, 6, 6); // Knee joint
  }

  drawHealthBar() {
    push();
    translate(this.pos.x, this.pos.y);
    translate(0, -this.size - 10);

    const barWidth = 40; // Total width of the health bar
    const barHeight = 3; // Height of the health bar

    fill(255, 0, 0);
    const fillWidth = map(this.health, 0, this.maxHealth, 0, barWidth);
    rect(-fillWidth / 2, 0, barWidth, barHeight);
    fill(200);
    rect(-fillWidth / 2, 0, fillWidth, barHeight);

    pop();
  }

  takeDamage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      this.destroy();
    }
  }

  checkBulletCollision() {
    for (const bullet of Bullet.activeObjects) {
      if (!bullet.isPlayerBullet) {
        // Use squared distance to avoid sqrt
        if (overlaps(this, bullet)) {
          this.takeDamage(10);
          Bullet.recycle(bullet);
          return true;
        }
      }
    }
    return false;
  }

  destroy() {
    const index = WalkerRobot.walkers.indexOf(this);
    if (index !== -1) {
      if (astronaut.ridingWalker === this) {
        astronaut.dismountWalker();
      }

      WalkerRobot.walkers.splice(index, 1);
      explosions.push(new Explosion(this.pos, this.size, color(150, 150, 150), color(100, 100, 100)));
      soundManager.play('walker');
    }
  }

  static spawnWalker(spawnPos) {
    if (WalkerRobot.walkers.length < WalkerRobot.MAX_WALKERS && WalkerRobot.spawnCooldown <= 0) {
      const newWalker = new WalkerRobot(spawnPos);
      WalkerRobot.walkers.push(newWalker);
      newWalker.direction = astronaut.facing;
      soundManager.play('walker');
      WalkerRobot.spawnCooldown = WalkerRobot.SPAWN_COOLDOWN_TIME;
      return newWalker;
    }
    return null;
  }

  static updateWalkers() {
    if (WalkerRobot.spawnCooldown > 0) {
      WalkerRobot.spawnCooldown--;
    }
    for (let i = WalkerRobot.walkers.length - 1; i >= 0; i--) {
      const walker = WalkerRobot.walkers[i];
      if (walker.health > 0) walker.update();
      else walker.destroy(); // Worn down by the weather
    }
  }

  static drawWalkers() {
    for (const walker of WalkerRobot.walkers) {
      if (isInView(walker.pos, walker.size)) {
        walker.draw();
      }
    }
  }

  static resetWalkers() {
    WalkerRobot.walkers = [];
    WalkerRobot.spawnCooldown = 0;
    WalkerRobot.walkerCounter = 0;
  }
}
