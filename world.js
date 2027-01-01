// The world is a loop: fly far enough in either direction and you come back to where you started.
//
// Positions are not limited to 0..worldWidth. The camera and ship can go round for ever, and once a
// step wrapWorld() moves everything else to whichever lap puts it nearest the camera. Code that
// draws, or compares things on screen, can therefore use plain x positions.
//
// When comparing two things that may be far apart, use wrapDx, worldDist or vectorTo, which measure
// the short way round. For a position that stays the same on every lap, use longitude.

// A horizontal distance, measured the short way round. Negative means to the left
function wrapDx(dx) {
  return dx - worldWidth * Math.round(dx / worldWidth);
}

// The copy of x nearest the middle of the screen
function wrapX(x) {
  return x - worldWidth * Math.round((x - cameraOffset - width / 2) / worldWidth);
}

// Where x is around the loop, from 0 up to worldWidth
function longitude(x) {
  return ((x % worldWidth) + worldWidth) % worldWidth;
}

function worldDist(a, b) {
  return Math.hypot(wrapDx(a.x - b.x), a.y - b.y);
}

function vectorTo(from, to) {
  return createVector(wrapDx(to.x - from.x), to.y - from.y);
}

// --- The ground ---
// moonSurface holds evenly spaced points from 0 to worldWidth. Its last point is the first one again,
// so their heights must always match.

const surfaceStep = () => worldWidth / (moonSurface.length - 1);

// Any whole number is a valid index: it carries on round the loop
function surfacePoint(index) {
  const count = moonSurface.length - 1;
  return moonSurface[((index % count) + count) % count];
}

// Call after changing any heights
function surfaceChanged() {
  moonSurface[moonSurface.length - 1].y = moonSurface[0].y;
  clearTerrainCache();
}

// Eases the last stretch of ground to the height it starts from, so that the ends meet
function joinSurfaceEnds() {
  const last = moonSurface.length - 1, stretch = Math.min(40, last);
  const gap = moonSurface[0].y - moonSurface[last].y;
  for (let i = 1; i <= stretch; i++) {
    const point = moonSurface[last - stretch + i];
    point.y = constrain(point.y + gap * i / stretch, 0, height);
  }
  surfaceChanged();
}

// Changes the ground within reach of x. newHeight is given each point and its distance from x
function reshapeSurface(x, reach, newHeight) {
  const step = surfaceStep(), first = Math.ceil((x - reach) / step), last = Math.floor((x + reach) / step);
  for (let i = first; i <= last; i++) {
    const point = surfacePoint(i);
    point.y = newHeight(point, Math.abs(i * step - x), i - first, last - first + 1);
  }
  return { first, last };
}

// A bowl-shaped dent, with its rim blended into the ground around it
function digCrater(x, craterWidth, depth, smoothingRange) {
  const reach = craterWidth / 2;
  const { first, last } = reshapeSurface(x, reach, (point, away) =>
    min(point.y + depth * max(0, 1 - away / reach) * sin(away / reach * PI), height));
  for (let i = 0; i < smoothingRange; i++) {
    const left = first - smoothingRange + i, right = last + 1 + i, weight = i / smoothingRange;
    surfacePoint(left).y = lerp(surfacePoint(left).y, surfacePoint(left + 1).y, weight);
    surfacePoint(right).y = lerp(surfacePoint(right).y, surfacePoint(right - 1).y, 1 - weight);
  }
  surfaceChanged();
}

function touchesSurface(pos, radius) {
  const step = surfaceStep(), last = Math.floor((pos.x + radius) / step);
  for (let i = Math.floor((pos.x - radius) / step); i <= last; i++) {
    const start = { x: i * step, y: surfacePoint(i).y }, end = { x: (i + 1) * step, y: surfacePoint(i + 1).y };
    if (distToSegmentSq(pos, start, end) < radius * radius) return true;
  }
  return false;
}

// --- Keeping everything near the camera ---
function wrapWorld() {
  const wrapAll = items => {
    for (const item of items) if (item) item.pos.x = wrapX(item.pos.x);
  };
  // For things made of several points, which must all move together
  const wrapGroup = (x, points) => {
    const shift = wrapX(x) - x;
    if (shift) for (const point of points) point.x += shift;
  };
  const bases = MoonBase.moonBases, positionOf = item => item.pos;

  wrapAll([ship, astronaut, pod, activeMissile, activeDrone]);
  wrapAll([RescueMission.strandedAstronaut, AlienArtifactMission.artifact]);
  for (const items of [
    Alien.aliens, Hunter.hunters, Zapper.zappers, Destroyer.destroyers, Nest.nests, AlienFortress.fortresses,
    AlienPlant.plants, bases, bases.map(base => base.drone), turrets, Shield.shields, DrillRig.rigs,
    WalkerRobot.walkers, Wingman.wingmen, RuinedBase.ruinedBases, RuinedShip.ruinedShips,
    Bullet.activeObjects, bombs, explosions, Particle.activeParticles, Meteor.meteors, DiamondRain.diamonds,
    SupplyRunMission.supplies, ArtifactRecoveryMission.artifacts, MapLabel.labels,
    methaneBlizzard.particles, heliumBlizzard.particles, rainbowrain.threads, lightningStorm.sparks
  ]) wrapAll(items);

  for (const point of [...AlienPlant.clusterCenters, ...quantumStorm.vortexPoints, ...lightningStorm.scorchMarks]) {
    point.x = wrapX(point.x);
  }
  if (quantumStorm.isActive) wrapAll(quantumStorm.quantumParticles);
  if (magneticStorm.isActive) {
    for (const particle of magneticStorm.particles) wrapGroup(particle.pos.x, [particle.pos, particle.prevPos]);
  }

  for (const worm of AlienWorm.worms) wrapGroup(worm.segments[0].pos.x, worm.segments.map(positionOf));
  for (const boss of [alienQueen, alienKing]) {
    if (boss) wrapGroup(boss.pos.x, [boss.pos, ...boss.corners.map(positionOf)]);
  }
  for (const bolt of lightningStorm.lightningBolts) {
    wrapGroup(bolt.points[0].x, [...bolt.points, ...bolt.branches.flatMap(branch => branch.points)]);
  }
  for (const balloon of bases.flatMap(base => base.balloons)) {
    const shift = wrapX(balloon.anchorX) - balloon.anchorX;
    balloon.anchorX += shift;
    balloon.pos.x += shift;
  }
  for (const reed of WindReed.reeds) {
    const x = wrapX(reed.pos.x);
    if (x === reed.pos.x) continue;
    reed.pos.x = x;
    reed._geometryFrame = -1; // Its stem has to be built again in the new place
  }
}
