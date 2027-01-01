class RescueMission extends Mission {
  static crashedShip = null;
  static strandedAstronaut = null;
  static missionLevel = 0;
  static missionTimerKey = 'rescueMission';
  static missionDuration = 9000; // Until a hunter comes. There is no limit
  static savedValues = ['missionLevel'];
  static savedThings = { strandedAstronaut: 'strandedAstronaut', crashedShip: 'ruinedShip' };

  static startMission() {
    if (this.isActive) return;
    this.missionLevel = level;
    this.isActive = true; // Set active state

    soundManager.play('gameOver');
    this.createCrashedShip();
    this.createStrandedAstronaut();
    announcer.speak('Urgent: A fellow commander has been shot down. Locate the crash site and rescue the astronaut.', 1, 2, 2000);
    this.startTimer();
  }

  static draw() {
    if (this.isActive && this.strandedAstronaut) {
      this.strandedAstronaut.draw();
    }
    if (this.crashedShip) {
      this.crashedShip.draw();
    }
  }

  static timeUp() {
    Hunter.spawnHunter();
  }

  static createCrashedShip() {
    let playerPos;
    if (isWalking && !astronaut.isInShip) {
      playerPos = astronaut.pos.x;
    } else {
      playerPos = ship.pos.x;
    }

    // On the far side of the world, give or take
    const crashPos = createVector(playerPos + worldWidth / 2 + random(-50, 50), 0);
    crashPos.y = getCachedSurfaceYAtX(crashPos.x) - 20;
    this.crashedShip = new RuinedShip(crashPos, 20);
    RuinedShip.add(this.crashedShip);
  }

  static createStrandedAstronaut() {
    if (!this.crashedShip) return;
    const astronautPos = this.crashedShip.pos.copy();
    astronautPos.x += random(-100, 100);
    astronautPos.y = getCachedSurfaceYAtX(astronautPos.x) - 15;
    this.strandedAstronaut = new StrandedAstronaut(astronautPos, 20);
  }

  static update() {
    if (!this.isActive) return;

    if (this.strandedAstronaut) {
      this.strandedAstronaut.update();
      if (this.checkRescue()) {
        this.completeMission();
      } else if (this.strandedAstronaut.health <= 0) {
        this.failMission();
      }
    }
  }

  static checkRescue() {
    if (!this.strandedAstronaut) return false;

    // Check if ship is close enough (squared distance)
    if (ship.isLanded) {
      if (isWithin(ship.pos, this.strandedAstronaut.pos, ship.size + this.strandedAstronaut.size)) {
        return true;
      }
    }

    // Check if astronaut is close enough (squared distance)
    if (isWalking && !astronaut.isInShip) {
      if (isWithin(astronaut.pos, this.strandedAstronaut.pos, astronaut.size + this.strandedAstronaut.size)) {
        return true;
      }
    }

    return false;
  }

  static failMission() {
    this.resetMission();
  }

  static completeMission() {
    money += 10000;
    announcer.speak('Well done Commander. Reward deposited', 1, 2, 1000);
    this.resetMission();
  }

  static resetMission() {
    this.strandedAstronaut = null;
    this.crashedShip = null;
    this.missionLevel = 0;
    this.isActive = false; // Reset active state
    GameTimer.clearTimer(this.missionTimerKey);
  }
}

class StrandedAstronaut extends Astronaut {
  static defaultHealth = 50;

  constructor(pos, size) {
    super(pos, size);
    this.isRescued = false;
    this.moveSpeed = 1;
    this.isInShip = false;
    this.sprite = this.createSprite();
    this.health = StrandedAstronaut.defaultHealth;
  }

  createSprite() {
    const sprite = createSprite(20, 30);
    sprite.fill(255, 0, 0);
    sprite.noStroke();
    sprite.rect(2, 16, 4, 8); // Left arm
    sprite.rect(11, 28, 3, 6); // Right leg
    sprite.fill(255);
    sprite.ellipse(10, 8, 16, 16); // Head
    sprite.rect(6, 16, 8, 12); // Body
    sprite.rect(14, 16, 4, 8); // Right arm
    sprite.rect(6, 28, 3, 6); // Left leg

    return sprite;
  }

  update() {
    if (this.isRescued || this.health <= 0) return;

    const rescuer = this.findClosestRescuer();
    if (rescuer) {
      const direction = vectorTo(this.pos, rescuer.pos).normalize();
      this.pos.add(direction.mult(this.moveSpeed));
      if (isWithin(this.pos, rescuer.pos, this.size + rescuer.size)) {
        this.isRescued = true;
      }
    }

    this.facing = this.vel.x > 0 ? 1 : this.vel.x < 0 ? -1 : this.facing;
    this.pos.y = getCachedSurfaceYAtX(this.pos.x) - this.size / 2;
  }

  findClosestRescuer() {
    const maxDistSq = 200 * 200;
    let shipDistSq = Infinity;
    let astronautDistSq = Infinity;

    if (ship.isLanded) {
      const dx1 = wrapDx(this.pos.x - ship.pos.x);
      const dy1 = this.pos.y - ship.pos.y;
      shipDistSq = dx1 * dx1 + dy1 * dy1;
    }

    if (isWalking && !astronaut.isInShip) {
      const dx2 = wrapDx(this.pos.x - astronaut.pos.x);
      const dy2 = this.pos.y - astronaut.pos.y;
      astronautDistSq = dx2 * dx2 + dy2 * dy2;
    }

    if (shipDistSq < astronautDistSq && shipDistSq < maxDistSq) {
      return ship;
    } else if (astronautDistSq < maxDistSq) {
      return astronaut;
    }

    return null;
  }

  draw() {
    if (Scene3D.active) return;
    push();
    translate(this.pos.x, this.pos.y);
    image(this.sprite, -this.size / 2, -this.size / 2);
    pop();
  }

  takeDamage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      this.die();
    }
  }

  die() {
    explosions.push(new Explosion(this.pos, 30, color(255, 0, 0), color(100, 0, 0)));

    // Remove reference to this astronaut in RescueMission
    RescueMission.strandedAstronaut = null;
    money = Math.floor(money / 2);
    announcer.speak('The crashed Commander died on your watch. Half your funds have been confiscated', 1, 2, 1000);

    // End the mission through MissionControl
    MissionControl.endCurrentMission();
  }
}
