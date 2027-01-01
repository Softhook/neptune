class Meteor extends Entity {
  constructor(pos, vel, size) {
    super(pos, vel, size);
    this.explosionRadius = 40;
    this.damage = 100;
  }

  update() {
    super.update();
    this.vel.y += 0.05; // Gravity effect
    this.vel.add(wind.copy().mult(0.5)); // Reduced wind effect
    return this.checkCollision();
  }

  draw() {
    push();
    fill(200, 100, 0);
    noStroke();
    ellipse(this.pos.x, this.pos.y, this.size);
    // Draw a fiery tail
    for (let i = 0; i < 5; i++) {
      const tailPos = p5.Vector.sub(this.pos, p5.Vector.mult(this.vel, i * 2));
      fill(255, 100 + i * 30, 0, 200 - i * 40);
      ellipse(tailPos.x, tailPos.y, this.size - i * 2);
    }
    pop();
  }

  checkCollision() {
    // Check collision wile inflight

    if (!ship.isLanded) {
      if (overlaps(this, ship)) {
        energy -= 2000; // High damage to flying ship
        soundManager.play('shipHit');
        return true;
      }
    }

    // Check collision with shields
    for (const shield of Shield.shields) {
      if (isWithin(this.pos, shield.pos, shield.radius)) {
        shield.takeDamage(this.damage);
        return true; // Meteor disappears without exploding
      }
    }

    // Check collision with aliens
    const alienTypes = [Alien.aliens, Hunter.hunters, Zapper.zappers, Destroyer.destroyers];
    for (const alienGroup of alienTypes) {
      for (let i = alienGroup.length - 1; i >= 0; i--) {
        const alien = alienGroup[i];
        if (overlaps(this, alien)) {
          alien.health -= 30;

          // Don't return true here, allow the meteor to continue its flight
        }
      }
    }

    // Check collision with plants (in-flight). Damage but don't explode on contact.
    for (let i = AlienPlant.plants.length - 1; i >= 0; i--) {
      const plant = AlienPlant.plants[i];
      if (plant.touches(this)) {
        if (plant.takeDamage(30)) {
          AlienPlant.destroyPlant(i);
        }
        // Continue flight without returning true
      }
    }

    // Check collision with moon surface
    return touchesSurface(this.pos, this.size / 2);
  }

  explode() {
    explosions.push(new Explosion(this.pos, this.explosionRadius * 2, color(255, 100, 0), color(200, 50, 0)));
    soundManager.play('meteorImpact');
    this.reshapeMoonSurface();
    this.damageEntities();
  }

  reshapeMoonSurface() {
    digCrater(this.pos.x, this.explosionRadius * 2, this.explosionRadius / 2, 1);
    RuinedShip.updatePositions();
  }

  damageEntities() {
    //ground impact

    if (ship.isLanded && worldDist(this.pos, ship.pos) < this.explosionRadius) {
      energy -= 1000;
      soundManager.play('shipHit');
    }

    // Damage astronaut
    if (isWalking && worldDist(this.pos, astronaut.pos) < this.explosionRadius) {
      energy -= 1000;
    }

    // Damage moon bases
    for (const base of MoonBase.moonBases) {
      // base.pos.x is now at center, so check if within half width on each side
      if (
        Math.abs(wrapDx(this.pos.x - base.pos.x)) < base.width / 2 &&
        Math.abs(this.pos.y - base.pos.y) < this.explosionRadius
      ) {
        base.health -= this.damage;
      }
    }

    // Damage plants (use adjusted radius with plant's current size and squared distance)
    for (let i = AlienPlant.plants.length - 1; i >= 0; i--) {
      const plant = AlienPlant.plants[i];
      if (isWithin(this.pos, plant.pos, this.explosionRadius + (plant.currentSize || plant.size) / 2)) {
        if (plant.takeDamage(this.damage)) {
          AlienPlant.destroyPlant(i);
        }
      }
    }

    for (const target of [...Nest.nests, ...AlienFortress.fortresses]) {
      if (isWithin(this.pos, target.pos, this.explosionRadius + target.size / 2)) target.health -= this.damage;
    }

    // Damage turrets
    for (let i = turrets.length - 1; i >= 0; i--) {
      const turret = turrets[i];
      if (worldDist(this.pos, turret.pos) < this.explosionRadius) {
        turret.health -= this.damage;
        if (turret.health <= 0) {
          explosions.push(new Explosion(turret.pos, 30, color(0, 255, 255), color(0, 100, 100)));
          turrets.splice(i, 1);
        }
      }
    }

    // Damage aliens
    this.damageAlienEntities(Alien.aliens);
    this.damageAlienEntities(Hunter.hunters);
    this.damageAlienEntities(Zapper.zappers);
    this.damageAlienEntities(Destroyer.destroyers);

    // Damage alien worms
    for (const worm of AlienWorm.worms) {
      if (isWithin(this.pos, worm.segments[0].pos, this.explosionRadius)) worm.takeDamage(this.damage);
    }

    settleOnSurface();
  }

  damageAlienEntities(entities) {
    for (let i = entities.length - 1; i >= 0; i--) {
      const entity = entities[i];
      const d = worldDist(this.pos, entity.pos);
      const adjustedRadius = this.explosionRadius + entity.size / 2; // Include entity size
      if (d < adjustedRadius) {
        entity.health -= this.damage;
        if (entity.health <= 0) {
          explosions.push(new Explosion(entity.pos, entity.size, color(0, 255, 0), color(0, 100, 0)));
          soundManager.play('alienDestruction');
        }
      }
    }
  }

  static meteors = [];
  static meteorShowerActive = false;
  static meteorShowerDuration = 0;
  static meteorShowerCooldown = 0;
  static meteorShowerWarningTime = 600; // 10 seconds at 60 fps

  static updateMeteors() {
    // Update existing meteors
    for (let i = Meteor.meteors.length - 1; i >= 0; i--) {
      const meteor = Meteor.meteors[i];
      if (meteor.update()) {
        if (meteor.checkCollision()) {
          meteor.explode();
        }
        Meteor.meteors.splice(i, 1);
      } else if (meteor.pos.y > height) {
        Meteor.meteors.splice(i, 1);
      }
    }

    // Handle meteor shower
    if (Meteor.meteorShowerActive) {
      if (gameFrame % 8 === 0) {
        // Spawn a new meteor every 8 frames during shower
        Meteor.spawnMeteor();
      }
      Meteor.meteorShowerDuration--;
      if (Meteor.meteorShowerDuration <= 0) {
        Meteor.meteorShowerActive = false;
        Meteor.meteorShowerCooldown = floor(random(7200, 21600)); // 3-6 minutes at 60 fps
      }
    } else {
      Meteor.meteorShowerCooldown--;
      if (Meteor.meteorShowerCooldown === Meteor.meteorShowerWarningTime) {
        announcer.speak('Commander a Meteor shower is incoming in 10 seconds', 0, 2);
      }
      if (Meteor.meteorShowerCooldown <= 0) {
        Meteor.startMeteorShower();
      }
    }
  }

  static drawMeteors() {
    if (Scene3D.active) return;
    for (const meteor of Meteor.meteors) {
      if (isInView(meteor.pos, meteor.size)) {
        meteor.draw();
      }
    }
  }

  static spawnMeteor() {
    const pos = createVector(random(worldWidth), -50);
    const vel = p5.Vector.random2D().mult(random(2, 5));
    vel.y = abs(vel.y); // Ensure downward motion
    const size = random(10, 30);
    Meteor.meteors.push(new Meteor(pos, vel, size));
  }

  static startMeteorShower() {
    Meteor.meteorShowerActive = true;
    Meteor.meteorShowerDuration = floor(random(600, 1800));
  }
}
