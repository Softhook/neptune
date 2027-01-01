class DiamondRain {
  static diamonds = [];
  static isActive = false;
  static duration = 0;
  static cooldown = 0;
  static spawnRate = 5; // Spawn a diamond every 5 frames
  static warningTime = 300; // 5 seconds warning at 60 fps

  constructor(pos, vel, size) {
    this.pos = pos;
    this.vel = vel;
    this.size = size;
    this.color = color(200, 200, 255, 200); // Slightly transparent light blue
    this.buildHeight = random(10, 30); // Increased build height for more dramatic spikes
  }

  update() {
    this.pos.add(this.vel);
    this.vel.add(gravity);
    this.vel.add(wind.copy().mult(0.2)); // Reduced wind effect
    return this.checkCollision();
  }

  draw() {
    push();
    fill(this.color);
    beginShape();
    vertex(this.pos.x, this.pos.y - this.size / 2);
    vertex(this.pos.x - this.size / 2, this.pos.y);
    vertex(this.pos.x, this.pos.y + this.size / 2);
    vertex(this.pos.x + this.size / 2, this.pos.y);
    endShape(CLOSE);
    pop();
  }

  checkCollision() {
    if (!touchesSurface(this.pos, this.size / 2)) return false;
    soundManager.play('diamondImpact');
    return true;
  }

  // One tall spike where it lands, with smaller ones either side
  buildSurface() {
    reshapeSurface(this.pos.x, this.size, (point, away, i, count) => {
      if (i === floor(count / 2)) return point.y - this.buildHeight;
      return point.y - this.buildHeight * max(0, 1 - away / this.size) * random(0.3, 0.7);
    });
    surfaceChanged();
  }

  static updateDiamonds() {
    // Initialize cooldown if it's 0
    if (DiamondRain.cooldown === 0) {
      DiamondRain.cooldown = floor(random(3600, 7200)); // 1-2 minutes at 60 fps
    }

    // Update existing diamonds
    for (let i = DiamondRain.diamonds.length - 1; i >= 0; i--) {
      const diamond = DiamondRain.diamonds[i];
      if (diamond.update()) {
        diamond.buildSurface();
        DiamondRain.diamonds.splice(i, 1);
      } else if (diamond.pos.y > height) {
        DiamondRain.diamonds.splice(i, 1);
      }
    }

    // Handle diamond rain event
    if (DiamondRain.isActive) {
      if (gameFrame % DiamondRain.spawnRate === 0) {
        DiamondRain.spawnDiamond();
      }
      DiamondRain.duration--;
      if (DiamondRain.duration <= 0) {
        DiamondRain.isActive = false;
        DiamondRain.cooldown = floor(random(3600, 7200)); // 1-2 minutes at 60 fps
      }
    } else {
      DiamondRain.cooldown--;
      if (DiamondRain.cooldown === DiamondRain.warningTime) {
        announcer.speak('Diamond rain is approaching.', 0, 1);
      }
      if (DiamondRain.cooldown <= 0) {
        DiamondRain.startDiamondRain();
      }
    }

    settleOnSurface();
  }

  static drawDiamonds() {
    if (Scene3D.active) return;
    for (const diamond of DiamondRain.diamonds) {
      if (isInView(diamond.pos, diamond.size)) {
        diamond.draw();
      }
    }
  }

  static spawnDiamond() {
    const pos = createVector(random(worldWidth), -50);
    const vel = createVector(random(-1, 1), random(2, 4));
    const size = random(5, 15);
    DiamondRain.diamonds.push(new DiamondRain(pos, vel, size));
  }

  static startDiamondRain() {
    DiamondRain.isActive = true;
    DiamondRain.duration = floor(random(600, 1200)); // 10-20 seconds at 60 fps
  }
}
