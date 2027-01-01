class AlienQueen extends Entity {
  // Her timers are named after her: queenAppear and so on
  get timerPrefix() {
    return 'queen';
  }

  get title() {
    return 'Queen';
  }

  constructor(pos, size) {
    super(pos, createVector(0, 0), size);
    this.maxHealth = 350; //350
    this.health = this.maxHealth;
    this.spawnCooldownTime = 250;
    this.movementSpeed = 1.5;
    this.baseColor = color(200, 0, 200);
    this.colorOffset = 0;
    this.direction = random() < 0.5 ? -1 : 1; // Random initial direction

    this.radius = size / 2;
    this.corners = [];
    this.springs = [];
    this.friction = 0.99;
    this.rollingSensitivity = 0.01;

    this.hasDied = false;
    this.isAlive = false;
    this.isLeaving = false;
    this.burstDefenseRadius = 600;
    this.burstDefenseMaxCooldown = 300;
    this.burstDefenseForce = 8;
    this.burstDefenseAnimationFrames = 60;
    this.currentBurstFrame = 0;
    this.numCorners = 50;

    this.leavingSpeed = 1;
    this.appearDelay = 60000; // 1 min
    this.leaveDelay = 90000; // 1.5 minutes in milliseconds

    this.initializeShape();
  }

  initializeShape() {
    for (let i = 0; i < this.numCorners; i++) {
      const angle = map(i, 0, this.numCorners, 0, TWO_PI);
      const px = this.pos.x + cos(angle) * this.radius;
      const py = this.pos.y + sin(angle) * this.radius;
      this.corners.push(new Corner(px, py));
    }

    for (let i = 0; i < this.numCorners; i++) {
      const next = (i + 1) % this.numCorners;
      this.springs.push(new Spring(this.corners[i], this.corners[next], this.radius * sin(PI / this.numCorners)));
    }

    for (let i = 0; i < this.numCorners; i++) {
      const across = (i + this.numCorners / 2) % this.numCorners;
      this.springs.push(new Spring(this.corners[i], this.corners[across], this.radius * 2, 0.1));
    }
  }

  update() {
    if (!this.isAlive) return;

    if (!this.timerExists('Leave')) {
      this.leavePlanet();
    }

    this.updateShape();
    this.updateColor();
    this.checkSpawnOpportunity();
    this.checkBurstDefense();
    this.checkLeaving();
  }

  updateShape() {
    const totalForce = createVector(0, 0);

    for (const corner of this.corners) {
      corner.applyForce(gravity);
      const windForce = wind.copy();
      windForce.mult(0.1);
      corner.applyForce(windForce);
      corner.update();

      const surfaceY = getCachedSurfaceYAtX(corner.pos.x);
      if (corner.pos.y > surfaceY - 2) {
        corner.pos.y = surfaceY - 2;
        corner.vel.y *= -0.5;

        const nextX = corner.pos.x + this.direction;
        const nextY = getCachedSurfaceYAtX(nextX);
        const surfaceAngle = atan2(nextY - surfaceY, this.direction);

        const rollForce = createVector(cos(surfaceAngle), sin(surfaceAngle));
        rollForce.mult(this.rollingSensitivity * (1 + random(-0.1, 0.1))); // Add small random factor
        totalForce.add(rollForce);
      }
    }

    // Occasionally change direction
    if (random() < 0.001) {
      // 0.1% chance each frame to change direction
      this.direction *= -1;
    }

    this.vel.add(totalForce);
    this.vel.mult(this.friction);

    const movement = this.vel.copy();
    for (const corner of this.corners) {
      corner.pos.add(movement);
    }

    for (const spring of this.springs) {
      spring.update();
    }

    const avgPos = createVector(0, 0);
    for (const corner of this.corners) {
      avgPos.add(corner.pos);
    }
    avgPos.div(this.corners.length);
    this.pos = avgPos;
  }

  updateColor() {
    this.colorOffset += 0.01;
  }

  // What each timer does when it runs out. Spawn and BurstDefense only mark time
  timerActions() {
    return {
      [`${this.timerPrefix}Appear`]: () => this.arrive(),
      [`${this.timerPrefix}Enter`]: () => this.descend(),
      [`${this.timerPrefix}Leave`]: () => this.startLeaving(),
      [`${this.timerPrefix}Spawn`]: () => {},
      [`${this.timerPrefix}BurstDefense`]: () => {}
    };
  }

  startTimer(event, delay, repeat = false) {
    const key = this.timerPrefix + event;
    GameTimer.create(key, this.timerActions()[key], delay, repeat);
  }

  timerExists(event) {
    return GameTimer.exists(this.timerPrefix + event);
  }

  clearTimers() {
    for (const key of Object.keys(this.timerActions())) GameTimer.clearTimer(key);
  }

  checkSpawnOpportunity() {
    if (this.timerExists('Spawn')) return;
    this.spawnMinion();
    this.startTimer('Spawn', this.spawnCooldownTime);
  }

  spawnMinion() {
    const spawnX = this.pos.x + random(-300, 300);
    const size = 100;
    const spawnY = getCachedSurfaceYAtX(spawnX) - size / 2;
    const spawnPos = createVector(spawnX, spawnY);

    AlienPlant.plants.push(new AlienPlant(spawnPos, size, this.getColor()));
  }

  checkBurstDefense() {
    if (this.currentBurstFrame > 0) {
      this.currentBurstFrame--;
    } else if (!this.timerExists('BurstDefense')) {
      const distToPlayerSq = this.getDistanceToPlayerSq();
      if (distToPlayerSq < this.burstDefenseRadius * this.burstDefenseRadius) {
        this.activateBurstDefense();
      }
    }
  }

  activateBurstDefense() {
    this.startTimer('BurstDefense', this.burstDefenseMaxCooldown);

    this.currentBurstFrame = this.burstDefenseAnimationFrames;

    const playerPos = isWalking ? astronaut.pos : ship.pos;
    const awayVector = vectorTo(this.pos, playerPos).normalize().mult(this.burstDefenseForce);

    if (isWalking) {
      astronaut.vel.add(awayVector);
    } else {
      ship.vel.add(awayVector);
    }

    soundManager.play('nestBurstDefense');
  }

  checkLeaving() {
    if (this.isLeaving) {
      this.pos.y -= this.leavingSpeed;
      for (const corner of this.corners) {
        corner.pos.y -= this.leavingSpeed;
      }
      if (this.pos.y + this.size < 0) {
        this.isAlive = false;
        this.isLeaving = false;
        announcer.speak(`Our scanners have lost track of the ${this.title}.`, 1, 2, 0);
      }
    }
  }

  getDistanceToPlayerSq() {
    const playerPos = isWalking ? astronaut.pos : ship.pos;
    const dx = wrapDx(this.pos.x - playerPos.x);
    const dy = this.pos.y - playerPos.y;
    return dx * dx + dy * dy;
  }

  getColor() {
    const r = map(sin(this.colorOffset), -1, 1, 0, 255);
    const g = map(sin(this.colorOffset + PI / 3), -1, 1, 0, 100);
    const b = map(sin(this.colorOffset + (2 * PI) / 3), -1, 1, 100, 255);
    return color(r, g, b);
  }

  takeDamage(amount) {
    if (!this.isAlive) return;

    this.health -= amount;

    if (this.health <= 0) {
      this.die();
    }
  }

  die() {
    debug.log(`Queen died`);
    soundManager.play('queenDeath');
    this.clearTimers();

    for (let i = 0; i < 10; i++) {
      const pos = createVector(this.pos.x + random(-200, 200), this.pos.y + random(-200, 200));
      GameTimer.after(i * 300, () => explosions.push(new Explosion(pos, this.size * 4, this.getColor(), color(200, 0, 200))));
    }

    money += 20000;
    this.pos = createVector(-1000, -1000); //move her out of the way
    this.isAlive = false;
    this.hasDied = true;
    announcer.speak(
      'Congratulations Commander you have protected Earth for now! Unfortunately there is intelligence chatter about an Alien King',
      1,
      2,
      4000
    );
  }

  // First a warning, with a shower of shooting stars, and later the arrival
  appearOnPlanet() {
    if (this.isAlive || this.hasDied || this.timerExists('Appear')) return;
    shootingStarFrequency = 0.02;
    this.announceApproach();
    this.startTimer('Appear', this.appearDelay);
  }

  announceApproach() {
    announcer.speak('Commander, we have detected the Alien Queen. She will be entering the atmosphere soon.', 1, 2, 1000);
  }

  arrive() {
    debug.log(`${this.title} appearing. Health: ${this.health}`);
    shootingStarFrequency = 0.0001;
    announcer.speak(`The Alien ${this.title} is here.`, 1, 2, 0);
    this.enterPlanet();
  }

  enterPlanet() {
    this.isAlive = true;
    this.leavePlanet();
    this.startTimer('Enter', STEP_MS, true);
  }

  descend() {
    this.pos.y += 1;
    for (const corner of this.corners) corner.pos.y += 1;
    if (this.pos.y >= height / 2) GameTimer.clearTimer(`${this.timerPrefix}Enter`);
  }

  // Starts the clock on the visit
  leavePlanet() {
    this.startTimer('Leave', this.leaveDelay);
  }

  startLeaving() {
    if (!this.isAlive) return;
    this.isLeaving = true;
    debug.log(`${this.title} leaving. Health: ${this.health}`);
    this.announceDeparture();
  }

  announceDeparture() {
    announcer.speak('The Alien Queen is leaving the Planet.', 1, 2, 0);
  }

  draw() {
    if (!this.isAlive) return;

    if (Scene3D.active) {
      noStroke();
      this.drawHealthBar();
      return;
    }

    //these are special canvas effects
    drawingContext.save();
    drawingContext.shadowBlur = 100;
    drawingContext.shadowColor = color(0, 255, 0);

    fill(this.getColor());
    noStroke();
    beginShape();
    for (const corner of this.corners) {
      vertex(corner.pos.x, corner.pos.y);
    }
    endShape(CLOSE);

    this.drawHealthBar();

    if (this.currentBurstFrame > 0) {
      this.drawBurstDefense();
    }

    drawingContext.restore(); //
  }

  drawHealthBar() {
    push();
    translate(this.pos.x, this.pos.y);
    const healthBarWidth = 100;
    const healthBarHeight = 10;
    const healthBarX = -healthBarWidth / 2;
    let healthBarY = -this.size / 2 - healthBarHeight - 10;
    if (Scene3D.active) healthBarY = max(healthBarY - this.size * 0.14, 12 - this.pos.y); // Clear of the crown, but on screen
    fill(255, 0, 0);
    rect(healthBarX, healthBarY, healthBarWidth, healthBarHeight);
    fill(0, 255, 0);
    const healthWidth = (this.health / this.maxHealth) * healthBarWidth;
    rect(healthBarX, healthBarY, healthWidth, healthBarHeight);
    pop();
  }

  drawBurstDefense() {
    push();
    noFill();
    stroke(255, 100, 100, map(this.currentBurstFrame, this.burstDefenseAnimationFrames, 0, 255, 0));
    strokeWeight(3);
    ellipse(this.pos.x, this.pos.y, this.burstDefenseRadius * 2);
    pop();
  }

  static create() {
    const queenPos = createVector(random(worldWidth), -300);
    const queen = new AlienQueen(queenPos, 300);
    return queen;
  }
}

class Corner {
  constructor(x, y) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.acc = createVector(0, 0);
    this.mass = 3;
  }

  applyForce(force) {
    const f = p5.Vector.div(force, this.mass);
    this.acc.add(f);
  }

  update() {
    this.vel.add(this.acc);
    this.pos.add(this.vel);
    this.acc.mult(0);
    this.vel.mult(0.99);
  }
}

class Spring {
  constructor(cornerA, cornerB, restLength, strength = 0.1) {
    this.cornerA = cornerA;
    this.cornerB = cornerB;
    this.restLength = restLength;
    this.strength = strength;
  }

  update() {
    const force = p5.Vector.sub(this.cornerB.pos, this.cornerA.pos);
    const currentLength = force.mag();
    const stretch = currentLength - this.restLength;

    force.normalize();
    force.mult(this.strength * stretch);

    this.cornerA.applyForce(force);
    force.mult(-1);
    this.cornerB.applyForce(force);
  }
}
