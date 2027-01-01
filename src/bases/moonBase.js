class MoonBase {
  static BASE_HEIGHT = 20;
  static BASE_WIDTH = 100;
  static COST = 500;
  static moonBases = [];
  static maxBalloons = 0;
  static lastId = 0; // Each has its own, as their timers are named after them
  static generateNameForBase(x, id) {
    return MapLabel.generateName(x + id * 31, 'base') || `Base ${id}`;
  }

  constructor(width, height, pos) {
    this.width = width;
    this.height = height;
    this.towerWidth = 10;
    this.towerHeight = 30;
    this.radarDishRadius = 15;
    this.radarAngle = 0;
    this.pos = pos || this.findSuitableLocation();
    this.health = 100;
    this.maxHealth = 100;
    this.healRate = 1;
    this.balloons = [];

    // Drone defense properties
    this.drone = null;
    this.droneRespawnTime = 1200; // 20 seconds at 60fps
    this.droneRespawnCooldown = this.droneRespawnTime; // New bases wait for first drone
    this.dronePatrolRadius = 300; // How far drone can move from base

    MoonBase.moonBases.push(this);
    this.id = ++MoonBase.lastId;
    // Assign deterministic, individual base name
    this.name = MoonBase.generateNameForBase(this.pos.x, this.id);
    // Ensure uniqueness if a duplicate occurs (append roman numerals)
    let duplicateCount = 1;
    while (MoonBase.moonBases.some(b => b !== this && b.name === this.name)) {
      duplicateCount++;
      this.name = `${MoonBase.generateNameForBase(this.pos.x + duplicateCount * 17, this.id)} ${'I'.repeat(duplicateCount)}`;
      if (duplicateCount > 5) break; // safety cap
    }

    GameTimer.create(`moonbase_heal_${this.id}`, () => this.heal(), 3000, true);
    GameTimer.create(`moonbase_balloon_${this.id}`, () => this.launchBarrageBalloon(), 10000, true);
  }

  // Builds a base with its middle at x, if there is money for it
  static deploy(x) {
    if (money <= MoonBase.COST) return;
    if (waterDepth(x)) {
      announcer.speak('Bases need dry land.', 0, 1, 1000);
      return;
    }
    money -= MoonBase.COST;
    new MoonBase(MoonBase.BASE_WIDTH, MoonBase.BASE_HEIGHT, createVector(x, getCachedSurfaceYAtX(x)));
    soundManager.play('shipDropOffPod');
    announcer.speak('Base deployed', 0, 1, 1000);
    MapLabel.scanWorld(); // Names the new base straight away
  }

  static updateAll() {
    for (let i = MoonBase.moonBases.length - 1; i >= 0; i--) {
      const base = MoonBase.moonBases[i];
      base.update();
      if (base.health <= 0) {
        soundManager.play('moonBaseDestruction');
        RuinedBase.createFromMoonBase(base);
        GameTimer.clearTimer(`moonbase_heal_${base.id}`);
        GameTimer.clearTimer(`moonbase_balloon_${base.id}`);
        if (base.drone) {
          base.drone.destroy();
        }
        MoonBase.moonBases.splice(i, 1);
      }
    }
  }

  static drawAll() {
    for (const base of MoonBase.moonBases) {
      if (isInView(base.pos, Math.max(base.width, base.height))) {
        for (const balloon of base.balloons) {
          isInView(balloon.pos, balloon.size) && balloon.draw();
        }
        if (base.drone && base.drone.active) {
          base.drone.draw();
        }
        drawAt(base.pos, () => base.draw());
      }
    }
  }

  findSuitableLocation() {
    const flattestSegment = this.findFlattestSegment();
    if (flattestSegment !== null) {
      const x = moonSurface[flattestSegment].x + this.width / 2; // The middle of the flat stretch
      return createVector(x, getSurfaceYAtX(x) - this.height);
    }

    const baseSegmentIndex = floor(random(moonSurface.length - 1));
    const start = moonSurface[baseSegmentIndex];
    const end = moonSurface[baseSegmentIndex + 1];
    const avgX = (start.x + end.x) / 2; // Center horizontally
    return createVector(avgX, (start.y + end.y) / 2 - this.height);
  }

  findFlattestSegment() {
    let flattestSegment = null;
    let lowestSlope = Infinity;
    const baseWidth = this.width || MoonBase.BASE_WIDTH; // Use the base width for evaluation

    // Evaluate regions that can accommodate the full base width
    for (let i = 0; i < moonSurface.length - 1; i++) {
      const startPoint = moonSurface[i];
      if (landmarkAt(startPoint.x + baseWidth / 2)) continue; // The first base is in ordinary country

      // Find the end of the region that spans at least the base width
      let endIndex = i + 1;
      let regionWidth = moonSurface[endIndex].x - startPoint.x;

      // Extend the region until it spans at least the base width
      while (endIndex < moonSurface.length - 1 && regionWidth < baseWidth) {
        endIndex++;
        regionWidth = moonSurface[endIndex].x - startPoint.x;
      }

      // Skip if we couldn't find a wide enough region
      if (regionWidth < baseWidth) continue;

      // Calculate the average slope across all segments in this region
      let totalSlope = 0;
      let segmentCount = 0;
      for (let j = i; j < endIndex; j++) {
        const segStart = moonSurface[j];
        const segEnd = moonSurface[j + 1];
        const segWidth = segEnd.x - segStart.x;
        if (segWidth > 0) {
          totalSlope += Math.abs((segEnd.y - segStart.y) / segWidth);
          segmentCount++;
        }
      }

      const avgSlope = segmentCount > 0 ? totalSlope / segmentCount : Infinity;

      // Track the flattest region
      if (avgSlope < lowestSlope) {
        flattestSegment = i;
        lowestSlope = avgSlope;
      }
    }

    return flattestSegment;
  }

  draw() {
    push();
    const baseLeft = this.pos.x - this.width / 2;
    if (!Scene3D.active) {
      fill(100, 100, 255);
      // Draw base centered around pos.x (middle bottom)
      rect(baseLeft, this.pos.y, this.width, this.height);
      fill(150, 150, 255);
      const towerX = baseLeft + this.width - this.towerWidth;
      const towerY = this.pos.y - this.towerHeight;
      rect(towerX, towerY, this.towerWidth, this.towerHeight);

      push();
      translate(towerX + this.towerWidth / 2, towerY);
      rotate(this.radarAngle);
      fill(200, 200, 255);
      arc(0, 4, this.radarDishRadius * 2, this.radarDishRadius * 2, PI, TWO_PI);
      pop();
    }

    const healthBarWidth = this.width; // Full base width
    const healthBarHeight = 5;
    const damagePercentage = 1 - this.health / this.maxHealth; // How much damage has been taken

    // Draw damage bar (red, grows as damage increases)
    fill(255, 0, 0);
    rect(baseLeft, this.pos.y, healthBarWidth * damagePercentage, healthBarHeight);
    pop();
  }

  update() {
    this.radarAngle = (this.radarAngle + 0.02) % TWO_PI;

    for (let i = this.balloons.length - 1; i >= 0; i--) {
      const balloon = this.balloons[i];
      if (balloon.update() || balloon.health <= 0) {
        balloon.health <= 0 && balloon.explode();
        this.balloons.splice(i, 1);
      }
    }
    // Launch balloons only if needed
    this.balloons.length < MoonBase.maxBalloons && this.launchBarrageBalloon();

    // Manage drone
    if (this.drone && !this.drone.active) {
      this.drone = null;
    }

    if (!this.drone && this.droneRespawnCooldown <= 0) {
      this.launchDrone();
    }

    if (this.droneRespawnCooldown > 0) {
      this.droneRespawnCooldown--;
    }

    if (this.drone) {
      this.drone.update();
    }
  }

  heal() {
    this.health < this.maxHealth && (this.health = Math.min(this.health + this.healRate, this.maxHealth));
  }

  launchBarrageBalloon() {
    for (let i = this.balloons.length; i < MoonBase.maxBalloons; i++) {
      const launchPos = createVector(this.pos.x + random(-this.width / 2, this.width / 2), this.pos.y);
      this.balloons.push(new BarrageBalloon(launchPos));
    }
  }

  launchDrone() {
    if (this.drone) return; // Already has a drone

    // Tower is at right edge: pos.x (center) + width/2 (right edge) - towerWidth/2 (tower center)
    const dronePos = createVector(this.pos.x + this.width / 2 - this.towerWidth / 2, this.pos.y - this.towerHeight - 20);
    this.drone = new BaseDrone(dronePos, createVector(0, 0), 12, this);
    this.drone.active = true;
  }

  onDroneDestroyed() {
    this.drone = null;
    this.droneRespawnCooldown = this.droneRespawnTime;
  }
}
