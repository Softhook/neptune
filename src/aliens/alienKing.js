class AlienKing extends AlienQueen {
  get timerPrefix() {
    return 'king';
  }

  get title() {
    return 'King';
  }

  constructor(pos, size = 1000) {
    super(pos, size);
    this.maxHealth = 1000;
    this.health = this.maxHealth;
    this.spawnCooldownTime = 8000;
    this.burstDefenseRadius = 200;
    this.burstDefenseMaxCooldown = 240;
    this.burstDefenseForce = 10;

    this.appearDelay = 60000; // 1 minutes
    this.leaveDelay = 120000; // 2 minutes

    this.laserCooldown = 0;
    this.laserMaxCooldown = 300;
    this.laserDuration = 120;
    this.laserCurrentDuration = 0;
    this.laserTarget = null;
    this.shootingRange = 800;

    this.hasDied = false;
    this.teleportCooldown = 0;
    this.teleportMaxCooldown = 600;

    this.phase = 1;
    this.phaseColors = [
      color(150, 150, 0), // Phase 1: HunterYellow
      color(200, 0, 150), // Phase 2: Laser Redish
      color(0, 150, 150) // Phase 3: Teleport Teal
    ];
    this.currentColor = this.phaseColors[0];
    this.targetColor = this.phaseColors[0];
    this.colorTransitionSpeed = 0.05;

    this.phaseChangeInterval = 1800; // 30 seconds at 60 FPS
    this.phaseChangeTimer = this.phaseChangeInterval;
  }

  update() {
    if (!this.isAlive) return;

    if (!this.timerExists('Leave')) {
      this.leavePlanet();
    }

    this.updateShape();
    this.checkSpawnOpportunity();
    this.checkBurstDefense();
    this.checkLeaving();
    this.updateColor();
    this.updatePhase();
    this.updateLaser();
    this.updateTeleport();
  }

  updateColor() {
    this.currentColor = lerpColor(this.currentColor, this.targetColor, this.colorTransitionSpeed);
  }

  updatePhase() {
    this.phaseChangeTimer--;
    if (this.phaseChangeTimer <= 0) {
      this.phase = (this.phase % 3) + 1;
      this.targetColor = this.phaseColors[this.phase - 1];
      this.phaseChangeTimer = this.phaseChangeInterval;
      debug.log(`AlienKing phase changed to ${this.phase}`);
    }
  }

  updateLaser() {
    if (this.laserCooldown > 0) {
      this.laserCooldown--;
    } else if (this.laserCurrentDuration > 0) {
      this.laserCurrentDuration--;
      this.fireLaser();
    } else if (this.phase === 2 && random() < 0.02) {
      this.initiateLaserAttack();
    }
  }

  initiateLaserAttack() {
    this.laserTarget = this.findLaserTarget();
    if (this.laserTarget) {
      this.laserCurrentDuration = this.laserDuration;
      soundManager.play('laserKing');
    }
  }

  fireLaser() {
    if (this.laserTarget) {
      if (this.laserTarget === ship) {
        energy -= 1; // Damage the ship's energy
      } else if (this.laserTarget.takeDamage) {
        this.laserTarget.takeDamage(1000);
      }
      // Add visual effect for the laser hit
      explosions.push(new Explosion(this.laserTarget.pos, 30, color(255, 0, 0), color(255, 100, 100)));
    }
  }

  findLaserTarget() {
    const targets = [ship, ...MoonBase.moonBases, ...Wingman.wingmen, ...turrets, ...DrillRig.rigs];
    if (isWalking && !astronaut.isInShip) targets.push(astronaut);

    // Add active player drone
    if (activeDrone && activeDrone.active) {
      targets.push(activeDrone);
    }

    // Add base defense drones
    for (const base of MoonBase.moonBases) {
      if (base.drone && base.drone.active) {
        targets.push(base.drone);
      }
    }

    return targets.reduce((closest, current) => {
      if (!current || !current.pos) return closest;
      const dSq = distanceSq(current.pos, this.pos);
      const shootingRangeSq = this.shootingRange * this.shootingRange;

      if (dSq < shootingRangeSq) {
        if (!closest) return current;
        if (dSq < distanceSq(closest.pos, this.pos)) return current;
      }
      return closest;
    }, null);
  }

  updateTeleport() {
    if (this.teleportCooldown > 0) {
      this.teleportCooldown--;
    } else if (this.phase === 3 && random() < 0.005) {
      this.teleport();
    }
  }

  teleport() {
    this.createTeleportEffect();

    let newPos, dx, dy;
    const minDistSq = 500 * 500;
    do {
      newPos = createVector(random(worldWidth), random(height / 2));
      dx = wrapDx(newPos.x - this.pos.x);
      dy = newPos.y - this.pos.y;
    } while (dx * dx + dy * dy < minDistSq || !this.isValidPosition(newPos));

    const displacement = vectorTo(this.pos, newPos);
    this.pos.add(displacement);

    for (const corner of this.corners) {
      corner.pos.add(displacement);
    }

    this.teleportCooldown = this.teleportMaxCooldown;
    soundManager.play('teleportKing');
    this.createTeleportEffect();
  }

  createTeleportEffect() {
    for (let i = 0; i < 40; i++) {
      const particlePos = p5.Vector.add(this.pos, p5.Vector.random2D().mult(this.size / 2));
      const particleVel = p5.Vector.random2D().mult(random(1, 5));
      Particle.create(particlePos, particleVel, random(5, 15), 60, this.currentColor);
    }
  }

  isValidPosition(pos) {
    return pos.y > 0 && pos.y < height;
  }

  spawnMinion() {
    const spawnX = this.pos.x + random(-300, 300);
    const size = 80;
    const spawnY = getCachedSurfaceYAtX(spawnX) - size / 2;
    const spawnPos = createVector(spawnX, spawnY);

    if (this.phase === 1) {
      Hunter.hunters.push(new Hunter(spawnPos, createVector(0, 0), size));
    }

    if (this.phase === 2) {
      Zapper.zappers.push(new Zapper(spawnPos, createVector(0, 0), size));
    }

    if (this.phase === 3) {
      Destroyer.destroyers.push(new Destroyer(spawnPos, createVector(0, 0), size));
    }
  }

  activateBurstDefense() {
    super.activateBurstDefense();

    if (this.phase >= 2) {
      this.createShockwaveEffect();
    }

    soundManager.play('nestBurstDefense');
  }

  createShockwaveEffect() {
    for (let i = 0; i < 36; i++) {
      const angle = (i * TWO_PI) / 36;
      const shockwavePos = p5.Vector.add(this.pos, p5.Vector.fromAngle(angle).mult(this.burstDefenseRadius));
      explosions.push(new Explosion(shockwavePos, 100, color(255, 0, 255), color(150, 0, 150)));
    }
  }

  // He takes every alien on the planet with him
  die() {
    if (this.hasDied) return;
    debug.log(`King died`);
    this.hasDied = true;
    soundManager.play('queenDeath');

    for (let i = 0; i < 15; i++) {
      const pos = createVector(this.pos.x + random(-300, 300), this.pos.y + random(-300, 300));
      GameTimer.after(i * 200, () => explosions.push(new Explosion(pos, this.size * 4, this.currentColor, color(150, 0, 150))));
    }

    const blowUp = (thing, size, outerColor, innerColor) => {
      GameTimer.after(random(0, 2000), () => explosions.push(new Explosion(thing.pos, size, outerColor, innerColor)));
    };
    for (const alien of Alien.aliens) blowUp(alien, alien.size * 2, color(0, 255, 0), color(0, 100, 0));
    for (const hunter of Hunter.hunters) blowUp(hunter, hunter.size * 2, color(200, 255, 0), color(100, 255, 0));
    for (const zapper of Zapper.zappers) blowUp(zapper, zapper.size * 2, color(255, 205, 255), color(235, 255, 100));
    for (const destroyer of Destroyer.destroyers) blowUp(destroyer, destroyer.size * 2, color(153, 255, 204), color(0, 255, 0));
    for (const nest of [...Nest.nests, ...AlienFortress.fortresses])
      blowUp(nest, nest.size * 2, nest.color, color(100, 100, 100));
    for (const { segments } of AlienWorm.worms) blowUp(segments[0], segments[0].size * 3, color(0, 255, 0), color(0, 100, 0));
    for (const plant of AlienPlant.plants) blowUp(plant, plant.currentSize * 2, plant.color, color(50, 50, 50));

    this.startTimer('Fall', 2800);
  }

  timerActions() {
    return { ...super.timerActions(), kingFall: () => this.fall(), kingVictory: () => this.declareVictory() };
  }

  // Once the explosions are over
  fall() {
    Alien.aliens = [];
    Hunter.hunters = [];
    Zapper.zappers = [];
    Destroyer.destroyers = [];
    Nest.nests = [];
    AlienFortress.fortresses = [];
    AlienWorm.worms = [];
    AlienPlant.plants = [];
    this.pos = createVector(-1000, -1000);
    this.isAlive = false;
    ambientMusic.newLevel();
    this.startTimer('Victory', 15000);
  }

  declareVictory() {
    GameTimer.clearAllTimers();
    gameState = 'victory';
  }

  announceApproach() {
    announcer.speak('Commander, the Alien King is approaching Neptune!', 1, 2, 1000);
  }

  arrive() {
    soundManager.play('enterKing');
    super.arrive();
  }

  announceDeparture() {
    announcer.speak('The Alien King is leaving Neptune.', 1, 2, 0);
  }

  draw() {
    if (!this.isAlive) return;

    if (Scene3D.active) {
      noStroke();
      this.drawHealthBar();
      return;
    }

    push();
    drawingContext.save();
    drawingContext.shadowBlur = 100;
    drawingContext.shadowColor = this.currentColor;

    fill(this.currentColor);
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

    if (this.laserCurrentDuration > 0 && this.laserTarget && this.laserTarget.pos) {
      this.drawLaser();
    }

    drawingContext.restore();
    pop();
  }

  drawHealthBar() {
    push();
    translate(this.pos.x, this.pos.y);
    const healthBarWidth = 200;
    const healthBarHeight = 15;
    const healthBarX = -healthBarWidth / 2;
    let healthBarY = -this.size / 2 - healthBarHeight - 20;
    if (Scene3D.active) healthBarY = max(healthBarY - this.size * 0.14, 12 - this.pos.y); // Clear of the crown, but on screen
    fill(255, 0, 0);
    rect(healthBarX, healthBarY, healthBarWidth, healthBarHeight);
    fill(0, 255, 0);
    const healthWidth = (this.health / this.maxHealth) * healthBarWidth;
    rect(healthBarX, healthBarY, healthWidth, healthBarHeight);
    pop();
  }

  drawLaser() {
    stroke(255, 0, 0, 200);
    strokeWeight(3);
    line(this.pos.x, this.pos.y, this.laserTarget.pos.x, this.laserTarget.pos.y);
  }

  static create() {
    const kingPos = createVector(random(worldWidth), -300);
    const king = new AlienKing(kingPos, 500);
    return king;
  }
}
