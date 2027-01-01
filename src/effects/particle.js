class Particle {
  static pool = [];
  static activeParticles = [];
  static maxPoolSize = 1000;

  constructor(pos, vel, size, lifetime, colory) {
    this.pos = pos.copy();
    this.vel = vel.copy();
    this.size = size;
    this.lifetime = lifetime;
    this.maxLifetime = lifetime;
    this.active = false;
    this.color = colory || color(200); // Default color if not provided
  }

  static create(pos, vel, size, lifetime, colory) {
    let particle;
    if (Particle.pool.length > 0) {
      particle = Particle.pool.pop();
      particle.reset(pos, vel, size, lifetime, colory);
    } else {
      particle = new Particle(pos, vel, size, lifetime, colory);
    }
    particle.active = true;
    Particle.activeParticles.push(particle);
    return particle;
  }

  static recycle(particle) {
    const index = Particle.activeParticles.indexOf(particle);
    if (index > -1) {
      Particle.activeParticles.splice(index, 1);
      particle.active = false;
      if (Particle.pool.length < Particle.maxPoolSize) {
        Particle.pool.push(particle);
      }
    }
  }

  reset(pos, vel, size, lifetime, colory) {
    this.pos.set(pos.x, pos.y);
    this.vel.set(vel.x, vel.y);
    this.size = size;
    this.lifetime = lifetime;
    this.maxLifetime = lifetime;
    this.color = colory || color(200); // Ensure color is reset, use default if not provided
    this.active = true;
  }

  update() {
    if (!this.active) return;
    this.pos.add(this.vel);
    this.lifetime--;
    if (this.lifetime <= 0) {
      Particle.recycle(this);
    }
  }

  draw() {
    if (!this.active) return;
    const alpha = map(this.lifetime, 0, this.maxLifetime, 0, 255);
    fill(red(this.color), green(this.color), blue(this.color), alpha);
    ellipse(this.pos.x, this.pos.y, this.size);
  }

  static updateParticles() {
    for (let i = Particle.activeParticles.length - 1; i >= 0; i--) {
      Particle.activeParticles[i].update();
    }
  }

  static drawParticles() {
    noStroke();
    if (Scene3D.active) return;
    for (const particle of Particle.activeParticles) {
      if (isInView(particle.pos, particle.size)) {
        particle.draw();
      }
    }
  }

  static createThrustParticles(ship) {
    const basePos = p5.Vector.add(ship.pos, p5.Vector.fromAngle(ship.angle + PI, ship.size / 2));
    for (let i = 0; i < ship.particleCount; i++) {
      const particleAngle = ship.angle + PI + random(-0.2, 0.2);
      const particleVel = p5.Vector.fromAngle(particleAngle, random(1, 3));
      const particleColor = color(random(150, 190));
      Particle.create(basePos.copy(), particleVel, random(3, 7), random(20, 40), particleColor);
    }
  }
}
