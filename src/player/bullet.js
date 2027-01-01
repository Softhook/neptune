class Bullet extends Entity {
  static pool = [];
  static activeObjects = [];
  static maxPoolSize = 100;
  static damageMultiplier = 1;

  constructor(pos, vel, size, isPlayerBullet) {
    super(pos, vel, size);
    this.isPlayerBullet = isPlayerBullet;
    this.travelled = 0;
    this.active = false;
  }

  static addBullet(pos, vel, size, isPlayerBullet) {
    let bullet;
    if (Bullet.pool.length > 0) {
      bullet = Bullet.pool.pop();
      bullet.reset(pos, vel, size, isPlayerBullet);
    } else {
      bullet = new Bullet(pos.copy(), vel.copy(), size, isPlayerBullet);
    }
    bullet.active = true;
    Bullet.activeObjects.push(bullet);
    return bullet;
  }

  static recycle(bullet) {
    const index = Bullet.activeObjects.indexOf(bullet);
    if (index > -1) {
      Bullet.activeObjects.splice(index, 1);
      bullet.active = false;
      if (Bullet.pool.length < Bullet.maxPoolSize) {
        Bullet.pool.push(bullet);
      }
    }
  }

  reset(pos, vel, size, isPlayerBullet) {
    this.pos.set(pos.x, pos.y);
    this.vel.set(vel.x, vel.y);
    this.size = size;
    this.isPlayerBullet = isPlayerBullet;
    this.travelled = 0;
    this.active = true;
    this.isWet = undefined;
  }

  update() {
    if (!this.active) return;

    this.pos.add(this.vel);
    if (wade(this, 0.1, 0.45) && this.vel.magSq() < 4) this.active = false; // Water soon stops them

    // Bullets stop halfway round the world, or they could circle it for ever
    this.travelled += Math.abs(this.vel.x);
    if (this.travelled > worldWidth / 2 || this.pos.y < 0 || this.pos.y > height) {
      this.active = false;
      return;
    }

    // Check if bullet is below the surface
    const surfaceY = getCachedSurfaceYAtX(this.pos.x);
    if (this.pos.y > surfaceY) {
      this.active = false;
      return;
    }

    // Check collision with moon surface
    if (this.checkCollisionWithSurface()) {
      this.active = false;
    }
  }

  checkCollisionWithSurface() {
    return touchesSurface(this.pos, this.size / 2);
  }

  checkCollisions() {
    return this.isPlayerBullet ? this.checkPlayerBulletCollisions() : this.checkEnemyBulletCollisions();
  }

  checkPlayerBulletCollisions() {
    const power = Bullet.damageMultiplier;
    const wound = target => (target.health -= power);
    const woundBoss = boss => boss.takeDamage(power);
    return (
      this.hitFirst(Alien.aliens, wound) ||
      this.hitFirst(Hunter.hunters, wound) ||
      this.hitFirst(Zapper.zappers, wound) ||
      this.hitFirst(Destroyer.destroyers, wound) ||
      this.checkCollisionWithWorms() ||
      AlienPlant.checkCollisionWithBullet(this) ||
      this.hitFirst([alienQueen], woundBoss) ||
      this.hitFirst([alienKing], woundBoss) ||
      this.hitFirst(Nest.nests, wound, 10) || // They are drawn this much lower
      this.hitFirst(AlienFortress.fortresses, wound, 10)
    );
  }

  checkEnemyBulletCollisions() {
    const destroy = drone => drone.destroy();
    return (
      this.checkCollisionWithShields() ||
      this.checkCollisionWithShip() ||
      this.hitFirst(Wingman.wingmen, wingman => wingman.takeDamage(10)) ||
      this.checkCollisionWithMoonBases() ||
      this.hitFirst(turrets, turret => (turret.health -= 1)) ||
      this.checkCollisionWithAstronaut() ||
      MoonBase.moonBases.some(base => this.hitFirst(base.balloons, balloon => balloon.takeDamage(1))) ||
      this.hitFirst([activeDrone], destroy) ||
      MoonBase.moonBases.some(base => this.hitFirst([base.drone], destroy))
    );
  }

  // Calls hit with the first of the targets that the bullet touches, and returns whether there was one
  hitFirst(targets, hit, lower = 0) {
    for (const target of targets) {
      if (!target || target.active === false || target.isActive === false) continue;
      const dx = wrapDx(this.pos.x - target.pos.x),
        dy = this.pos.y - target.pos.y - lower,
        reach = (this.size + target.size) / 2;
      if (dx * dx + dy * dy < reach * reach) {
        hit(target);
        return true;
      }
    }
    return false;
  }

  checkCollisionWithWorms() {
    return AlienWorm.worms.some(worm =>
      worm.segments.some(segment => overlaps(this, segment) && worm.takeDamage(2 * Bullet.damageMultiplier))
    );
  }

  checkCollisionWithShip() {
    if (isWalking || astronaut.ridingWalker || !overlaps(this, ship)) return false;
    soundManager.play('shipHit');
    energy -= 500;
    if (gameMode === 'twoPlayer') alienEnergy += 100;
    return true;
  }

  checkCollisionWithAstronaut() {
    if (!isWalking || astronaut.isInShip || astronaut.ridingWalker || !overlaps(this, astronaut)) return false;
    energy -= 100;
    soundManager.play('shipHit');
    return true;
  }

  checkCollisionWithMoonBases() {
    for (const base of MoonBase.moonBases) {
      if (
        Math.abs(wrapDx(this.pos.x - base.pos.x)) < base.width / 2 &&
        this.pos.y > base.pos.y &&
        this.pos.y < base.pos.y + base.height
      ) {
        base.health -= 10;
        return true;
      }
    }
    return false;
  }

  checkCollisionWithShields() {
    const shield = Shield.shields.find(({ pos, radius }) => isWithin(this.pos, pos, radius));
    if (shield) shield.takeDamage(10);
    return Boolean(shield);
  }

  static updatePlayerBulletColour() {
    const bulletDamageLevel = upgrades.availableUpgrades.bulletDamage.level;

    const colours = [
      [255, 255, 0], // Level 0: Yellow
      [255, 165, 0], // Level 1: Orange
      [255, 69, 0], // Level 2: Red-Orange
      [255, 0, 0] // Level 3+: Red
    ];

    Bullet.playerBulletColour = colours[Math.min(bulletDamageLevel, 3)];
  }

  static updateBullets() {
    for (let i = Bullet.activeObjects.length - 1; i >= 0; i--) {
      const bullet = Bullet.activeObjects[i];
      bullet.update();

      if (!bullet.active || bullet.checkCollisions()) {
        Bullet.recycle(bullet);
      }
    }
  }

  static drawBullets() {
    if (Scene3D.active) return;
    // Batch bullets by type to minimize fill() calls
    const playerBullets = [];
    const enemyBullets = [];

    for (const bullet of Bullet.activeObjects) {
      if (isInView(bullet.pos, bullet.size)) {
        if (bullet.isPlayerBullet) {
          playerBullets.push(bullet);
        } else {
          enemyBullets.push(bullet);
        }
      }
    }

    // Draw all player bullets with one fill call
    if (playerBullets.length > 0) {
      fill(...Bullet.playerBulletColour);
      for (const bullet of playerBullets) {
        ellipse(bullet.pos.x, bullet.pos.y, bullet.size, bullet.size);
      }
    }

    // Draw all enemy bullets with one fill call
    if (enemyBullets.length > 0) {
      fill(0, 255, 0); // Enemy bullets are green
      for (const bullet of enemyBullets) {
        ellipse(bullet.pos.x, bullet.pos.y, bullet.size, bullet.size);
      }
    }
  }
}
