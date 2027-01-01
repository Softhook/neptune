class Nest extends Entity {
  static nests = [];

  constructor(pos, size, colory, attachedReedId = null) {
    super(pos, createVector(0, 0), size);
    this.uniqueId = `nest-${Math.floor(random(1e9))}`;
    this.health = 5;
    this.shootCooldown = 0;
    this.podsCollected = 0;
    this.blobPoints = this.generateBlobPoints();
    this.maxShootCooldown = 60;
    this.bulletVelocity = 6;
    this.bulletSize = 8;
    this.wormSpawnChance = 0.001;
    this.color = colory || color(0, 255, 0); // Use passed color or default
    this.color.setAlpha(255);
    this.attachedReedId = attachedReedId;
    this.isAnchoredToReed = attachedReedId !== null;

    // Burst defense properties
    this.burstDefenseRadius = 200;
    this.burstDefenseCooldown = 0;
    this.burstDefenseMaxCooldown = 300; // 5 seconds at 60 fps
    this.burstDefenseForce = 3;
    this.burstDefenseAnimationFrames = 30;
    this.currentBurstFrame = 0;
  }

  generateBlobPoints() {
    const points = [];
    const numPoints = floor(random(5, 8));
    for (let i = 0; i < numPoints; i++) {
      const angle = map(i, 0, numPoints, 0, TWO_PI);
      const r = (this.size / 2) * random(0.8, 1.2);
      const x = r * cos(angle);
      const y = r * sin(angle);
      points.push(createVector(x, y));
    }
    return points;
  }

  draw() {
    push();
    translate(this.pos.x, this.pos.y + 10);
    fill(this.color);

    // Draw the blobby shape
    if (!Scene3D.active) {
      beginShape();
      for (let i = 0; i < this.blobPoints.length; i++) {
        const p = this.blobPoints[i];
        curveVertex(p.x, p.y);
      }
      // Add the first two points again to close the shape smoothly
      curveVertex(this.blobPoints[0].x, this.blobPoints[0].y);
      curveVertex(this.blobPoints[1].x, this.blobPoints[1].y);
      endShape(CLOSE);
    }

    // Draw health bar
    fill(0, 255, 0);
    rect(-this.size / 2, -this.size / 2 - 10, this.size * (this.health / 5), 5);

    pop();

    drawBurst(this, [255, 100, 100]);
  }

  update() {
    if (this.isAnchoredToReed) {
      const reed = WindReed.reeds.find(r => r.id === this.attachedReedId);
      if (reed) {
        const tip = reed.getTipPosition();
        this.pos.x = tip.x;
        this.pos.y = tip.y + this.size * 0.25;
      } else {
        this.isAnchoredToReed = false;
        this.attachedReedId = null;
        this.pos.y = getCachedSurfaceYAtX(this.pos.x) - 10;
      }
    }
    if (this.shootCooldown > 0) {
      this.shootCooldown--;
    }

    updateBurst(this);

    const distToPlayer = worldDist(this.pos, ship.pos);
    const distToAstronaut = isWalking && !astronaut.isInShip ? worldDist(this.pos, astronaut.pos) : Infinity;

    if (distToPlayer < 500 || distToAstronaut < 500) {
      this.shoot();
      this.spawnWorm();
    }

    // Check for burst defense activation
    if (distToPlayer < this.burstDefenseRadius && this.burstDefenseCooldown <= 0) {
      this.activateBurstDefense();
    }
  }

  activateBurstDefense() {
    startBurst(this);

    const awayVector = vectorTo(this.pos, ship.pos).normalize().mult(this.burstDefenseForce);
    ship.vel.add(awayVector);

    soundManager.play('nestBurstDefense');
  }

  spawnWorm() {
    if (random() < this.wormSpawnChance) {
      AlienWorm.spawnWorm(this);
    }
  }

  shoot() {
    if (this.shootCooldown <= 0) {
      let target;
      if (isWalking && !astronaut.isInShip && worldDist(this.pos, astronaut.pos) < 500) {
        target = astronaut;
      } else {
        target = ship;
      }

      const bulletVel = vectorTo(this.pos, target.pos).normalize().mult(this.bulletVelocity);
      Bullet.addBullet(this.pos.copy(), bulletVel, this.bulletSize, false);
      this.shootCooldown = random(90, this.maxShootCooldown);
    }
  }

  static updateNests() {
    for (let i = Nest.nests.length - 1; i >= 0; i--) {
      const nest = Nest.nests[i];
      nest.update();

      if (nest.health <= 0) {
        soundManager.play('nestDestruction');
        Nest.nests.splice(i, 1);
        money += 300;
      } else {
        // Small chance for nest to evolve into fortress
        if (random() < AlienFortress.FORTRESS_SPAWN_CHANCE) {
          AlienFortress.createFromNest(nest);
          Nest.nests.splice(i, 1); // Remove the nest
        }
      }
    }
  }

  static createNests(count) {
    const minDistanceFromPlayer = 1000; // Minimum distance for the first nest
    const playerX = isWalking ? astronaut.pos.x : ship.pos.x;

    for (let i = 0; i < count; i++) {
      let nestPos;
      let attempts = 0;
      const maxAttempts = 100;

      do {
        nestPos = createVector(random(worldWidth), 0);
        nestPos.y = getCachedSurfaceYAtX(nestPos.x) - 30; // Place nest on surface
        attempts++;

        // Only check distance for the first nest
        if (i === 0 && attempts < maxAttempts) {
          const distanceOk = abs(wrapDx(nestPos.x - playerX)) >= minDistanceFromPlayer;
          const otherNestsOk = Nest.nests.every(nest => worldDist(nestPos, nest.pos) >= 200);
          if (distanceOk && otherNestsOk) break;
        } else if (attempts >= maxAttempts || i > 0) {
          // For subsequent nests or if max attempts reached, use original logic
          if (Nest.nests.every(nest => worldDist(nestPos, nest.pos) >= 200)) break;
        }
      } while (attempts < maxAttempts);

      if (attempts >= maxAttempts) {
        debug.log(`Couldn't find a suitable position for nest ${i + 1} after maximum attempts.`);
      }

      // If a reed tip is nearby, anchor this generated nest as well
      let attachedReedId = null;
      if (WindReed.reeds.length) {
        const nearest = WindReed.reeds.reduce(
          (best, r) => {
            const tip = r.getTipPosition();
            const d2 = distanceSq(tip, nestPos);
            return d2 < best.d2 ? { r, d2, tip } : best;
          },
          { r: null, d2: Infinity, tip: null }
        );
        if (nearest.r && nearest.d2 < 80 * 80) {
          // within 80px
          attachedReedId = nearest.r.id;
          nestPos = createVector(nearest.tip.x, nearest.tip.y + 10);
        }
      }
      const nn = new Nest(nestPos, 40, null, attachedReedId);
      Nest.nests.push(nn);
    }

    debug.log(`Created ${count} nests. Total nests: ${Nest.nests.length}`);
  }

  static drawNests() {
    for (const nest of Nest.nests) {
      if (isInView(nest.pos, nest.size)) {
        nest.draw();
      }
    }
  }
}
