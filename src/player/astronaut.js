class Astronaut extends Entity {
  constructor(pos, size) {
    super(pos, createVector(0, 0), size);
    this.uniqueId = 'astronaut-main'; // Unique identifier for serialization
    this.walkSpeed = 2;
    this.sprite = this.createSprite(color(255));
    this.hasGrabbedPod = false;
    this.isInShip = true;
    this.facing = 1; // 1 for right, -1 for left
    this.targetAngle = 0;
    this.targetLineLength = 15; // Shorter targeting line
    this.targetLineOffset = 15; // Offset from astronaut's body

    // Jump-related properties
    this.jumpForce = -2.5; // Negative because y-axis is inverted
    this.isJumping = false;
    this.jumpCooldown = 0;
    this.jumpCooldownTime = 30; // 0.5 seconds at 60 fps
    this.horizontalJumpSpeed = 4; // Horizontal speed during jump

    //Throwing
    this.bombThrowCooldown = 0;
    this.bombThrowCooldownTime = 20;
    this.bombThrowStartTime = 0;
    this.maxThrowStrength = 10; // Maximum throw strength
    this.minThrowStrength = 1; // Minimum throw strength
    this.maxHoldTime = 800; // Time in milliseconds to reach max strength
    this.isHoldingBombThrow = false;

    this.ridingWalker = null;
  }

  createSprite(spriteColor) {
    const sprite = createSprite(20, 30);
    sprite.fill(spriteColor);
    sprite.noStroke();
    sprite.ellipse(10, 8, 16, 16); // Head
    sprite.rect(6, 16, 8, 12); // Body
    sprite.rect(2, 16, 4, 8); // Left arm
    sprite.rect(14, 16, 4, 8); // Right arm
    sprite.rect(6, 28, 3, 6); // Left leg
    sprite.rect(11, 28, 3, 6); // Right leg
    return sprite;
  }

  updateSpriteColor() {
    let spriteColor;
    if (this.walkSpeed < 2) {
      spriteColor = color(0, 255, 0); // Slow
    }
    if (this.walkSpeed === 2) {
      spriteColor = color(255); // White normal
    }
    if (this.walkSpeed === 3) {
      spriteColor = color(255, 255, 200);
    }
    if (this.walkSpeed === 4) {
      spriteColor = color(255, 200, 200);
    }

    this.sprite = this.createSprite(spriteColor);
  }

  update() {
    this.constrainToWorld();

    // Apply gravity if jumping
    if (this.isJumping) {
      this.vel.y += gravity.y;
    } else {
      // If not jumping, follow the moon surface
      const surfaceY = getCachedSurfaceYAtX(this.pos.x + this.vel.x);
      this.vel.y = surfaceY - (this.pos.y + this.size / 2);
    }

    super.update();

    // Check for landing
    const surfaceY = getCachedSurfaceYAtX(this.pos.x);
    if (this.pos.y + this.size / 2 >= surfaceY) {
      this.pos.y = surfaceY - this.size / 2;
      this.vel.y = 0;
      this.isJumping = false;
    }

    // Constrain to world bounds after position updates to prevent drifting out of bounds
    this.constrainToWorld();

    if (cameraFollowsMissile || cameraFollowsDrone) return; // Disable controls if missile or drone active

    if (this.ridingWalker) {
      // Update position based on the walker's position
      this.pos.x = this.ridingWalker.pos.x;
      this.pos.y = this.ridingWalker.pos.y - this.ridingWalker.bodyHeight - this.size / 2;

      if (keyIsDown(LEFT_ARROW)) {
        this.facing = -1;
      } else if (keyIsDown(RIGHT_ARROW)) {
        this.facing = 1;
      }
    } else {
      // Handle horizontal movement
      if (keyIsDown(LEFT_ARROW)) {
        this.vel.x = -this.walkSpeed;
        this.facing = -1;
      } else if (keyIsDown(RIGHT_ARROW)) {
        this.vel.x = this.walkSpeed;
        this.facing = 1;
      } else {
        this.vel.x = 0;
      }

      // Handle jumping
      if (this.jumpCooldown > 0) {
        this.jumpCooldown--;
      }

      if (keyIsDown(90) && !this.isJumping && this.jumpCooldown === 0) {
        // 90 is the keyCode for 'z'
        this.jump();
      }
    }

    // Adjust target angle - only if camera is not following missile/drone
    if (!cameraFollowsMissile && !cameraFollowsDrone) {
      if (keyIsDown(UP_ARROW)) {
        this.targetAngle = max(this.targetAngle - 0.05, -PI / 2);
      } else if (keyIsDown(DOWN_ARROW)) {
        this.targetAngle = min(this.targetAngle + 0.05, PI / 2);
      }
    }

    // Check for bomb throw release
    if (this.isHoldingBombThrow && !keyIsDown(32)) {
      // 32 is spacebar
      this.releaseBombThrow();
    }

    if (this.hasGrabbedPod && pod) {
      pod.pos = this.pos.copy();
      pod.pos.y -= this.size / 2 + 5; // Position pod above astronaut's head
    }

    this.checkPodInteraction();
    this.checkBaseInteraction();

    if (this.bombThrowCooldown > 0) {
      this.bombThrowCooldown--;
    }
  }

  constrainToWorld() {
    // Constrain vertical position and reset velocity when hitting boundaries
    if (this.pos.y < this.size / 2) {
      this.pos.y = this.size / 2;
      this.vel.y = 0; // Stop upward movement when hitting top boundary
    }
    if (this.pos.y > height - this.size / 2) {
      this.pos.y = height - this.size / 2;
      this.vel.y = 0; // Stop downward movement when hitting bottom boundary
    }
  }

  checkWalkerInteraction() {
    if (this.ridingWalker) {
      this.dismountWalker();
    } else {
      const nearestWalker = this.findNearestWalker();
      if (nearestWalker && this.isCloseToWalker(nearestWalker)) {
        this.mountWalker(nearestWalker);
      }
    }
  }

  findNearestWalker() {
    let nearestWalker = null;
    let minDistance = Infinity;

    for (const walker of WalkerRobot.walkers) {
      // Use squared distance to avoid sqrt
      const distSq = distanceSq(this.pos, walker.pos);
      if (distSq < minDistance * minDistance) {
        minDistance = Math.sqrt(distSq); // Only calculate sqrt when we find a new minimum
        nearestWalker = walker;
      }
    }

    return nearestWalker;
  }

  isCloseToWalker(walker) {
    const distSq = distanceSq(this.pos, walker.pos);
    const threshold = this.size + walker.size;
    return distSq < threshold * threshold;
  }

  mountWalker(walker) {
    this.ridingWalker = walker;
    this.isRidingWalker = true;
    walker.rider = this;
    walker.hasRider = true;
  }

  dismountWalker() {
    if (this.ridingWalker) {
      this.ridingWalker.rider = null;
      this.ridingWalker.hasRider = false;
      this.ridingWalker = null;
      this.isRidingWalker = false;
      // Smoothly settle onto surface after dismount
      const targetY = getCachedSurfaceYAtX(this.pos.x) - this.size / 2;
      this.pos.y = lerp(this.pos.y, targetY, 0.6);
    }
  }

  draw() {
    if (this.isInShip || Scene3D.active) return; // Skip drawing if in ship

    push();
    translate(this.pos.x, this.pos.y);
    scale(this.facing, 1); // Flip the sprite based on facing
    image(this.sprite, -this.size / 2, -this.size / 2);
    pop();

    // Draw targeting line
    stroke(255); // White color
    strokeWeight(1);
    const lineStart = createVector(
      this.pos.x + this.facing * this.targetLineOffset * cos(this.targetAngle),
      this.pos.y + this.targetLineOffset * sin(this.targetAngle)
    );
    const lineEnd = createVector(
      lineStart.x + this.facing * this.targetLineLength * cos(this.targetAngle),
      lineStart.y + this.targetLineLength * sin(this.targetAngle)
    );
    line(lineStart.x, lineStart.y, lineEnd.x, lineEnd.y);
    noStroke();

    // Draw pod if astronaut is carrying it
    if (this.hasGrabbedPod && pod) {
      fill(255, 0, 0);
      ellipse(this.pos.x, this.pos.y - this.size / 2 - 5, pod.size / 2, pod.size / 2);
    }
  }

  placeDrillRig() {
    if (energy >= 100) {
      const rigPos = createVector(this.pos.x, getCachedSurfaceYAtX(this.pos.x) - 15);
      if (DrillRig.placeRig(rigPos)) {
        energy -= 100;
      }
    }
  }

  jump() {
    this.vel.y = this.jumpForce;
    this.isJumping = true;
    this.jumpCooldown = this.jumpCooldownTime;

    // Preserve horizontal momentum when jumping
    if (keyIsDown(LEFT_ARROW)) {
      this.vel.x = -this.horizontalJumpSpeed;
    } else if (keyIsDown(RIGHT_ARROW)) {
      this.vel.x = this.horizontalJumpSpeed;
    }

    soundManager.play('astronautJump');
  }

  dropBase() {
    const basePos = this.pos.copy();
    basePos.y = getCachedSurfaceYAtX(basePos.x);
    new MoonBase(MoonBase.BASE_WIDTH, MoonBase.BASE_HEIGHT, basePos);
    soundManager.play('shipDropOffPod');
    announcer.speak('Base deployed', 0, 1, 1000);
  }

  startBombThrow() {
    if (this.bombThrowCooldown <= 0 && energy >= 50) {
      this.bombThrowStartTime = millis();
      this.isHoldingBombThrow = true;
    }
  }

  releaseBombThrow() {
    if (this.bombThrowCooldown <= 0 && energy >= 50) {
      const holdTime = millis() - this.bombThrowStartTime;
      let throwStrength = map(holdTime, 0, this.maxHoldTime, this.minThrowStrength, this.maxThrowStrength);
      throwStrength = constrain(throwStrength, this.minThrowStrength, this.maxThrowStrength);

      const bombStartPos = createVector(
        this.pos.x + this.facing * this.targetLineOffset * cos(this.targetAngle),
        this.pos.y + this.targetLineOffset * sin(this.targetAngle)
      );

      const bombVel = createVector(throwStrength * this.facing * cos(this.targetAngle), throwStrength * sin(this.targetAngle));

      bombs.push(new Bomb(bombStartPos, bombVel, 10));

      energy -= 50;
      this.bombThrowCooldown = this.bombThrowCooldownTime;
    }
    this.isHoldingBombThrow = false;
  }

  checkPodInteraction() {
    if (!pod || (!this.hasGrabbedPod && !pod.isPickedUp() && this.isNearPod())) {
      this.grabPod();
    }
  }

  isNearPod() {
    if (!pod) return false;
    return worldDist(this.pos, pod.pos) < this.size / 2 + pod.size / 2;
  }

  grabPod() {
    if (!pod) return;
    this.hasGrabbedPod = true;
    pod.updatePickupState('astronaut');
    money += 50;
  }

  checkBaseInteraction() {
    if (this.hasGrabbedPod) {
      for (const base of MoonBase.moonBases) {
        if (this.isOverBase(base)) {
          this.dropOffPod();
          break;
        }
      }
    }
  }

  isOverBase(base) {
    // base.pos.x is now at center, so check if within half width on each side
    return Math.abs(wrapDx(this.pos.x - base.pos.x)) < base.width / 2 && Math.abs(this.pos.y - (base.pos.y - this.size / 2)) < 20;
  }

  dropOffPod() {
    if (!pod || !this.hasGrabbedPod) return; // Safety check

    this.hasGrabbedPod = false;
    pod.updatePickupState(null); // Reset the pod's pickup state
    money += 500; // Bonus for delivering pod to base
    energy += 5000; // Energy bonus for pod delivery

    if (energy >= maxEnergy) {
      energy = maxEnergy;
    }
    soundManager.play('shipDropOffPod');

    // Immediately place the pod on the surface
    placePodOnSurface();
  }

  placeShield() {
    energy -= 50;
    const shieldPos = createVector(this.pos.x, getCachedSurfaceYAtX(this.pos.x));
    Shield.createShield(shieldPos);
  }

  placeTurret() {
    const MAX_TURRETS = 5; // Maximum number of turrets allowed
    const turretPos = createVector(this.pos.x, getCachedSurfaceYAtX(this.pos.x) - 15);

    if (turrets.length < MAX_TURRETS) {
      turrets.push(new Turret(turretPos));
    } else {
      turrets.shift(); // Remove the oldest turret
      turrets.push(new Turret(turretPos));
    }
  }

  isCloseToShip() {
    return worldDist(this.pos, ship.pos) < this.size + ship.size;
  }
}
