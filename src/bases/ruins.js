const MAX_WRECKS = 40; // Of bases, and of ships. The oldest disappear

class RuinedBase {
  static ruinedBases = [];

  constructor(pos, width, height) {
    this.pos = pos.copy();
    this.width = width;
    this.height = height;
    this.towerWidth = 10;
    this.towerHeight = 30;
    this.radarDishRadius = 15;

    // Randomize destruction details
    this.towerAngle = random(-PI / 3, PI / 3);
    this.radarDishBreakPoint = random(0, TWO_PI);
    this.holePositions = this.generateHoles();
    this.crackPositions = this.generateCracks();
    this.debrisPositions = this.generateDebris();

    // Create the final rendered image
    this.renderedImage = this.createRenderedImage();
  }

  generateHoles() {
    const holes = [];
    const holeCount = floor(random(3, 7));
    for (let i = 0; i < holeCount; i++) {
      holes.push({
        x: random(this.width),
        y: random(this.height),
        size: random(5, 20)
      });
    }
    return holes;
  }

  generateCracks() {
    const cracks = [];
    const crackCount = floor(random(4, 8));
    for (let i = 0; i < crackCount; i++) {
      const startX = random(this.width);
      const startY = random(this.height);
      const points = [{ x: startX, y: startY }];
      const length = random(20, 50);
      let angle = random(TWO_PI);
      for (let j = 0; j < length; j += 5) {
        angle += random(-PI / 4, PI / 4);
        points.push({
          x: startX + cos(angle) * j,
          y: startY + sin(angle) * j
        });
      }
      cracks.push(points);
    }
    return cracks;
  }

  generateDebris() {
    const debris = [];
    const debrisCount = floor(random(10, 20));
    for (let i = 0; i < debrisCount; i++) {
      debris.push({
        x: random(this.width),
        y: random(this.height),
        size: random(2, 8),
        angle: random(TWO_PI)
      });
    }
    return debris;
  }

  createRenderedImage() {
    const finalGraphics = createSprite(this.width, this.height + this.towerHeight);

    // Draw holes
    finalGraphics.fill(30);
    for (const hole of this.holePositions) {
      finalGraphics.ellipse(hole.x, hole.y + this.towerHeight, hole.size);
    }

    // Draw cracks
    finalGraphics.stroke(30);
    finalGraphics.strokeWeight(2);
    for (const crack of this.crackPositions) {
      finalGraphics.beginShape();
      for (const point of crack) {
        finalGraphics.vertex(point.x, point.y + this.towerHeight);
      }
      finalGraphics.endShape();
    }

    // Draw debris
    finalGraphics.noStroke();
    finalGraphics.fill(80);
    for (const debris of this.debrisPositions) {
      finalGraphics.push();
      finalGraphics.translate(debris.x, debris.y + this.towerHeight);
      finalGraphics.rotate(debris.angle);
      finalGraphics.rect(-debris.size / 2, -debris.size / 2, debris.size, debris.size);
      finalGraphics.pop();
    }

    // Draw tilted control tower
    finalGraphics.push();
    finalGraphics.translate(this.width - this.towerWidth, this.towerHeight);
    finalGraphics.rotate(this.towerAngle);
    finalGraphics.fill(150, 150, 150);
    finalGraphics.rect(0, -this.towerHeight, this.towerWidth, this.towerHeight);
    finalGraphics.pop();

    // Draw broken radar dish
    finalGraphics.push();
    finalGraphics.translate(this.width - this.towerWidth / 2, this.towerHeight);
    finalGraphics.fill(200, 200, 200);
    finalGraphics.arc(0, 0, this.radarDishRadius * 2, this.radarDishRadius * 2, PI, PI + this.radarDishBreakPoint);
    finalGraphics.pop();

    return finalGraphics;
  }

  draw() {
    // Draw the pre-rendered image centered around pos.x
    image(this.renderedImage, this.pos.x - this.width / 2, this.pos.y - this.towerHeight);
  }

