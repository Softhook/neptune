// Gas released by the planet, which fills the air with rising particles
class Blizzard {
  static PROBABILITY = 0.00001; // Of starting, each time it is updated
  static TOTAL_DURATION = 3200;
  static FADE_DURATION = 180;

  constructor({ maxParticles, maxAlpha, minVisibility }) {
    this.isActive = false;
    this.duration = Blizzard.TOTAL_DURATION;
    this.alpha = 0;
    this.visibility = 1;
    this.particles = [];
    this.maxParticles = maxParticles;
    this.maxAlpha = maxAlpha;
    this.minVisibility = minVisibility; // At its thickest
  }

  activate() {
    this.isActive = true;
    this.duration = Blizzard.TOTAL_DURATION;
    this.alpha = 0;
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        pos: createVector(random(worldWidth), random(height)),
        vel: this.particleVelocity(),
        size: random(1, 3),
        alpha: random(100, 200)
      });
    }
  }

  deactivate() {
    this.isActive = false;
    this.duration = Blizzard.TOTAL_DURATION;
    this.particles = [];
  }

  update() {
    if (!this.isActive && random() < Blizzard.PROBABILITY) this.activate();
    if (!this.isActive) return;

    this.duration--;
    this.updateAlpha();
    for (const { pos, vel } of this.particles) {
      pos.add(vel);
      if (pos.y > height) pos.y = 0;
      if (pos.y < 0) pos.y = height;
    }
    this.applyEffects();
    if (this.duration <= 0) this.deactivate();
  }

  applyEffects() {} // For those that do something all the time

  updateAlpha() {
    const sinceStart = Blizzard.TOTAL_DURATION - this.duration;
    const fade = min(1, sinceStart / Blizzard.FADE_DURATION, this.duration / Blizzard.FADE_DURATION);
    this.alpha = this.maxAlpha * fade;
    this.visibility = lerp(1, this.minVisibility, fade);
  }
}

// Slows everything that flies, and corrodes what the player has built
class MethaneBlizzard extends Blizzard {
  static SLOWDOWN = 0.98;

  constructor() {
    super({ maxParticles: 1000, maxAlpha: 255, minVisibility: 0.3 });
  }

  particleVelocity() {
    return createVector(0, -random(1, 3));
  }

  activate() {
    super.activate();
    soundManager.play('methane');
    announcer.speak('Planetary Methane Release! Stagnation and Corrosion.', 0, 2);
  }

  applyEffects() {
    for (const flyer of [ship, ...flyingAliens()]) flyer.vel.mult(MethaneBlizzard.SLOWDOWN);

    // Corrosion, every second
    if (gameFrame % 60 === 0) {
      if (!ship.isLanded) energy -= 10;
      for (const built of [...MoonBase.moonBases, ...turrets, ...DrillRig.rigs, ...WalkerRobot.walkers]) built.health -= 1;
    }
  }

  deactivate() {
    super.deactivate();
    for (const flyer of [ship, ...flyingAliens()]) flyer.vel.mult(1 / MethaneBlizzard.SLOWDOWN);
    announcer.speak('Methane Release stopped.', 0, 2);
  }
}

// Reduces gravity
class HeliumBlizzard extends Blizzard {
  static BRAKING = 6; // When it ends
  static GRAVITY_FACTOR = 0.1;

  constructor() {
    super({ maxParticles: 6000, maxAlpha: 200, minVisibility: 0.7 });
    this.originalGravity = null;
  }

  particleVelocity() {
    return createVector(random(-1, 1), -random(1, 3));
  }

  activate() {
    this.originalGravity = gravity.copy();
    gravity.y *= HeliumBlizzard.GRAVITY_FACTOR;
    super.activate();
    soundManager.play('helium');
    announcer.speak('Helium Storm! Reduced gravity and acceleration.', 0, 2);
  }

  deactivate() {
    super.deactivate();
    for (const flyer of [ship, ...flyingAliens()]) flyer.vel.mult(1 / HeliumBlizzard.BRAKING);
    announcer.speak('Helium Storm dissipated.', 0, 2);
    if (this.originalGravity) gravity.y = this.originalGravity.y;
  }
}
