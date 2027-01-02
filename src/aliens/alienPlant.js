class AlienPlant extends Entity {
  static plants = [];
  static maxPlants = 70;
  static clusterCenters = [];
  static maxClusters = 10;
  static spawnInterval = 5000; // ms
  static lastSpawnTime = -Infinity;
  static normalGrowthRate = [0.01, 0.03];
  static enhancedGrowthRate = [0.04, 0.08]; // faster growth during diamond rain
  static ABOVE_TIP = 0.85; // How far above the tip of its reed the middle of a plant is, for its size. Its roots fill the gap

  constructor(pos, size, clusterColor, attachedReedId = null) {
    super(pos, createVector(0, 0), size);
    this.uniqueId = `plant-${Math.floor(random(1e9))}`;
    this.maxSize = size;
    this.currentSize = 10;
    this.growthRate = random(AlienPlant.normalGrowthRate[0], AlienPlant.normalGrowthRate[1]);
    this.health = 100;
    this.decayRate = random(0.01, 0.03);
    this.color = this.generateColor(clusterColor);
    this.shape = this.generateShape();
    this.fullyGrown = false;
    this.isDecaying = false;
    this.decayChance = 0.0004; // 0.05% chance to start decaying each update
    this.targetPos = pos.copy();
    this.attachedReedId = attachedReedId;
    this.isAnchoredToReed = attachedReedId !== null;
  }

  generateColor(clusterColor) {
    if (!clusterColor) {
      return color(random(100, 255), random(100, 255), random(100, 255), random(200, 255));
    }

    return color(
      constrain(red(clusterColor) + random(-70, 70), 100, 255),
      constrain(green(clusterColor) + random(-70, 70), 100, 255),
      constrain(blue(clusterColor) + random(-70, 70), 100, 255),
      random(200, 255)
    );
  }

  // Whether something round touches the plant at the size it has grown to
  touches(thing) {
    return isWithin(this.pos, thing.pos, (thing.size + (this.currentSize || this.size)) / 2);
  }

  generateShape() {
    const points = [];
    const numPoints = floor(random(5, 15));
    for (let i = 0; i < numPoints; i++) {
      const angle = map(i, 0, numPoints, 0, TWO_PI);
      const r = this.maxSize * random(0.5, 1) * (1 + 0.3 * sin(angle * random(2, 5)));
      points.push(createVector(r * cos(angle), r * sin(angle)));
    }
    return points;
  }

  draw() {
    push();
    translate(this.pos.x, this.pos.y);
    fill(this.color);
    beginShape();
    for (const point of this.shape) {
      vertex(point.x * (this.currentSize / this.maxSize), point.y * (this.currentSize / this.maxSize));
    }
    endShape(CLOSE);
    pop();
  }

  updatePosition() {
    if (this.isAnchoredToReed) {
      const reed = WindReed.reeds.find(r => r.id === this.attachedReedId);
      if (reed) {
        const tip = reed.getTipPosition();
        this.pos.x = tip.x;
        this.pos.y = tip.y - this.currentSize * AlienPlant.ABOVE_TIP;
        return;
      } else {
        // Detach if reed gone
        this.isAnchoredToReed = false;
        this.attachedReedId = null;
      }
    }
    this.targetPos.y = getCachedSurfaceYAtX(this.pos.x) - this.currentSize / 2;
    this.pos.y = lerp(this.pos.y, this.targetPos.y, 0.1);
  }

  update() {
    if (this.currentSize < this.maxSize) {
      this.currentSize += DiamondRain.isActive
        ? random(AlienPlant.enhancedGrowthRate[0], AlienPlant.enhancedGrowthRate[1])
        : this.growthRate;
      if (!this.isDecaying && random() < this.decayChance) this.isDecaying = true;
      if (!this.fullyGrown && this.currentSize >= this.maxSize) {
        this.fullyGrown = true;
        this.createNest();
      }
    }

    if (this.isDecaying || this.currentSize >= this.maxSize) this.health -= this.decayRate;
    if (this.health <= 0) this.destroy();
    this.updatePosition();
  }

  createNest() {
    const nestPos = this.pos.copy();
    let attachedReedId = null;
    if (this.isAnchoredToReed) {
      const reed = WindReed.reeds.find(r => r.id === this.attachedReedId);
      if (reed) {
        const tip = reed.getTipPosition();
        nestPos.x = tip.x;
        nestPos.y = tip.y + 10;
        attachedReedId = reed.id;
      } else {
        nestPos.y = getCachedSurfaceYAtX(nestPos.x) - 30;
      }
    } else {
      nestPos.y = getCachedSurfaceYAtX(nestPos.x) - 30;
    }
    const newNest = new Nest(nestPos, 40, this.color, attachedReedId);
    Nest.nests.push(newNest);
    this.destroy();
  }

  static isInCluster(pos) {
    for (const center of AlienPlant.clusterCenters) {
      if (worldDist(pos, center) < 200) {
        return true;
      }
    }
    return false;
  }

  takeDamage(amount) {
    this.health -= amount;
    return this.health <= 0;
  }

  destroy() {
    const index = AlienPlant.plants.indexOf(this);
    if (index !== -1) {
      AlienPlant.plants.splice(index, 1);
    }
  }

  static update() {
    for (const plant of [...AlienPlant.plants]) {
      plant.update(); // Which may remove it
    }

    // Spawn new plants
    const currentTime = GameTimer.now;
    if (currentTime - AlienPlant.lastSpawnTime > AlienPlant.spawnInterval && AlienPlant.plants.length < AlienPlant.maxPlants) {
      AlienPlant.spawnNewPlant();
      AlienPlant.lastSpawnTime = currentTime;
    }
  }

  static spawnNewPlant() {
    if (AlienPlant.clusterCenters.length === 0 || random() < 0.1) AlienPlant.createNewCluster();
    const clusterCenter = random(AlienPlant.clusterCenters);
    const size = random(40, 130);

    const reed = AlienPlant.findFreeReed(clusterCenter);
    if (reed) {
      const tip = reed.getTipPosition();
      AlienPlant.plants.push(new AlienPlant(createVector(tip.x, tip.y), size, clusterCenter.color, reed.id));
      return;
    }

    // On the ground, and not far above the cluster if possible
    const pos = createVector(dryLand(clusterCenter.x + random(-100, 100)), 0);
    pos.y = getCachedSurfaceYAtX(pos.x);
    for (let attempts = 0; attempts < 5 && pos.y < clusterCenter.y; attempts++) {
      pos.x = dryLand(clusterCenter.x + random(-100, 100));
      pos.y = getCachedSurfaceYAtX(pos.x);
    }
    pos.y -= 5; // It starts out small, see updatePosition
    AlienPlant.plants.push(new AlienPlant(pos, size, clusterCenter.color));
  }

  // A reed with nothing growing on it: one whose tip is near the cluster, or else one rooted near it, or
  // else the nearest there is
  static findFreeReed(clusterCenter) {
    const taken = new Set(
      [...AlienPlant.plants, ...Nest.nests, ...AlienFortress.fortresses]
        .filter(item => item.isAnchoredToReed)
        .map(item => item.attachedReedId)
    );
    const free = WindReed.reeds.filter(reed => !taken.has(reed.id));
    if (!free.length) return null;

    const near = free.filter(reed => isWithin(reed.getTipPosition(), clusterCenter, WindReed.CLUSTER_RADIUS * 3));
    if (near.length) return random(near);

    const along = reed => Math.abs(wrapDx(reed.pos.x - clusterCenter.x));
    const rootedNear = free.filter(reed => along(reed) < 240);
    if (rootedNear.length) return random(rootedNear);

    return free.reduce((nearest, reed) => (along(reed) < along(nearest) ? reed : nearest));
  }

  static createNewCluster() {
    if (AlienPlant.clusterCenters.length >= AlienPlant.maxClusters) return;

    const pos = createVector(dryLand(random(worldWidth)), 0);
    pos.y = getCachedSurfaceYAtX(pos.x);

    // Find a low point
    let attempts = 0;
    let lowestY = pos.y;
    let lowestPos = pos.copy();
    while (attempts < 10) {
      pos.x = dryLand(random(worldWidth));
      pos.y = getCachedSurfaceYAtX(pos.x);
      if (pos.y > lowestY) {
        lowestY = pos.y;
        lowestPos = pos.copy();
      }
      attempts++;
    }

    // Generate a new random color for this cluster
    const clusterColor = color(random(100, 255), random(100, 255), random(100, 255), 255);

    AlienPlant.clusterCenters.push({
      x: lowestPos.x,
      y: lowestPos.y,
      color: clusterColor
    });
  }

  static drawPlants() {
    if (Scene3D.active) return;
    drawInView(AlienPlant.plants, plant => plant.currentSize);
  }

  static checkCollisionWithAstronaut(astronaut) {
    for (const plant of AlienPlant.plants) {
      // Use squared distance to avoid sqrt
      if (isWithin(plant.pos, astronaut.pos, plant.currentSize / 2 + astronaut.size / 2)) {
        return true;
      }
    }
    return false;
  }

  static checkCollisionWithBullet(bullet) {
    for (let i = AlienPlant.plants.length - 1; i >= 0; i--) {
      const plant = AlienPlant.plants[i];
      // Use squared distance to avoid sqrt
      if (isWithin(plant.pos, bullet.pos, plant.currentSize / 2 + bullet.size / 2)) {
        if (plant.takeDamage(10)) {
          AlienPlant.destroyPlant(i);
        }
        return true;
      }
    }
    return false;
  }

  static checkCollisionWithBomb(bomb) {
    for (let i = AlienPlant.plants.length - 1; i >= 0; i--) {
      const plant = AlienPlant.plants[i];
      // Use squared distance to avoid sqrt
      if (isWithin(plant.pos, bomb.pos, bomb.explosionRadius + plant.currentSize / 2)) {
        AlienPlant.destroyPlant(i);
      }
    }
  }

  static destroyPlant(index) {
    const plant = AlienPlant.plants[index];
    explosions.push(new Explosion(plant.pos, plant.currentSize, plant.color, color(50, 50, 50)));
    AlienPlant.plants.splice(index, 1);
  }
}
