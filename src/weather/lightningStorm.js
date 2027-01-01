class LightningStorm {
  constructor() {
    this.isActive = false;
    this.isWarning = false;
    this.warningDuration = 600; // 10 seconds
    this.stormDuration = 1200; // 20 seconds
    this.alpha = 0;
    this.stormProbability = 0.00001; // Halved from 0.00002
    this.warningTimer = 0;
    this.stormTimer = 0;
    this.lightningBolts = []; // Main bolt objects
    this.maxBolts = 3; // Maximum simultaneous lightning bolts
    this.boltCooldown = 0;
    this.minBoltInterval = 5; // Minimum frames between bolts
    this.maxBoltInterval = 25; // Maximum frames between bolts
    this.flashAlpha = 0;
    this.flashDecay = 30; // How fast the screen flash fades
    // New effect containers
    this.sparks = []; // Small particle sparks at impact points
    this.scorchMarks = []; // Fading ground scorch marks
  }

  activate() {
    this.isWarning = true;
    this.warningTimer = this.warningDuration;
    this.isActive = false;
    this.alpha = 0;
    announcer.speak('Lightning Storm in 10 seconds! Warning your engines will be disabled', 0, 2);
  }

  update() {
    if (!this.isActive && !this.isWarning && random() < this.stormProbability) {
      this.activate();
    }

    if (this.isWarning) {
      this.warningTimer--;
      if (this.warningTimer <= 0) {
        this.startStorm();
      }
    }

    if (this.isActive) {
      this.stormTimer--;
      this.updateAlpha();

      // Update lightning bolts
      for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
        const bolt = this.lightningBolts[i];
        bolt.life--;
        // Update branch lifetimes
        for (let b = bolt.branches.length - 1; b >= 0; b--) {
          bolt.branches[b].life--;
          if (bolt.branches[b].life <= 0) {
            bolt.branches.splice(b, 1);
          }
        }
        if (bolt.life <= 0) {
          this.lightningBolts.splice(i, 1);
        }
      }

      // Create new lightning bolts
      if (this.boltCooldown <= 0 && this.lightningBolts.length < this.maxBolts) {
        this.createLightningBolt();
        this.boltCooldown = floor(random(this.minBoltInterval, this.maxBoltInterval));
        this.flashAlpha = 100; // Trigger screen flash
        // Lightning sound now handled conditionally inside createLightningBolt() only if bolt is on-screen
      }
      this.boltCooldown--;

      // Fade screen flash
      if (this.flashAlpha > 0) {
        this.flashAlpha = max(0, this.flashAlpha - this.flashDecay);
      }

      // Apply effects to ships and missiles
      this.disableThrust();

      if (this.stormTimer <= 0) {
        this.deactivate();
      }
    }
  }

  startStorm() {
    this.isWarning = false;
    this.isActive = true;
    this.stormTimer = this.stormDuration;
    this.lightningBolts = [];
    this.boltCooldown = 10; // Start quickly
    // Lock all ship and wingman engines
    Ship.enginesLocked = true;

    // Auto-deploy player ship parachute
    if (!ship.isLanded && ship.hasParachute && !ship.parachuteDeployed) {
      ship.parachuteDeployed = true;
    }

    announcer.speak('Lightning Storm! All engines disabled!', 0, 2);
  }

  updateAlpha() {
    const fadeDuration = 60;
    if (this.stormTimer > this.stormDuration - fadeDuration) {
      this.alpha = map(this.stormDuration - this.stormTimer, 0, fadeDuration, 0, 150);
    } else if (this.stormTimer < fadeDuration) {
      this.alpha = map(this.stormTimer, 0, fadeDuration, 0, 150);
    } else {
      this.alpha = 150;
    }
  }

  createLightningBolt() {
    // Core bolt start/end
    const startX = wrapX(random(worldWidth));
    const startY = 0;
    const endX = startX + random(-80, 80);
    // Find surface height at endX so bolt always reaches ground
    const surfaceY = getCachedSurfaceYAtX(endX);
    // Slight offset above ground for visual separation
    const endY = surfaceY - random(2, 6);

    const bolt = this.generateFractalBolt(startX, startY, endX, endY);
    // Ensure final point is at (or just above) ground after subdivision jitter
    bolt.points[bolt.points.length - 1].y = getCachedSurfaceYAtX(bolt.points[bolt.points.length - 1].x) - 1;
    this.lightningBolts.push(bolt);
    this.createImpactEffects(bolt);

    // Play sound only if any part of the bolt is within current camera view
    {
      const visible = bolt.points.some(p => p.x >= viewLeft && p.x <= viewRight && p.y >= 0 && p.y <= height);
      if (visible) {
        soundManager.play('lightning');
      }
    }
  }

  // --- Fractal Bolt Generation (midpoint displacement + branching) ---
  generateFractalBolt(x1, y1, x2, y2) {
    const basePoints = [createVector(x1, y1), createVector(x2, y2)];
    this.subdivideBolt(basePoints, 80, 0.55, 6); // displacement, roughness, min segment length

    // Build branches off random main path points
    const branches = [];
    const branchCount = floor(random(1, 4));
    for (let i = 0; i < branchCount; i++) {
      const idx = floor(random(2, basePoints.length - 2));
      const anchor = basePoints[idx];
      const branchEnd = p5.Vector.add(anchor, createVector(random(-120, 120), random(40, 180)));
      const bPoints = [anchor.copy(), branchEnd];
      this.subdivideBolt(bPoints, 40, 0.6, 8);
      branches.push({
        points: bPoints,
        life: 10,
        maxLife: 10
      });
    }

    return {
      points: basePoints,
      branches: branches,
      life: 18,
      maxLife: 18,
      thickness: random(2.2, 3.8),
      pulsePhase: random(TWO_PI)
    };
  }

  subdivideBolt(points, displacement, roughness, minSeg) {
    // Recursive midpoint displacement for natural lightning
    for (let i = points.length - 1; i > 0; i--) {
      const a = points[i - 1];
      const b = points[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < minSeg * minSeg) continue; // segment small enough
      const mid = createVector((a.x + b.x) / 2, (a.y + b.y) / 2);
      // Perpendicular jitter
      const perp = createVector(-dy, dx).setMag(random(-displacement, displacement));
      mid.add(perp);
      points.splice(i, 0, mid);
    }
    displacement *= roughness;
    if (displacement > 3) {
      this.subdivideBolt(points, displacement, roughness, minSeg);
    }
  }

  createImpactEffects(bolt) {
    // Determine end point (last point of main bolt)
    const end = bolt.points[bolt.points.length - 1];
    // Re-snap defensively
    end.y = getCachedSurfaceYAtX(end.x) - 1;
    // (Sound handled in createLightningBolt when bolt confirmed visible)
    // Sparks
    const sparkCount = floor(random(4, 10));
    for (let i = 0; i < sparkCount; i++) {
      this.sparks.push({
        pos: end.copy(),
        vel: p5.Vector.random2D()
          .mult(random(1, 3))
          .add(createVector(0, random(0.5, 2))),
        life: random(15, 35),
        maxLife: 0, // Will set after
        hue: random(190, 230)
      });
      this.sparks[this.sparks.length - 1].maxLife = this.sparks[this.sparks.length - 1].life;
    }
    // Scorch mark
    this.scorchMarks.push({
      x: end.x,
      y: getCachedSurfaceYAtX(end.x),
      alpha: 180,
      size: random(18, 40)
    });

    // Apply destruction at strike location
    this.applyStrikeDestruction(end.x, end.y);
  }

  applyStrikeDestruction(x, y) {
    // Three damage zones for realistic lightning strike
    const lethalRadius = 25; // Instant death zone (direct strike)
    const severeRadius = 50; // Severe damage zone (close proximity)
    const moderateRadius = 75; // Moderate damage zone (shock wave)

    const lethalRadiusSq = lethalRadius * lethalRadius;
    const severeRadiusSq = severeRadius * severeRadius;
    const moderateRadiusSq = moderateRadius * moderateRadius;

    // Helper to calculate damage based on distance
    const getDamageMultiplier = (px, py) => {
      const dx = wrapDx(px - x);
      const dy = py - y;
      const distSq = dx * dx + dy * dy;

      if (distSq <= lethalRadiusSq) return 1.0; // 100% damage (lethal)
      if (distSq <= severeRadiusSq) return 0.7; // 70% damage (severe)
      if (distSq <= moderateRadiusSq) return 0.3; // 30% damage (moderate)
      return 0; // No damage
    };

    // Ship (only if landed and near surface endpoint)
    if (ship && ship.isLanded) {
      const damageMultiplier = getDamageMultiplier(ship.pos.x, ship.pos.y + ship.size / 2);
      if (damageMultiplier > 0) {
        energy -= Math.floor(1500 * damageMultiplier); // Scaled energy damage
        soundManager.play('shipHit');
      }
    }

    // Astronaut (walking mode)
    if (isWalking && astronaut) {
      const damageMultiplier = getDamageMultiplier(astronaut.pos.x, astronaut.pos.y + astronaut.size / 2);
      if (damageMultiplier > 0) {
        energy -= Math.floor(1000 * damageMultiplier); // Scaled energy damage
      }
    }

    // Pod (if present at strike)
    if (pod && !pod.pickedUpByShip && !pod.pickedUpByAstronaut) {
      const damageMultiplier = getDamageMultiplier(pod.pos.x, pod.pos.y);
      if (damageMultiplier > 0) {
        explosions.push(new Explosion(createVector(pod.pos.x, pod.pos.y), 40, color(255, 255, 255), color(120, 120, 255)));
        pod.podDropOff(createVector(pod.pos.x, pod.pos.y - 30)); // minor displacement
      }
    }

    // Moon bases
    for (let i = MoonBase.moonBases.length - 1; i >= 0; i--) {
      const base = MoonBase.moonBases[i];
      // base.pos.x is now already at center
      const bx = base.pos.x;
      const by = base.pos.y + base.height / 2;
      const damageMultiplier = getDamageMultiplier(bx, by);
      if (damageMultiplier > 0) {
        base.health -= Math.floor(300 * damageMultiplier); // Scaled damage (increased from 200)
        if (base.health <= 0) {
          explosions.push(new Explosion(createVector(bx, by), 80, color(255, 255, 255), color(180, 180, 255)));
          MoonBase.moonBases.splice(i, 1);
        }
      }
    }

    // Turrets
    for (let i = turrets.length - 1; i >= 0; i--) {
      const t = turrets[i];
      const damageMultiplier = getDamageMultiplier(t.pos.x, t.pos.y);
      if (damageMultiplier > 0) {
        t.health -= Math.floor(t.health * damageMultiplier); // Proportional damage
        if (t.health <= 0) {
          explosions.push(new Explosion(t.pos.copy(), 50, color(255, 255, 255), color(150, 150, 255)));
          turrets.splice(i, 1);
        }
      }
    }

    // Drill Rigs
    for (let i = DrillRig.rigs.length - 1; i >= 0; i--) {
      const rig = DrillRig.rigs[i];
      const damageMultiplier = getDamageMultiplier(rig.pos.x, rig.pos.y);
      if (damageMultiplier > 0) {
        rig.health -= Math.floor(rig.health * damageMultiplier); // Proportional damage
        if (rig.health <= 0) {
          explosions.push(new Explosion(rig.pos.copy(), 50, color(255, 255, 255), color(150, 150, 255)));
          DrillRig.rigs.splice(i, 1);
        }
      }
    }

    // Walkers
    for (let i = WalkerRobot.walkers.length - 1; i >= 0; i--) {
      const walker = WalkerRobot.walkers[i];
      const damageMultiplier = getDamageMultiplier(walker.pos.x, walker.pos.y);
      if (damageMultiplier > 0) {
        walker.health -= Math.floor(walker.health * damageMultiplier); // Proportional damage
        if (walker.health <= 0) {
          explosions.push(new Explosion(walker.pos.copy(), 40, color(255, 255, 255), color(120, 120, 255)));
          WalkerRobot.walkers.splice(i, 1);
        }
      }
    }

    // Aliens (and special alien types) - apply tiered damage
    const damageAlienArray = arr => {
      for (let i = arr.length - 1; i >= 0; i--) {
        const a = arr[i];
        const damageMultiplier = getDamageMultiplier(a.pos.x, a.pos.y);
        if (damageMultiplier > 0) {
          a.health -= Math.floor((a.health || 100) * damageMultiplier); // Proportional damage
          if (a.health <= 0) {
            explosions.push(new Explosion(a.pos.copy(), a.size || 30, color(255, 255, 255), color(150, 150, 255)));
            soundManager.play('alienDestruction');
            arr.splice(i, 1);
          }
        }
      }
    };
    damageAlienArray(Alien.aliens);
    damageAlienArray(Hunter.hunters);
    damageAlienArray(Zapper.zappers);
    damageAlienArray(Destroyer.destroyers);

    // Plants
    for (let i = AlienPlant.plants.length - 1; i >= 0; i--) {
      const plant = AlienPlant.plants[i];
      const damageMultiplier = getDamageMultiplier(plant.pos.x, plant.pos.y);
      if (damageMultiplier > 0) {
        explosions.push(new Explosion(plant.pos.copy(), plant.size || 30, color(255, 255, 255), color(150, 150, 255)));
        AlienPlant.destroyPlant(i);
      }
    }

    // Nests
    for (let i = Nest.nests.length - 1; i >= 0; i--) {
      const nest = Nest.nests[i];
      const damageMultiplier = getDamageMultiplier(nest.pos.x, nest.pos.y);
      if (damageMultiplier > 0) {
        nest.health -= Math.floor((nest.health || 100) * damageMultiplier); // Proportional damage
        if (nest.health <= 0) {
          explosions.push(new Explosion(nest.pos.copy(), nest.size || 40, color(255, 255, 255), color(150, 150, 255)));
          Nest.nests.splice(i, 1);
        }
      }
    }

    // Fortresses
    for (let i = AlienFortress.fortresses.length - 1; i >= 0; i--) {
      const fort = AlienFortress.fortresses[i];
      const damageMultiplier = getDamageMultiplier(fort.pos.x, fort.pos.y);
      if (damageMultiplier > 0) {
        fort.health -= Math.floor((fort.health || 100) * damageMultiplier); // Proportional damage
        if (fort.health <= 0) {
          explosions.push(new Explosion(fort.pos.copy(), fort.size || 60, color(255, 255, 255), color(150, 150, 255)));
          AlienFortress.fortresses.splice(i, 1);
        }
      }
    }

    // AlienWorms - check each segment
    for (let i = AlienWorm.worms.length - 1; i >= 0; i--) {
      const worm = AlienWorm.worms[i];
      let maxDamageMultiplier = 0;
      for (const segment of worm.segments) {
        const damageMultiplier = getDamageMultiplier(segment.pos.x, segment.pos.y);
        maxDamageMultiplier = Math.max(maxDamageMultiplier, damageMultiplier);
      }
      if (maxDamageMultiplier > 0) {
        worm.health -= Math.floor((worm.health || 100) * maxDamageMultiplier);
        if (worm.health <= 0 && worm.takeDamage) {
          worm.takeDamage(worm.health); // Trigger worm death
        }
      }
    }

    // Shields - damage or destroy
    for (let i = Shield.shields.length - 1; i >= 0; i--) {
      const shield = Shield.shields[i];
      const damageMultiplier = getDamageMultiplier(shield.pos.x, shield.pos.y);
      if (damageMultiplier > 0) {
        shield.health -= Math.floor(100 * damageMultiplier); // Heavy damage to shields
        if (shield.health <= 0) {
          Shield.shields.splice(i, 1);
        }
      }
    }

    // Wingmen - player units are affected
    for (let i = Wingman.wingmen.length - 1; i >= 0; i--) {
      const wingman = Wingman.wingmen[i];
      const damageMultiplier = getDamageMultiplier(wingman.pos.x, wingman.pos.y);
      if (damageMultiplier > 0) {
        wingman.health -= Math.floor((wingman.health || 100) * damageMultiplier);
        if (wingman.health <= 0) {
          explosions.push(new Explosion(wingman.pos.copy(), wingman.size || 30, color(255, 255, 255), color(150, 150, 255)));
          Wingman.wingmen.splice(i, 1);
        }
      }
    }

    // Boss entities - AlienQueen
    if (alienQueen) {
      const damageMultiplier = getDamageMultiplier(alienQueen.pos.x, alienQueen.pos.y);
      if (damageMultiplier > 0) {
        const damage = Math.floor(500 * damageMultiplier); // Heavy damage to boss
        if (alienQueen.takeDamage) {
          alienQueen.takeDamage(damage);
        }
      }
    }

    // Boss entities - AlienKing
    if (alienKing) {
      const damageMultiplier = getDamageMultiplier(alienKing.pos.x, alienKing.pos.y);
      if (damageMultiplier > 0) {
        const damage = Math.floor(500 * damageMultiplier); // Heavy damage to boss
        if (alienKing.takeDamage) {
          alienKing.takeDamage(damage);
        }
      }
    }
  }

  draw() {
    if (Scene3D.active) return;
    if (this.isWarning || this.isActive) {
      this.drawBackgroundTint();
    }

    if (this.isActive) {
      this.drawScreenFlash();
      this.drawLightningBolts();
    }
  }

  drawBackgroundTint() {
    fill(50, 50, 100, this.alpha * 0.4);
    rect(viewLeft - 50, 0, width + 100, height);
  }

  drawScreenFlash() {
    if (this.flashAlpha > 0) {
      fill(255, 255, 255, this.flashAlpha);
      rect(viewLeft - 50, 0, width + 100, height);
    }
  }

  drawLightningBolts() {
    push();
    // Additive blending for glow layering
    blendMode(ADD);
    strokeJoin(ROUND);
    strokeCap(ROUND);

    for (const bolt of this.lightningBolts) {
      const lifeT = bolt.life / bolt.maxLife;
      const pulse = (sin(gameFrame * 0.5 + bolt.pulsePhase) * 0.5 + 0.5) * 0.4 + 0.6; // 0.6 - 1.0
      const coreAlpha = 255 * lifeT;
      const glowAlpha = 120 * lifeT * pulse;

      // Translucent tapered ribbon fill (before strokes) to bring back earlier look without harsh polygon
      this.drawBoltRibbon(bolt.points, glowAlpha * 0.22, bolt.thickness, pulse);

      // Outer glow pass
      stroke(180, 200, 255, glowAlpha * 0.35);
      strokeWeight(bolt.thickness * 4.5);
      this.drawBoltPolyline(bolt.points);
      bolt.branches.forEach(br => {
        const t = br.life / br.maxLife;
        stroke(170, 200, 255, glowAlpha * 0.25 * t);
        strokeWeight(bolt.thickness * 2.8);
        this.drawBoltPolyline(br.points);
      });

      // Middle glow
      stroke(200, 230, 255, glowAlpha * 0.6);
      strokeWeight(bolt.thickness * 2.2);
      this.drawBoltPolyline(bolt.points);
      bolt.branches.forEach(br => {
        const t = br.life / br.maxLife;
        stroke(200, 230, 255, glowAlpha * 0.5 * t);
        strokeWeight(bolt.thickness * 1.4);
        this.drawBoltPolyline(br.points);
      });

      // Core
      stroke(255, 255, 255, coreAlpha);
      strokeWeight(bolt.thickness);
      this.drawBoltPolyline(bolt.points);
      bolt.branches.forEach(br => {
        const t = br.life / br.maxLife;
        stroke(255, 255, 255, coreAlpha * 0.7 * t);
        strokeWeight(bolt.thickness * 0.6);
        this.drawBoltPolyline(br.points);
      });
    }

    // Sparks (after main bolts to merge glow nicely)
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      const t = s.life / s.maxLife;
      push();
      colorMode(HSB, 360, 255, 255, 255);
      fill(s.hue, 200, 255, 255 * t);
      noStroke();
      ellipse(s.pos.x, s.pos.y, 3 + (1 - t) * 3);
      pop();
    }

    blendMode(BLEND);
    pop();

    // Draw scorch marks (below additive layer, simple dark ellipses)
    push();
    noStroke();
    for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
      const m = this.scorchMarks[i];
      fill(50, 50, 60, m.alpha);
      ellipse(m.x, m.y, m.size, m.size * 0.5);
    }
    pop();
  }

  // Runs every simulation step (update() only runs every second one)
  updateEffects() {
    if (!this.isActive) return;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.pos.add(s.vel);
      s.vel.mult(0.95);
      s.life--;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }
    for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
      const m = this.scorchMarks[i];
      m.alpha -= 2;
      if (m.alpha <= 0) this.scorchMarks.splice(i, 1);
    }
  }

  drawBoltPolyline(points) {
    // Draw as individual line segments (no fill) to avoid accidental polygon fills
    noFill();
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      // jitter only applied to interior points when computing their displayed position
      const jxA = i > 0 && i < points.length - 1 ? this._jitter(a.x, a.y).x : a.x;
      const jyA = i > 0 && i < points.length - 1 ? this._jitter(a.x, a.y).y : a.y;
      const jxB = i + 1 > 0 && i + 1 < points.length - 1 ? this._jitter(b.x, b.y).x : b.x;
      const jyB = i + 1 > 0 && i + 1 < points.length - 1 ? this._jitter(b.x, b.y).y : b.y;
      line(jxA, jyA, jxB, jyB);
    }
  }

  _jitter(x, y) {
    const n = noise(x * 0.02, y * 0.02, gameFrame * 0.1);
    const angle = n * TWO_PI;
    const mag = 0.6;
    return createVector(x + cos(angle) * mag, y + sin(angle) * mag);
  }

  drawBoltRibbon(points, alpha, baseThickness, pulse) {
    if (points.length < 2) return;
    // Draw a tapered quad strip using two offset polylines; no closing back to start
    noStroke();
    const maxWidth = baseThickness * 3.2 * pulse;
    beginShape(TRIANGLE_STRIP);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      // Normalized position along bolt
      const t = i / (points.length - 1);
      // Taper: wider near middle, narrower at ends (bell curve)
      const bell = sin(t * PI); // 0 -> 1 -> 0
      const width = maxWidth * bell;
      // Direction vector (forward)
      let dir;
      if (i === points.length - 1) {
        dir = p5.Vector.sub(points[i], points[i - 1]);
      } else {
        dir = p5.Vector.sub(points[i + 1], points[i]);
      }
      dir.normalize();
      // Perp
      const perp = createVector(-dir.y, dir.x).mult(width * 0.5);
      // Mild jitter so sides are organic
      const jitter = this._jitter(p.x, p.y);
      const jx = jitter.x - p.x;
      const jy = jitter.y - p.y;
      // Color shift slightly by t for subtle gradient
      const edgeAlpha = alpha * (0.6 + 0.4 * bell);
      fill(190 + 30 * (1 - bell), 210, 255, edgeAlpha); // HSB-like assumption; p5 in RGB so values approximate bluish tint
      vertex(p.x + perp.x + jx * 0.3, p.y + perp.y + jy * 0.3);
      vertex(p.x - perp.x + jx * 0.3, p.y - perp.y + jy * 0.3);
    }
    endShape();
  }

  disableThrust() {
    // Disable player ship thrust
    ship.isThrusting = false;
    // Light damping to prevent indefinite upward drift if already moving
    ship.vel.y *= 0.995;

    // Disable all wingmen thrust
    for (const wingman of Wingman.wingmen) {
      wingman.isThrusting = false;
      wingman.vel.y *= 0.995;
    }

    // Disable cruise missile thrust (if active)
    if (activeMissile && activeMissile.active) {
      activeMissile.fuel = max(0, activeMissile.fuel - 5); // Rapidly drain fuel
    }
  }

  deactivate() {
    this.isActive = false;
    this.lightningBolts = [];
    // Unlock engines when storm ends
    Ship.enginesLocked = false;
    announcer.speak('Lightning Storm has passed.', 0, 2);
  }
}
