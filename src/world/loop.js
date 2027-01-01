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

// Cheaper than worldDist, for comparing distances with each other
function distanceSq(a, b) {
  const dx = wrapDx(a.x - b.x),
    dy = a.y - b.y;
  return dx * dx + dy * dy;
}

// Whether two points are closer together than reach
function isWithin(a, b, reach) {
  return distanceSq(a, b) < reach * reach;
}

// Whether two round things overlap. Their size is how wide they are
function overlaps(a, b) {
  return isWithin(a.pos, b.pos, (a.size + b.size) / 2);
}

// The thing nearest to pos, or null if none is closer than reach
function closestTo(pos, things, reach = Infinity) {
  let closest = null,
    closestSq = reach * reach;
  for (const thing of things) {
    const awaySq = distanceSq(pos, thing.pos);
    if (awaySq < closestSq) {
      closest = thing;
      closestSq = awaySq;
    }
  }
  return closest;
}

function vectorTo(from, to) {
  return createVector(wrapDx(to.x - from.x), to.y - from.y);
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
  const bases = MoonBase.moonBases,
    positionOf = item => item.pos;

  wrapAll([ship, astronaut, pod, activeMissile, activeDrone]);
  wrapAll([RescueMission.strandedAstronaut, AlienArtifactMission.artifact]);
  for (const items of [
    Alien.aliens,
    Hunter.hunters,
    Zapper.zappers,
    Destroyer.destroyers,
    Nest.nests,
    AlienFortress.fortresses,
    AlienPlant.plants,
    bases,
    bases.map(base => base.drone),
    turrets,
    Shield.shields,
    DrillRig.rigs,
    WalkerRobot.walkers,
    Wingman.wingmen,
    RuinedBase.ruinedBases,
    RuinedShip.ruinedShips,
    Bullet.activeObjects,
    bombs,
    explosions,
    Particle.activeParticles,
    Meteor.meteors,
    DiamondRain.diamonds,
    SupplyRunMission.supplies,
    ArtifactRecoveryMission.artifacts,
    MapLabel.labels,
    methaneBlizzard.particles,
    heliumBlizzard.particles,
    rainbowrain.threads,
    lightningStorm.sparks
  ])
    wrapAll(items);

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
