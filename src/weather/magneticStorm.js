class MagneticStorm {
  constructor() {
    this.particles = [];
    this.numParticles = 2000;
    this.isActive = false;
    this.duration = 0;
    this.fadeDuration = 180; // 3 seconds for fade in/out
    this.alpha = 0;
    this.magneticStormProbability = 0.00001; // Halved from 0.00002
    this.initializeParticles();
  }

  initializeParticles() {
    this.particles = [];
    for (let i = 0; i < this.numParticles; i++) {
      this.particles.push(new MagneticParticle(random(worldWidth), random(height)));
    }
  }

  activate() {
    this.isActive = true;
    this.duration = 600; // 10 seconds
    this.alpha = 0;
    this.initializeParticles();
    soundManager.play('magneticStorm');
    announcer.speak('Warning: Magnetic Anomaly! Navigation Inverted', 0, 2);
  }

  update() {
    if (!magneticStorm.isActive && random() < this.magneticStormProbability) {
      magneticStorm.activate();
    }

    if (this.isActive) {
      this.duration--;

      // Fade in
      if (this.duration > 600 - this.fadeDuration) {
        this.alpha = map(600 - this.duration, 0, this.fadeDuration, 0, 255);
      }
      // Fade out
      else if (this.duration < this.fadeDuration) {
        this.alpha = map(this.duration, 0, this.fadeDuration, 0, 255);
      }
      // Full opacity
      else {
        this.alpha = 255;
      }

      if (this.duration <= 0) {
        this.deactivate();
      }

      for (const particle of this.particles) {
        particle.update();
      }
    }
  }

  draw() {
    if (this.isActive && !Scene3D.active) {
      push();
      colorMode(HSB, 360, 100, 100, 255);
      strokeWeight(2);

      for (let i = 0; i < this.particles.length; i++) {
        const particle = this.particles[i];
        if (isInView(particle.pos, particle.size)) {
          const hue = (noise(particle.pos.x * 0.01, particle.pos.y * 0.01, gameFrame * 0.02) * 360 + gameFrame * 0.5) % 360;
          stroke(hue, 80, 100, this.alpha);
          line(particle.pos.x, particle.pos.y, particle.prevPos.x, particle.prevPos.y);
        }
      }

      pop();
    }
  }

  deactivate() {
    this.isActive = false;
    announcer.speak('Magnetic Anomaly has gone.', 0, 2);
  }
}

class MagneticParticle extends Entity {
  constructor(x, y) {
    super(createVector(x, y), createVector(0, 0), 2);
    this.prevPos = this.pos.copy();
    this.noiseScale = 0.005;
    this.noiseStrength = 5;
    this.maxSpeed = 3;
  }

  update() {
    this.prevPos = this.pos.copy();

    const n = noise(this.pos.x * this.noiseScale, this.pos.y * this.noiseScale, gameFrame * 0.01);
    const angle = TWO_PI * n;
    const force = p5.Vector.fromAngle(angle).mult(this.noiseStrength);

    this.vel.add(force);
    this.vel.limit(this.maxSpeed);

    super.update();

    this.pos.y = (this.pos.y + height) % height;
  }
}
