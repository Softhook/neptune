// Something that shakes the ground without warning, or nearly. Kinds of quake differ in how they reshape
// the ground, and in what they damage
class GroundShaker {
  static PROBABILITY = 0.000025; // Of starting, each step
  static WARNING_TIME = 600; // 10 seconds at 60 fps
  static MAX_INTENSITY = 10;

  constructor(name) {
    this.name = name;
    this.cameraShake = createVector(0, 0);
    this.isShaking = false;
    this.intensity = 0;
    this.warningTimer = 0;
    this.duration = 0;
  }

  update() {
    if (this.warningTimer > 0) {
      this.warningTimer--;
      if (this.warningTimer === 0) this.start();
    }

    if (this.isShaking) {
      this.duration--;
      if (this.duration <= 0) this.isShaking = false;
      const shake = this.shakeIntensity();
      this.cameraShake.set(random(-shake, shake), random(-shake, shake));
    } else {
      this.cameraShake.set(0, 0);
    }

    if (!this.isShaking && this.warningTimer === 0 && random() < GroundShaker.PROBABILITY) this.startWarning();
  }

  startWarning() {
    this.warningTimer = GroundShaker.WARNING_TIME;
    announcer.speak(`${this.name} imminent!`, 0, 2);
  }

  start() {
    this.isShaking = true;
    this.duration = random(100, 400);
    this.intensity = random(1, GroundShaker.MAX_INTENSITY);
    soundManager.play('earthquake');
    this.damageSurfaceEntities();

    const passes = max(1, floor(this.intensity / 3));
    for (let pass = 0; pass < passes; pass++) this.reshapeGround();
    surfaceChanged();
    settleOnSurface();
  }

  // Moves every point of the ground at once. newHeight is given a point's height and its neighbours'
  moveGround(newHeight) {
    const heights = [];
    for (let i = 0; i < moonSurface.length - 1; i++) {
      heights[i] = newHeight(moonSurface[i].y, surfacePoint(i - 1).y, surfacePoint(i + 1).y);
    }
    heights.forEach((y, i) => (moonSurface[i].y = y));
  }

  damageSurfaceEntities() {
    const strength = this.intensity / GroundShaker.MAX_INTENSITY;
    for (const base of MoonBase.moonBases) base.health -= 50 * strength;
    for (const nest of Nest.nests) nest.health -= 2 * strength;
    for (const rig of DrillRig.rigs) rig.health -= 50 * strength;
    if (RescueMission.strandedAstronaut) RescueMission.strandedAstronaut.takeDamage(50 * strength);
  }

  // Builds up, then dies away
  shakeIntensity() {
    const progress = 1 - this.duration / 300;
    if (progress < 0.2) return this.intensity * (progress / 0.2);
    if (progress > 0.8) return this.intensity * (1 - (progress - 0.8) / 0.2);
    return this.intensity;
  }
}

// Wears the ground smoother
class EarthquakeManager extends GroundShaker {
  constructor() {
    super('Earthquake');
  }

  reshapeGround() {
    this.moveGround((y, before, after) => before * 0.15 + y * 0.7 + after * 0.15);
  }
}

// Makes the ground more jagged
class TectonicShiftManager extends GroundShaker {
  constructor() {
    super('Tectonic shift');
  }

  reshapeGround() {
    this.moveGround((y, before, after) => y + (y - (before + after) / 2) * 0.2);
  }

  damageSurfaceEntities() {
    super.damageSurfaceEntities();
    for (const fortress of AlienFortress.fortresses) fortress.health -= 2 * (this.intensity / GroundShaker.MAX_INTENSITY);
  }
}
