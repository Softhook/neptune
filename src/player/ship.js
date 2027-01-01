class Ship extends Entity {
  // Static flag to allow global disabling of thrust (e.g., during lightning storms)
  static enginesLocked = false;
  constructor(pos, vel, size) {
    super(pos, vel, size);
    this.angle = -PI / 2;
    this.hasGrabbedPod = false;
    this.isLanded = false;
    this.thrustPower = 0.1;
    this.rotationSpeed = 0.05;
    this.bulletSpeed = 10;
    this.bombSpeed = 1;
    this.safeLandingVelocity = 2.5;
    this.frictionCoefficient = 0.995;
    this.hasParachute = true;
    this.parachuteDeployed = false;
    this.parachuteSize = this.size * 3;
    this.parachuteDrag = 0.01;
    this.isZapped = false;
    this.zapTimer = 0;
    this.isMainShip = false;
    this.particleCount = 3;
  }

  update() {
    if (!this.isLanded) {
      this.applyPhysics();
      this.applyWind();
      this.applyFriction();
    }

    this.handleInput();

    this.zapTimer--;
    this.zapTimer <= 0 && (this.isZapped = false);

    this.handlePodInteraction();
    this.constrainToWorld();
    this.parachuteDeployed && this.applyParachuteDrag();

    if (this.isMainShip) {
      this.isThrusting && !this.isLanded && !this.isZapped
        ? soundManager.loopIfNotPlaying('shipThrust')
        : soundManager.stop('shipThrust');
    }
  }

  dropBase() {
    if (money > 500) {
      money -= 500;
      // basePos.x is at center of ship, which becomes center of base
      const basePos = this.pos.copy();
      basePos.y = getCachedSurfaceYAtX(basePos.x);
      new MoonBase(MoonBase.BASE_WIDTH, MoonBase.BASE_HEIGHT, basePos);
      soundManager.play('shipDropOffPod');
      announcer.speak('Base deployed', 0, 1, 1000);
      MapLabel.scanWorld(); // Names the new base straight away
    }
  }

  applyPhysics() {
    this.vel.add(gravity);
    super.update();
    if (this.pos.y + this.size / 2 > this.getSurfaceY()) {
      this.checkImpact();
    }
  }

  applyFriction() {
    !this.isThrusting && this.vel.mult(this.frictionCoefficient);
  }

  applyWind() {
    const windForce = this.parachuteDeployed ? wind.copy().mult(5) : wind.copy();
    this.vel.add(windForce);
  }

  handleInput() {
    if (cameraFollowsMissile || cameraFollowsDrone) return;

    const isStormActive = magneticStorm.isActive;
    const upKey = isStormActive ? DOWN_ARROW : UP_ARROW;
    const leftKey = isStormActive ? RIGHT_ARROW : LEFT_ARROW;
    const rightKey = isStormActive ? LEFT_ARROW : RIGHT_ARROW;

    keyIsDown(upKey) ? this.thrust() : (this.isThrusting = false);
    keyIsDown(leftKey) && this.rotate(-1);
    keyIsDown(rightKey) && this.rotate(1);
  }

  constrainToWorld() {
    this.pos.y = constrain(this.pos.y, 20, height);
  }

  draw() {
    push();
    translate(this.pos.x, this.pos.y);
    if (!Scene3D.active) {
      this.parachuteDeployed && this.drawParachute();
      rotate(this.angle);
      fill(255);
      triangle(-this.size / 2, -this.size / 2, this.size, 0, -this.size / 2, this.size / 2);
    }
    pop();
    if (Scene3D.active) Scene3D.drawShip();
    else if (this.isZapped) this.drawForcefield();
  }

  thrust() {
    // Prevent thrust when a global engine lock (e.g., Lightning Storm) is active
    if (Ship.enginesLocked) {
      this.isThrusting = false;
      return; // Early exit: engines are disabled
    }

    if (energy > 0 && !this.isZapped) {
      const thrust = p5.Vector.fromAngle(this.angle, this.thrustPower);
      this.vel.add(thrust);
      energy--;
      this.isLanded && this.takeOff();
      Particle.createThrustParticles(this);
      this.isThrusting = true;
    } else {
      this.isThrusting = false;
    }
    // Sound handling only for the main ship
    this.isMainShip && (this.isThrusting ? soundManager.loopIfNotPlaying('shipThrust') : soundManager.stop('shipThrust'));
  }

  takeOff() {
    this.isLanded = false;
    this.vel.set(0, 0);
    this.pos.y -= 1;
  }

  rotate(dir) {
    this.angle += dir * this.rotationSpeed;
  }

  shoot() {
    if (energy >= 1) {
      const bulletSpawnPos = this.calculateBulletSpawnPosition();
      const surfaceY = getCachedSurfaceYAtX(bulletSpawnPos.x);
      if (bulletSpawnPos.y <= surfaceY) {
        const bulletVel = p5.Vector.fromAngle(this.angle, this.bulletSpeed);
        Bullet.addBullet(bulletSpawnPos, bulletVel, 5, true);
        energy--;
        soundManager.play('shipShooting');
      }
    }
  }

  calculateBulletSpawnPosition() {
    return this.pos.copy().add(p5.Vector.fromAngle(this.angle, this.size));
  }

  shootBomb() {
    if (energy >= 50 && !this.isLanded) {
      const bombSpawnPos = this.calculateBombSpawnPosition();
      const surfaceY = getCachedSurfaceYAtX(bombSpawnPos.x);
      if (bombSpawnPos.y <= surfaceY) {
        const bombVel = this.vel.copy().add(p5.Vector.fromAngle(this.angle + PI, this.bombSpeed));
        bombs.push(new Bomb(bombSpawnPos, bombVel, 10));
        energy -= 50;
      }
    }
  }

  calculateBombSpawnPosition() {
    return this.pos.copy().add(p5.Vector.fromAngle(this.angle + PI, this.size / 2));
  }

  handlePodInteraction() {
    if (!pod || (!this.hasGrabbedPod && !pod.isPickedUp() && this.isNearPod())) {
      this.grabPod();
    }

    if (this.hasGrabbedPod) {
      this.updatePodPosition();
      this.isLanded && this.isOverBase() && this.dropOffPod();
    }
  }

  isNearPod() {
    if (!pod) return false;
    return worldDist(this.pos, pod.pos) < this.size / 2 + pod.size / 2;
  }

  grabPod() {
    if (!pod) return;
    this.hasGrabbedPod = true;
    pod.updatePickupState('ship');
    money += 100;
    soundManager.play('shipDropOffPod');

    const spawnChance = 0.7;
    if (random() < spawnChance) {
      const enemyType = random(['Hunter', 'Destroyer', 'Zapper']);
      switch (enemyType) {
        case 'Hunter':
          Hunter.spawnHunter();
          break;
        case 'Destroyer':
          Destroyer.spawnDestroyer();
          break;
        case 'Zapper':
          Zapper.spawnZapper();
          break;
      }
    }
  }

  dropOffPod() {
    if (!pod) return;
    money += 500;
    energy = Math.min(energy + 10000, maxEnergy);
    this.hasGrabbedPod = false;
    soundManager.play('shipDropOffPod');
    placePodOnSurface();
  }

  updatePodPosition() {
    if (pod) {
      pod.pos = p5.Vector.add(this.pos, p5.Vector.fromAngle(this.angle + PI, this.size));
    }
  }

  isOverBase() {
    for (const base of MoonBase.moonBases) {
      // base.pos.x is now at center, so check if within half width on each side
      if (Math.abs(wrapDx(this.pos.x - base.pos.x)) < base.width / 2 && Math.abs(this.pos.y - (base.pos.y - this.size / 2)) < 5) {
        return true;
      }
    }
    return false;
  }

  findBaseUnder() {
    for (const base of MoonBase.moonBases) {
      // base.pos.x is now at center, so check if within half width on each side
      if (Math.abs(wrapDx(this.pos.x - base.pos.x)) < base.width / 2) {
        return base;
      }
    }
    return null;
  }

  getSurfaceY() {
    const base = this.findBaseUnder();
    return base ? base.pos.y : getCachedSurfaceYAtX(this.pos.x);
  }

  placeOnMoonBase() {
    const nearestBase = this.findNearestBase();
    if (nearestBase) {
      // base.pos.x is now already at center
      const baseCenter = nearestBase.pos.x;
      const surfaceY = this.getSurfaceY();
      this.pos.set(baseCenter, Math.min(nearestBase.pos.y, surfaceY) - this.size / 2);
      this.vel.set(0, 0);
      this.angle = -PI / 2;
      this.isLanded = true;
    }
  }

  findNearestBase() {
    let nearestBase = null;
    let shortestDistance = Infinity;
    for (const base of MoonBase.moonBases) {
      // base.pos.x is now at center, so no need to add width / 2
      const distance = worldDist(this.pos, base.pos);
      if (distance < shortestDistance) {
        shortestDistance = distance;
        nearestBase = base;
      }
    }
    return nearestBase;
  }

  checkImpact() {
    if (this.pos.y + this.size / 2 > this.getSurfaceY()) {
      return this.aCrashOrAlanding() ? this.land(this.getSurfaceY()) : (energy -= 10000);
    }
    return false;
  }

  aCrashOrAlanding() {
    return this.vel.mag() < this.safeLandingVelocity;
  }

  land(surfaceY) {
    this.pos.y = surfaceY - this.size / 2;
    this.vel.set(0, 0);
    this.isLanded = true;
    this.parachuteDeployed = false;
  }

  toggleParachute() {
    this.hasParachute && !this.isLanded && (this.parachuteDeployed = !this.parachuteDeployed);
  }

  applyParachuteDrag() {
    const dragForce = this.vel
      .copy()
      .mult(-1)
      .normalize()
      .mult(this.parachuteDrag * this.vel.magSq());
    this.vel.add(dragForce);
  }

  drawParachute() {
    push();
    translate(0, -this.size * 1.5);

    // Draw the arc outline and lines
    noFill();
    stroke(200, 200, 255);
    strokeWeight(1);
    arc(0, 0, this.parachuteSize, this.parachuteSize, PI, TWO_PI);

    // Parachute lines
    line(-this.parachuteSize / 2, 0, 0, this.size * 1.5);
    line(this.parachuteSize / 2, 0, 0, this.size * 1.5);
    line(-this.parachuteSize / 4, 0, 0, this.size * 1.5);
    line(this.parachuteSize / 4, 0, 0, this.size * 1.5);

    // Draw a slight upward curve at the bottom of the parachute connecting the two sides
    noFill();
    beginShape();
    vertex(-this.parachuteSize / 2, 0);
    bezierVertex(
      -this.parachuteSize / 4,
      -this.parachuteSize * 0.08, // control point left
      this.parachuteSize / 4,
      -this.parachuteSize * 0.08, // control point right
      this.parachuteSize / 2,
      0
    );
    endShape();

    pop();
  }

  applyZapEffect(duration) {
    this.isZapped = true;
    this.zapTimer = duration;
    // Release the pod if the ship is carrying it
    if (this.hasGrabbedPod) {
      this.hasGrabbedPod = false;
      placePodOnSurface();
    }
  }

  drawForcefield() {
    push();
    translate(this.pos.x, this.pos.y);
    noFill();
    stroke(0, 100, 255, 100);
    strokeWeight(2);
    ellipse(0, 0, this.size * 3);
    pop();
  }
}
