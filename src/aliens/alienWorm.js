class AlienWorm {
  static worms = [];
  static MAX_WORMS = 10;
  static spawnCooldown = 0;
  static SPAWN_COOLDOWN_TIME = 600; // 10 seconds at 60 fps
  static CLIFF = 12; // A step up that is higher than this has to be climbed first
  static CLIMB = 2;  // How fast it does, and
  static FALL = 6;   // how fast it comes down

  constructor(pos, colory, initialDirection) {
    this.segments = [];
    for (let i = 0; i < 6; i++) {
      this.segments.push({
        pos: createVector(pos.x - i * 20, pos.y),
        size: i === 0 ? 30 : 25, // Head segment is larger
        angle: 0
      });
    }
    this.speed = 0.5;
    this.health = 10;
    this.damageTimer = 0;
    this.direction = initialDirection; // 1 for right, -1 for left
    this.color = colory || color(random(100, 200), random(100, 200), random(100, 200));

    this.isFrozen = false;
    this.freezeTimer = 0;
    this.slowMovementFactor = 1;
  }

  update() {
    if (this.isFrozen) {
      this.freezeTimer--;
      if (this.freezeTimer <= 0) {
        this.isFrozen = false;
        this.slowMovementFactor = 1;
        this.freezeTimer = 0;
      }
    }

    const speedFactor = this.isFrozen ? this.slowMovementFactor : 1;

    this.crawl(this.speed * speedFactor);

    // Update the rest of the body
    for (let i = 1; i < this.segments.length; i++) {
      const dx = this.segments[i - 1].pos.x - this.segments[i].pos.x;
      const dy = this.segments[i - 1].pos.y - this.segments[i].pos.y;
      const distance = sqrt(dx * dx + dy * dy);
      if (distance > this.segments[i].size) {
        const angle = atan2(dy, dx);
        this.segments[i].pos.x += cos(angle) * (distance - this.segments[i].size) * speedFactor;
        this.segments[i].pos.y += sin(angle) * (distance - this.segments[i].size) * speedFactor;
      }
    }

    // Update segment angles
    for (let i = 0; i < this.segments.length; i++) {
      if (i === 0) {
        this.segments[i].angle = atan2(this.speed * this.direction * speedFactor, 0);
      } else {
        const dx = this.segments[i].pos.x - this.segments[i - 1].pos.x;
        const dy = this.segments[i].pos.y - this.segments[i - 1].pos.y;
        this.segments[i].angle = atan2(dy, dx);
      }
    }

    // Check for collisions
    this.checkCollisions();

    if (this.damageTimer > 0) {
      this.damageTimer--;
    }
  }

  // Along the ground, and into any cave on the way that is big enough. It turns round at the end of it
  crawl(pace) {
    const { pos, size } = this.segments[0], ahead = { x: pos.x + pace * this.direction, y: pos.y };
    const { roof, floor } = airAt(ahead), isTight = floor - roof < size;
    const isWayIn = roof !== SKY && !isTight;
    if (isUnderground(pos) && !isWayIn && (isTight || isRock(ahead))) {
      this.direction *= -1;
      return;
    }
    const y = (isTight ? getCachedSurfaceYAtX(ahead.x) : floor) - size / 2, climb = pos.y - y;
    if (climb > AlienWorm.CLIFF) pos.y -= AlienWorm.CLIMB; // Straight up first
    else pos.set(ahead.x, Math.min(y, pos.y + AlienWorm.FALL));
  }

  // Whether part of it is where something stands. Out in the open it gets at whatever is over it, such as a ship on a base
  reaches({ pos, size }) {
    return this.segments.some(segment => Math.abs(wrapDx(segment.pos.x - pos.x)) < segment.size / 2
      && (isUnderground(pos) || isUnderground(segment.pos) ? Math.abs(segment.pos.y - pos.y) < (segment.size + size) / 2 : true));
  }

  freeze(duration) {
    this.isFrozen = true;
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this.slowMovementFactor = 0.4;
  }

  checkCollisions() {
    // Check collision with bases
    for (const base of MoonBase.moonBases) {
      for (const segment of this.segments) {
        // base.pos.x is now at center, so check if within half width on each side
        if (
          Math.abs(wrapDx(segment.pos.x - base.pos.x)) < base.width / 2 &&
          Math.abs(segment.pos.y - base.pos.y) < segment.size / 2
        ) {
          base.health -= 1;
          break; // Only damage the base once per frame
        }
      }
    }

    // Check collision with ship
    if (ship.isLanded) {
      if (!isWalking && !astronaut.ridingWalker && this.reaches(ship)) energy -= 800;
    }

    // Check collision with astronaut
    if (isWalking && !astronaut.ridingWalker) {
      for (const segment of this.segments) {
        const dx = Math.abs(wrapDx(segment.pos.x - astronaut.pos.x));
        const dy = Math.abs(segment.pos.y - astronaut.pos.y);
        const combinedRadius = (segment.size + astronaut.size) / 2;

        if (dx < combinedRadius && dy < combinedRadius) {
          energy -= 800;
          break; // Only damage the astronaut once per frame
        }
      }
    }

    // Check collision with stranded astronaut
    if (RescueMission.isActive && RescueMission.strandedAstronaut && this.reaches(RescueMission.strandedAstronaut)) {
      RescueMission.strandedAstronaut.takeDamage(50);
    }

    // Check collision with pod
    if (!pod.isPickedUp() && this.reaches(pod)) this.collectPod();

    // Check collision with turrets
    for (const turret of turrets) {
      for (const segment of this.segments) {
        if (worldDist(segment.pos, turret.pos) < segment.size / 2 + turret.size / 2) {
          if (this.damageTimer <= 0) {
            turret.health -= 1;
            this.damageTimer = 30; // Set cooldown
          }
          break; // Only damage the turret once per frame
        }
      }
    }
  }

  collectPod() {
    this.grow();
    explosions.push(new Explosion(pod.pos, 30, color(255, 0, 0), color(100, 0, 0)));
    soundManager.play('wormDead');
    placePodOnSurface(); // Respawn the pod
  }

  grow() {
    this.health += this.health;
    for (const segment of this.segments) segment.size += 10;

    // Add a new segment at the end
    const { pos } = this.segments[this.segments.length - 1];
    this.segments.push({ pos: pos.copy(), size: 25, angle: 0 });

    // Increase health and speed
    this.health += 5;
    this.speed += 0.1;
  }

  takeDamage(amount) {
    this.health -= amount;
    return this.health <= 0;
  }

  static spawnWorm(nest) {
    if (AlienWorm.worms.length < AlienWorm.MAX_WORMS && AlienWorm.spawnCooldown <= 0) {
      const wormPos = nest.pos.copy();
      wormPos.y = getCachedSurfaceYAtX(wormPos.x) - 10;

      const playerPos = thePlayer().pos.x;
      // Determine initial direction towards the player
      const initialDirection = wrapDx(playerPos - wormPos.x) > 0 ? 1 : -1;

      debug.log(
        `Spawning worm at (${wormPos.x.toFixed(0)}, ${wormPos.y.toFixed(0)}). Player at ${playerPos.toFixed(0)}. Initial direction: ${initialDirection}`
      );

      soundManager.play('wormDead');
      announcer.speak(`Worm detected.`, 0, 0, 1000);
      AlienWorm.worms.push(new AlienWorm(wormPos, nest.color, initialDirection));
      AlienWorm.spawnCooldown = AlienWorm.SPAWN_COOLDOWN_TIME;
      return true;
    }
    return false;
  }

  static updateWorms() {
    if (AlienWorm.spawnCooldown > 0) {
      AlienWorm.spawnCooldown--;
    }

    for (let i = AlienWorm.worms.length - 1; i >= 0; i--) {
      AlienWorm.worms[i].update();
      if (AlienWorm.worms[i].health <= 0) {
        explosions.push(new Explosion(AlienWorm.worms[i].segments[0].pos, 40, color(0, 255, 0), color(0, 100, 0)));

        // Calculate reward based on worm's length
        const reward = AlienWorm.worms[i].segments.length * 150; // Example: 150 money per segment
        money += reward;

        soundManager.play('wormDead');
        AlienWorm.worms.splice(i, 1);
      }
    }
  }
}
