class AlienWorm {
  static worms = [];
  static MAX_WORMS = 10;
  static spawnCooldown = 0;
  static SPAWN_COOLDOWN_TIME = 600; // 10 seconds at 60 fps

  constructor(pos, colory, initialDirection) {
    this.segments = [];
    for (let i = 0; i < 6; i++) {
      this.segments.push({
        pos: createVector(pos.x - i * 20, pos.y),
        size: i === 0 ? 30 : 25, // Head segment is larger
        angle: 0,
        tentacles: []
      });

      // Add tentacles to each segment
      if (i === 0) {
        // More tentacles for the head
        for (let j = 0; j < 6; j++) {
          this.segments[i].tentacles.push({
            length: random(10, 20),
            angle: (j * TWO_PI) / 6
          });
        }
      } else {
        for (let j = 0; j < 3; j++) {
          this.segments[i].tentacles.push({
            length: random(5, 15),
            angle: (j * TWO_PI) / 3
          });
        }
      }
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

    // Move the head
    const surfaceY = getCachedSurfaceYAtX(this.segments[0].pos.x + this.speed * this.direction * speedFactor);
    this.segments[0].pos.x += this.speed * this.direction * speedFactor;
    this.segments[0].pos.y = surfaceY - this.segments[0].size / 2;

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

  freeze(duration) {
    this.isFrozen = true;
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this.slowMovementFactor = 0.4;
  }

  draw() {
    push();

    // Draw all segment bodies first (no stroke)
    fill(this.color);
    noStroke();
    for (let i = 0; i < this.segments.length; i++) {
      const segment = this.segments[i];
      ellipse(segment.pos.x, segment.pos.y, segment.size, segment.size * 0.8);
    }

    // Draw all tentacles with stroked lines
    stroke(this.color);
    for (let i = 0; i < this.segments.length; i++) {
      const segment = this.segments[i];
      strokeWeight(segment.size * 0.1);

      for (const tentacle of segment.tentacles) {
        const tentacleAngle = segment.angle + tentacle.angle;
        const x1 = segment.pos.x + cos(tentacleAngle) * segment.size * 0.5;
        const y1 = segment.pos.y + sin(tentacleAngle) * segment.size * 0.5;
        const x2 = x1 + cos(tentacleAngle) * tentacle.length;
        const y2 = y1 + sin(tentacleAngle) * tentacle.length;

        line(x1, y1, x2, y2);
      }
    }

    // Draw all tentacle tips (no stroke)
    noStroke();
    fill(this.color);
    for (let i = 0; i < this.segments.length; i++) {
      const segment = this.segments[i];

      for (const tentacle of segment.tentacles) {
        const tentacleAngle = segment.angle + tentacle.angle;
        const x1 = segment.pos.x + cos(tentacleAngle) * segment.size * 0.5;
        const y1 = segment.pos.y + sin(tentacleAngle) * segment.size * 0.5;
        const x2 = x1 + cos(tentacleAngle) * tentacle.length;
        const y2 = y1 + sin(tentacleAngle) * tentacle.length;

        ellipse(x2, y2, segment.size * 0.2);
      }
    }

    pop();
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
      if (!isWalking && !astronaut.ridingWalker) {
        for (const segment of this.segments) {
          if (Math.abs(wrapDx(segment.pos.x - ship.pos.x)) < segment.size / 2) {
            energy -= 800;
            break; // Only damage the ship once per frame
          }
        }
      }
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
    if (RescueMission.isActive) {
      for (const segment of this.segments) {
        if (RescueMission.strandedAstronaut) {
          if (Math.abs(wrapDx(segment.pos.x - RescueMission.strandedAstronaut.pos.x)) < segment.size / 2) {
            RescueMission.strandedAstronaut.takeDamage(50);
            break;
          }
        }
      }
    }

    // Check collision with pod
    if (!pod.isPickedUp()) {
      for (const segment of this.segments) {
        if (Math.abs(wrapDx(segment.pos.x - pod.pos.x)) < segment.size / 2) {
          this.collectPod();
          break;
        }
      }
    }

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
    // Increase the size of all segments
    for (const segment of this.segments) {
      segment.size += 10;
      // Increase tentacle length
      for (const tentacle of segment.tentacles) {
        tentacle.length += random(2, 5);
      }
    }

    // Add a new segment at the end
    const lastSegment = this.segments[this.segments.length - 1];
    const newSegment = {
      pos: createVector(lastSegment.pos.x, lastSegment.pos.y),
      size: 25,
      angle: 0,
      tentacles: []
    };
    // Add tentacles to the new segment
    for (let j = 0; j < 3; j++) {
      newSegment.tentacles.push({
        length: random(5, 15),
        angle: (j * TWO_PI) / 3
      });
    }
    this.segments.push(newSegment);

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

      // Determine player position
      let playerPos;
      if (isWalking && !astronaut.isInShip) {
        playerPos = astronaut.pos.x;
      } else {
        playerPos = ship.pos.x;
      }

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

  static drawWorms() {
    if (Scene3D.active) return;
    for (const worm of AlienWorm.worms) {
      if (isInView(worm.segments[0].pos, worm.segments[0].size * 6)) {
        worm.draw();
      }
    }
  }
}
