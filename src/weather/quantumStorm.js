class QuantumStorm {
  constructor() {
    this.quantumParticles = [];
    this.numParticles = 100;
    this.isActive = false;
    this.duration = 0;
    this.fadeDuration = 360;
    this.alpha = 0;
    this.stormProbability = 0.00001; // Halved from 0.00002
    this.vortexPoints = [];
    this.quantumRotation = 0;
    this.initializeParticles();
  }

  initializeParticles() {
    this.quantumParticles = [];
    for (let i = 0; i < this.numParticles; i++) {
      this.quantumParticles.push(new QuantumParticle(random(worldWidth), random(height), random(360)));
    }

    // Create 3 floating vortex points
    this.vortexPoints = [
      createVector(random(worldWidth), random(height)),
      createVector(random(worldWidth), random(height)),
      createVector(random(worldWidth), random(height))
    ];
  }

  activate() {
    this.isActive = true;
    this.duration = random(1000, 4000);
    this.alpha = 0;
    this.initializeParticles();
    soundManager.play('quantumRift');
    announcer.speak('Quantum Rift Detected!', 0, 2);
  }

  update() {
    if (!this.isActive && random() < this.stormProbability) {
      this.activate();
    }

    if (this.isActive) {
      this.duration--;
      this.quantumRotation += 0.02;

      // Update fade
      this.alpha = map(constrain(this.duration, 0, this.fadeDuration), 0, this.fadeDuration, 0, 255, true);

      // Move vortex points in random patterns
      this.vortexPoints.forEach(v => {
        v.add(p5.Vector.random2D().mult(0.5));
        v.y = constrain(v.y, 0, height);
      });

      // Update particles with quantum behavior
      this.quantumParticles.forEach(particle => {
        // Chance to teleport when near vortex points - use squared distance
        const teleportDistSq = 50 * 50;
        for (let i = 0; i < this.vortexPoints.length; i++) {
          const vortex = this.vortexPoints[i];
          const distSq = distanceSq(vortex, particle.pos);

          if (distSq < teleportDistSq && random() < 0.1) {
            particle.teleport();
            break; // Early exit after teleport
          }
        }

        particle.update(this.vortexPoints, this.quantumRotation);

        // Check if player's ship is near a particle and teleport
        if (this.isShipNearParticle(particle)) {
          this.teleportPlayerShip();
        }

        if (this.isAstronautNearParticle(particle)) {
          this.teleportAstronaut();
        }
      });

      if (this.duration <= 0) this.deactivate();
    }
  }

  draw() {
    if (this.isActive && !Scene3D.active) {
      push();
      blendMode(ADD);
      noFill();
      strokeWeight(1.5);

      // Pre-calculate triangle stroke color
      const triangleStrokeAlpha = this.alpha * 0.8;

      this.quantumParticles.forEach(particle => {
        if (isInView(particle.pos, particle.size)) {
          // Draw glowing triangle with rotation
          push();
          translate(particle.pos.x, particle.pos.y);
          rotate(particle.rotation);
          stroke(190, 100, 100, triangleStrokeAlpha);
          triangle(-particle.size, -particle.size, particle.size, -particle.size, 0, particle.size);
          pop();

          // Draw connection lines to vortices
          const maxDistSq = 150 * 150; // Pre-calculate squared distance for comparison
          for (let i = 0; i < this.vortexPoints.length; i++) {
            const vortex = this.vortexPoints[i];
            const distSq = distanceSq(vortex, particle.pos);

            if (distSq < maxDistSq) {
              const dist = Math.sqrt(distSq);
              stroke(280, 100, map(dist, 0, 150, 100, 30), this.alpha * 0.3);
              line(particle.pos.x, particle.pos.y, vortex.x, vortex.y);
            }
          }
        }
      });

      // Draw vortex effects - batch fill/noStroke outside loop
      fill(280, 100, 100, this.alpha * 0.2);
      noStroke();
      for (let i = 0; i < this.vortexPoints.length; i++) {
        const vortex = this.vortexPoints[i];
        ellipse(vortex.x, vortex.y, 30, 30);
      }

      pop();
    }
  }

  isShipNearParticle(particle) {
    // Check if the ship is near the particle - use squared distance
    const dx = wrapDx(ship.pos.x - particle.pos.x);
    const dy = ship.pos.y - particle.pos.y;
    return dx * dx + dy * dy < 2500; // 50 * 50
  }

  isAstronautNearParticle(particle) {
    // Check if the astronaut is near the particle - use squared distance
    const dx = wrapDx(astronaut.pos.x - particle.pos.x);
    const dy = astronaut.pos.y - particle.pos.y;
    return dx * dx + dy * dy < 2500; // 50 * 50
  }

  teleportPlayerShip() {
    // Teleport the ship to a random position in the upper third of the screen
    ship.pos.y = random(0, height / 3);
    ship.pos.x = random(worldWidth); // Random x position across the world width
  }

  teleportAstronaut() {
    // Teleport the astronaut to a random position in the upper third of the screen
    astronaut.pos.y = random(0, height / 3);
    astronaut.pos.x = random(worldWidth); // Random x position across the world width
  }

  deactivate() {
    this.isActive = false;
    announcer.speak('Quantum Rift stabilised', 0, 2);
  }
}

class QuantumParticle {
  constructor(x, y, rotation) {
    this.pos = createVector(x, y);
    this.rotation = rotation;
    this.size = random(2, 5);
    this.velocity = p5.Vector.random2D().mult(random(0.5, 2));
    this.trail = [];
  }

  teleport() {
    this.pos = createVector(random(worldWidth), random(height));
    this.trail = []; // Reset trail
  }

  update(vortexPoints) {
    this.trail.push(this.pos.copy());
    if (this.trail.length > 10) this.trail.shift();

    // Apply multiple vortex influences - optimize with squared distance check first
    const maxDistSq = 200 * 200;
    for (let i = 0; i < vortexPoints.length; i++) {
      const vortex = vortexPoints[i];
      const distSq = distanceSq(vortex, this.pos);

      if (distSq < maxDistSq) {
        const distance = Math.sqrt(distSq);
        const force = vectorTo(this.pos, vortex);
        force.setMag(map(distance, 0, 200, 2, 0.1));
        this.velocity.add(force);
      }
    }

    this.velocity.limit(3);
    this.pos.add(this.velocity);
    this.rotation += 0.1 + noise(this.pos.x * 0.01, this.pos.y * 0.01) * 0.3;

    if (this.pos.y < 0 || this.pos.y > height) this.velocity.y *= -1;
  }
}
