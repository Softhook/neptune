class RainbowRain {
  constructor() {
    this.isActive = false;
    this.fadeDuration = 240;
    this.totalDuration = 4000;
    this.duration = this.totalDuration;
    this.alpha = 0;
    this.rainProbability = 0.000005; // Halved from 0.00001
    this.threads = [];
    this.maxThreads = 300;
    this.swirlIntensity = 0.1;
  }

  activate() {
    this.isActive = true;
    this.duration = this.totalDuration;
    this.alpha = 0;
    this.initializeThreads();
    announcer.speak('Psychotropic Exposure detected!', 0, 1);
  }

  initializeThreads() {
    this.threads = [];
    for (let i = 0; i < this.maxThreads; i++) {
      const red = noise(i * 0.1); // Simulating red channel extraction
      const bucketedRed = floor(red / 0.05) * 0.05;
      const randomValue = noise(bucketedRed * 10.0);
      const hue = (randomValue * 360 + GameTimer.now / 30) % 360;

      this.threads.push({
        pos: createVector(random(worldWidth), -random(50)),
        vel: createVector(random(-0.5, 0.5), random(0.5, 2.5)),
        length: random(30, 200),
        hue: hue,
        saturation: random(50, 100),
        brightness: random(20, 40),
        alpha: random(10, 100),
        sway: random(0.2, 0.5),
        noiseOffset: random(1000),
        thickness: random(30, 200)
      });
    }
  }

  update() {
    if (!this.isActive && random() < this.rainProbability) {
      this.activate();
    }
    if (this.isActive) {
      this.duration--;
      this.updateAlpha();
      this.updateThreads();
      if (this.duration <= 0) {
        this.deactivate();
      }
    }
  }

  updateAlpha() {
    if (this.duration > this.totalDuration - this.fadeDuration) {
      this.alpha = map(this.totalDuration - this.duration, 0, this.fadeDuration, 0, 255);
    } else if (this.duration < this.fadeDuration) {
      this.alpha = map(this.duration, 0, this.fadeDuration, 0, 255);
    } else {
      this.alpha = 255;
    }
  }

  updateThreads() {
    for (const thread of this.threads) {
      const swirl = map(noise(thread.noiseOffset + gameFrame * 0.01), 0, 1, -1, 1);
      thread.vel.x += swirl * this.swirlIntensity;
      thread.vel.x += sin(gameFrame * thread.sway) * 0.2;
      thread.pos.add(thread.vel);
      thread.noiseOffset += 0.01;

      if (thread.pos.y > height * 0.6) {
        thread.vel.x += random(-0.3, 0.3);
        thread.vel.y *= 0.95;
      }

      if (thread.pos.y > height + thread.length) {
        this.resetThread(thread);
      }
    }
  }

  draw() {
    if (this.isActive && !Scene3D.active) {
      this.drawBackgroundEffect();
      this.drawThreads();
    }
  }

  drawBackgroundEffect() {
    noStroke();
    blendMode(ADD);
    const gridSize = 40; // Control how fine the grid is

    for (let y = 0; y < height; y += gridSize) {
      for (let x = 0; x < width; x += gridSize) {
        const uvX = x / width;
        const uvY = y / height;
        const distToCenter = dist(uvX, uvY, 0.5, 0.5);
        const curvy = sin(gameFrame * 0.05 + distToCenter * 10.0);
        const col = color(map(curvy, -1, 1, 0, 255), 100, 255, 80);

        fill(col);
        rect(viewLeft + x, y, gridSize, gridSize);
      }
    }
    blendMode(BLEND);
  }

  drawThreads() {
    blendMode(ADD);
    colorMode(HSB);
    noStroke();
    for (const thread of this.threads) {
      // They hang down from pos, and sway by their thickness
      if (!isInView(thread.pos, Math.max(thread.thickness, thread.length))) continue;
      const alpha = thread.alpha * (this.alpha / 255);
      const hueShifted = (thread.hue + GameTimer.now / 100) % 360;

      for (let i = 0; i < 3; i++) {
        fill((hueShifted + i * 5) % 360, thread.saturation, thread.brightness, alpha * 0.7);

        beginShape();
        for (let j = 0; j < thread.length; j += 2) {
          const x = thread.pos.x + sin(j * 0.1 + gameFrame * 0.05) * thread.thickness;
          const y = thread.pos.y + j;
          vertex(x, y);
        }
        endShape();
      }
    }
    blendMode(BLEND);
    colorMode(RGB);
  }

  resetThread(thread) {
    thread.pos.y = -thread.length;
    thread.pos.x = random(worldWidth);
    thread.vel.set(random(-0.5, 0.5), random(1.0, 3.0));
    thread.hue = (thread.hue + 30) % 360;
    thread.sway = random(0.2, 0.5);
  }

  deactivate() {
    this.isActive = false;
    this.threads = [];
    this.duration = this.totalDuration;
    announcer.speak('Psychotropics have worn off', 0, 1);
  }
}