  static createFromMoonBase(moonBase) {
    const ruinedBase = new RuinedBase(moonBase.pos, moonBase.width, moonBase.height);
    RuinedBase.ruinedBases.push(ruinedBase);
    if (RuinedBase.ruinedBases.length > MAX_WRECKS) RuinedBase.ruinedBases.shift();
  }

  static updatePositions() {
    for (const base of RuinedBase.ruinedBases) {
      base.pos.y = getCachedSurfaceYAtX(base.pos.x);
    }
  }

  static drawAll() {
    if (Scene3D.active) return;
    for (const base of RuinedBase.ruinedBases) {
      if (isInView(base.pos, Math.max(base.width, base.height + base.towerHeight))) {
        base.draw();
      }
    }
  }
}

class RuinedShip {
  static ruinedShips = [];

  constructor(pos, size) {
    this.pos = pos.copy();
    this.size = size;
    this.angle = random(-PI / 4, PI / 4);
    this.debrisPositions = this.generateDebris();
    this.crackPositions = this.generateCracks();
    this.renderedImage = this.createRenderedImage();
    this.dropOntoSurface();
  }

  generateDebris() {
    const debris = [];
    const debrisCount = floor(random(15, 25)); // Reduced debris count
    for (let i = 0; i < debrisCount; i++) {
      debris.push({
        x: random(-this.size, this.size),
        y: random(-this.size, this.size),
        size: random(2, 6),
        angle: random(TWO_PI)
      });
    }
    return debris;
  }

  generateCracks() {
    const cracks = [];
    const crackCount = floor(random(9, 25)); // Reduced crack count
    for (let i = 0; i < crackCount; i++) {
      const startX = random(-this.size / 2, this.size / 2);
      const startY = random(-this.size / 2, this.size / 2);
      const points = [{ x: startX, y: startY }];
      const length = random(4, 12);
      let angle = random(TWO_PI);
      for (let j = 0; j < length; j += 5) {
        angle += random(-PI / 4, PI / 4);
        points.push({
          x: startX + cos(angle) * j,
          y: startY + sin(angle) * j
        });
      }
      cracks.push(points);
    }
    return cracks;
  }

  createRenderedImage() {
    const graphics = createSprite(this.size * 2, this.size * 2);
    graphics.translate(this.size, this.size);
    graphics.rotate(this.angle);

    // Draw ship outline
    graphics.strokeWeight(2);
    graphics.stroke(200);
    graphics.triangle(-this.size / 2, -this.size / 2, this.size, 0, -this.size / 2, this.size / 2);

    // Draw cracks
    graphics.stroke(100);
    graphics.strokeWeight(1);
    for (const crack of this.crackPositions) {
      graphics.beginShape();
      for (const point of crack) {
        graphics.vertex(point.x, point.y);
      }
      graphics.endShape();
    }

    // Draw debris
    graphics.noStroke();
    graphics.fill(150);
    for (const debris of this.debrisPositions) {
      graphics.push();
      graphics.translate(debris.x, debris.y);
      graphics.rotate(debris.angle);
      graphics.rect(-debris.size / 2, -debris.size / 2, debris.size, debris.size);
      graphics.pop();
    }

    return graphics;
  }

  dropOntoSurface() {
    const surfaceY = getCachedSurfaceYAtX(this.pos.x);
    this.pos.y = surfaceY - this.size / 2;
  }

  static add(ruinedShip) {
    RuinedShip.ruinedShips.push(ruinedShip);
    if (RuinedShip.ruinedShips.length > MAX_WRECKS) RuinedShip.ruinedShips.shift();
  }

  static createFromShip(ship) {
    RuinedShip.add(new RuinedShip(ship.pos, ship.size));
  }

  draw() {
    push();
    translate(this.pos.x, this.pos.y);
    image(this.renderedImage, -this.size, -this.size);
    pop();
  }

  static drawAll() {
    if (Scene3D.active) return;
    for (const ship of RuinedShip.ruinedShips) {
      if (isInView(ship.pos, ship.size * 2)) {
        ship.draw();
      }
    }
  }

  static updatePositions() {
    for (const ship of RuinedShip.ruinedShips) {
      ship.dropOntoSurface();
    }
  }
}
