class WalkerRobot extends Entity {
  static walkerCounter = 0;
  static walkers = [];
  static MAX_WALKERS = 0;
  static spawnCooldown = 0;
  static SPAWN_COOLDOWN_TIME = 600; // 10 seconds at 60 fps
  static SHOOT_SPEED = 40;

  // Where each leg joins the body (x along it, z towards the player), and how far through its stride it is ahead of the
  // first. One foot is in the air at a time, and the others stay where they are on the ground while the body passes over
  static LEGS = [{ x: -10, z: 9, turn: 0 }, { x: 10, z: 9, turn: 0.25 }, { x: -10, z: -9, turn: 0.5 }, { x: 10, z: -9, turn: 0.75 }];
  static STRIDE = 36;   // How far it walks while each leg takes one step
  static STANDING = 0.72; // The part of a stride that a foot is on the ground for
  static STEP_HEIGHT = 7;
  static HIP_HEIGHT = 2; // Above its middle
  static BONE = 18;     // Length of the upper and the lower leg
  static ANKLE = 2;
  static SEAT_HEIGHT = 21; // Of the rider's middle, above its own

  constructor(pos) {
    super(pos, createVector(0, 0), 60);
    this.uniqueId = `walker-${++WalkerRobot.walkerCounter}`;
    this.health = 300;
    this.maxHealth = 300;
    this.speed = 0.5;
    this.direction = random() < 0.5 ? -1 : 1; // -1 for left, 1 for right
    this.shootCooldown = 0;
    this.shootRange = 250;
    this.bodyHeight = 20;
    this.legPhase = 0;
    this.rotationAngle = 0;
    this.targetRotationAngle = 0;
    this.rotationDamping = 0.1; // Adjust this value to change dampening strength
    this.maxRotationAngle = PI / 4; // Maximum rotation angle (45 degrees)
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
    this.legPhase = (this.legPhase + ((newX - this.pos.x) / WalkerRobot.STRIDE) * TWO_PI) % TWO_PI; // In step with the ground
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
    const leftPoint = this.surfacePoints[1]; // Under its back and front feet
    const rightPoint = this.surfacePoints[5];
    const angle = atan2(rightPoint.y - leftPoint.y, rightPoint.x - leftPoint.x);

    // Clamp the target rotation angle
    this.targetRotationAngle = constrain(angle, -this.maxRotationAngle, this.maxRotationAngle);

    // Smoothly interpolate between current rotation and target rotation
    const rotationDifference = this.targetRotationAngle - this.rotationAngle;
    this.rotationAngle += rotationDifference * this.rotationDamping;
  }

  // The rider sits in the top of the body, and leans and turns with it
  updateRiderPosition() {
    this.rider.pos.x = this.pos.x + WalkerRobot.SEAT_HEIGHT * sin(this.rotationAngle);
    this.rider.pos.y = this.pos.y - WalkerRobot.SEAT_HEIGHT * cos(this.rotationAngle);
    this.rider.facing = this.direction;
  }

  // Where the hip, knee and foot of a leg are, measured from the middle of the walker, and the slope the foot stands on.
  // yaw is how far the walker is turned away from facing right, seen from above
  legPose({ x, z, turn }, yaw) {
    const { STRIDE, STANDING, STEP_HEIGHT, HIP_HEIGHT, BONE, ANKLE } = WalkerRobot;
    const along = x * Math.cos(yaw) + z * Math.sin(yaw), depth = z * Math.cos(yaw) - x * Math.sin(yaw);
    const lean = { x: Math.cos(this.rotationAngle), y: Math.sin(this.rotationAngle) };
    const hip = { x: along * lean.x + HIP_HEIGHT * lean.y, y: along * lean.y - HIP_HEIGHT * lean.x, z: depth };

    const stride = (((this.legPhase / TWO_PI + turn) % 1) + 1) % 1, reach = STRIDE * STANDING;
    const swing = Math.max(0, (stride - STANDING) / (1 - STANDING)); // 0 while the foot is down, then up to 1 as it moves on
    const ahead = swing ? swing * swing * (3 - 2 * swing) - 0.5 : 0.5 - stride / STANDING;
    const footX = along * 1.2 + ahead * reach, groundAt = across => getSurfaceYAtX(this.pos.x + across);
    const foot = { x: footX, y: groundAt(footX) - this.pos.y + Math.abs(depth) * 0.3 - STEP_HEIGHT * Math.sin(swing * Math.PI), z: depth };
    const slope = Math.atan2(groundAt(footX + 4) - groundAt(footX - 4), 8);

    // The knee bends outwards. On very steep ground the leg is stretched instead, so that the foot still reaches
    const dx = foot.x - hip.x, dy = foot.y - ANKLE - hip.y, far = Math.hypot(dx, dy) || 1;
    const bend = Math.sqrt(Math.max(0, BONE * BONE - (far * far) / 4)) * Math.sign(along);
    const knee = { x: hip.x + dx / 2 + (dy / far) * bend, y: hip.y + dy / 2 - (dx / far) * bend, z: depth };
    return { hip, knee, foot, slope };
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
    const wormSegments = AlienWorm.worms.flatMap(worm => worm.segments);
    return closestTo(this.pos, [...Alien.aliens, ...Nest.nests, ...AlienFortress.fortresses, ...wormSegments], this.shootRange);
  }

  draw() {
    if (!Scene3D.active) this.drawBody();
    drawAt(this.pos, () => this.drawHealthBar());

    drawBurst(this);
  }

  drawBody() {
    push();
    translate(this.pos.x, this.pos.y);
    this.drawLegs();
    rotate(this.rotationAngle);
    scale(this.direction, 1);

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

    // Draw top hatch, which is open when someone sits in it
    fill(170);
    if (!this.rider) rect(-10, -this.bodyHeight - 5, 20, 5);

    pop();
  }

  drawLegs() {
    for (const leg of WalkerRobot.LEGS) {
      const { hip, knee, foot, slope } = this.legPose(leg, this.direction > 0 ? 0 : Math.PI);
      const ankleY = foot.y - WalkerRobot.ANKLE, toe = 5;
      stroke(160);
      strokeWeight(4);
      line(hip.x, hip.y, knee.x, knee.y);
      line(knee.x, knee.y, foot.x, ankleY);
      line(foot.x - toe * cos(slope), ankleY - toe * sin(slope), foot.x + toe * cos(slope), ankleY + toe * sin(slope));

      fill(140);
      noStroke();
      ellipse(hip.x, hip.y, 8, 8);
      ellipse(knee.x, knee.y, 6, 6);
    }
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
    drawInView(WalkerRobot.walkers);
  }

  static resetWalkers() {
    WalkerRobot.walkers = [];
    WalkerRobot.spawnCooldown = 0;
    WalkerRobot.walkerCounter = 0;
  }
}
