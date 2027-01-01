// Who the player is moving at the moment
const thePlayer = () => (isWalking ? astronaut : ship);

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

    // Slow on foot in the sea, and light
    const isDeep = waterDepth(this.pos.x) > this.size / 2;
    if (isDeep && !this.ridingWalker) this.vel.x *= 0.45;
    this.isWet = this.pos.y > SEA_LEVEL && isDeep;
    Bubble.trail(this, 40);

    // Apply gravity if jumping
    if (this.isJumping) {
      this.vel.y += gravity.y * (this.isWet ? 0.4 : 1);
    } else {
      // If not jumping, follow the moon surface
      const feet = this.pos.y + this.size / 2, ahead = { x: this.pos.x + this.vel.x, y: this.pos.y };
      const surfaceY = groundUnder(ahead);
      if (isUnderground(this.pos) !== isUnderground(ahead) && isRock({ x: ahead.x, y: feet - this.size * 0.8 })) this.vel.x = 0; // The far end
      else if (surfaceY > feet + 30) this.isJumping = true; // Off the edge
      else this.vel.y = surfaceY - feet;
    }
    if (isUnderground(this.pos)) {
      const touch = touchesCave({ x: this.pos.x + this.vel.x, y: this.pos.y + this.vel.y }, this.size / 2);
      if (touch && touch.x * this.vel.x < 0) this.vel.x = 0;
      if (touch && touch.y > 0.5 && this.vel.y < 0) this.vel.y = 0;
    }

    super.update();

    // Check for landing
    const surfaceY = groundUnder(this.pos);
    if (this.pos.y + this.size / 2 >= surfaceY) {
      this.pos.y = surfaceY - this.size / 2;
      this.vel.y = 0;
      this.isJumping = false;
    }

    // Constrain to world bounds after position updates to prevent drifting out of bounds
    this.constrainToWorld();

    if (cameraFollowsMissile || cameraFollowsDrone) return; // Disable controls if missile or drone active

    if (this.ridingWalker) {
      this.ridingWalker.updateRiderPosition(); // The walker is steered in its own update
    } else {
      // Handle horizontal movement
      if (keyIsDown(LEFT_ARROW)) {
        this.vel.x = -this.walkSpeed * this.climbPace(-1);
        this.facing = -1;
      } else if (keyIsDown(RIGHT_ARROW)) {
        this.vel.x = this.walkSpeed * this.climbPace(1);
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

  // How much of its speed it keeps walking that way: all of it on the flat and downhill, and less the steeper the climb
  climbPace(direction) {
    if (this.isJumping) return 1;
    const ahead = 10, climb = groundUnder(this.pos) - groundUnder({ x: this.pos.x + direction * ahead, y: this.pos.y });
    return 1 / (1 + 0.8 * max(0, climb / ahead));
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
    return closestTo(this.pos, WalkerRobot.walkers);
  }

  isCloseToWalker(walker) {
    const distSq = distanceSq(this.pos, walker.pos);
    const threshold = this.size + walker.size;
    return distSq < threshold * threshold;
  }

  mountWalker(walker) {
    this.ridingWalker = walker;
    walker.rider = this;
    this.vel.set(0, 0);
    this.isJumping = false;
  }

  dismountWalker() {
    if (this.ridingWalker) {
      this.ridingWalker.rider = null;
      this.ridingWalker = null;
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
    MoonBase.deploy(this.pos.x);
  }

  startBombThrow() {
    if (this.bombThrowCooldown <= 0 && energy >= 50) {
      this.bombThrowStartTime = GameTimer.now;
      this.isHoldingBombThrow = true;
    }
  }

  releaseBombThrow() {
    if (this.bombThrowCooldown <= 0 && energy >= 50) {
      const holdTime = GameTimer.now - this.bombThrowStartTime;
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
