const MOON_SURFACE_DAY = [0, 0, 255];
const MOON_SURFACE_NIGHT = [0, 0, 50];

const SURFACE_STEP = 5; // Distance between the points of new ground
const CUT_FACE = 55;
const STEEPEST = 2.2; // Loose rock slides down anything steeper, so there are never needles or slots

function generateMoonSurface() {
  looseRock = [];
  caveChanges.push({ first: 0, last: Math.round(worldWidth / SURFACE_STEP) - 1 });
  placeLandmarks();
  const count = Math.round(worldWidth / SURFACE_STEP),
    craters = oldCraters().filter(({ x, reach }) => [-1.7, 0, 1.7].every(part => !landmarkAt(x + part * reach))),
    blend = 700; // Over this distance the end of the lap turns into its start
  const lap = (shape, x, calm) => (x < blend ? lerp(shape(x + worldWidth, calm), shape(x, calm), smoothly(x / blend)) : shape(x, calm));
  const steepest = [];
  const heights = Array.from({ length: count }, (_, i) => {
    const x = i * SURFACE_STEP,
      calm = calmness(x),
      landmark = landmarkAt(x);
    let y = lap(landform, x, calm),
      rock = lap(roughness, x, calm);
    y = lerp(y, Math.min(y, SEA_SHORE), nearSea(x));
    steepest[i] = 0.75 + 0.6 * lap(hardness, x);
    if (landmark) {
      const { kind } = landmark,
        bent = landmark.across + lap(bends, x) * (1 - landmark.across ** 2), // Or both sides would match
        strength = landmarkStrength(landmark.across);
      y = lerp(y, LANDMARKS[kind].shape(bent, y), strength);
      rock *= lerp(1, ROUGHNESS[kind] ?? 1, strength);
      steepest[i] = lerp(steepest[i], CLIFFS[kind] ?? steepest[i], strength);
    }
    return y + rock + craters.reduce((sum, crater) => sum + craterShape(Math.abs(wrapDx(x - crater.x)) / crater.reach) * crater.depth, 0);
  });
  moonSurface = weathered(heights, steepest).map((y, i) => createVector(i * SURFACE_STEP, constrain(y, height * 0.42, height - 30)));
  moonSurface.push(createVector(worldWidth, moonSurface[0].y));
  surfaceChanged();
}

// Ages of frost and wind. Rock falls from whatever is too steep and piles up at its foot, and edges wear round
function weathered(heights, steepest) {
  const count = heights.length,
    y = [...heights];
  for (let round = 0; round < 250; round++) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count,
        drop = y[next] - y[i],
        loose = Math.abs(drop) - steepest[i] * SURFACE_STEP;
      if (loose <= 0) continue;
      y[i] += (Math.sign(drop) * loose) / 3;
      y[next] -= (Math.sign(drop) * loose) / 3;
    }
  }
  return y.map((here, i) => {
    const at = k => y[(i + k + count) % count];
    return (at(-2) + at(2) + 2 * (at(-1) + at(1)) + 3 * here) / 9;
  });
}

const smoothly = t => t * t * (3 - 2 * t);

// From 0 for plains to 1 for mountains
const wildness = x => smoothly(constrain(map(noise(x * 0.0011 + 500), 0.36, 0.62, 0, 1), 0, 1));

// The height of ordinary country, where plains, rolling hills and mountains run into each other.
// calm is from 0 to 1, where there are no mountains
function landform(x, calm) {
  const wild = wildness(x) * (1 - calm);
  const rolling = (noise(x * 0.0019) - 0.5) * 230;
  const ridge = 1 - Math.hypot(noise(x * 0.002 + 1000) * 2 - 1, 0.1); // Nearly 1 along the tops of the mountains
  const tall = 110 + 260 * noise(x * 0.0016 + 4000);
  return height * 0.755 + rolling * (0.5 + 0.5 * wild) - wild * (ridge ** 3 * tall - 70);
}

// The bumps on it. The wilder the country, the rougher the rock
function roughness(x, calm) {
  const wild = wildness(x) * (1 - calm * 0.6);
  return (noise(x * 0.014 + 2000) - 0.5) * (20 + 48 * wild) + (noise(x * 0.06 + 3000) - 0.5) * (5 + 10 * wild);
}

// How steep the rock can stand, from about 0 to 1
const hardness = x => noise(x * 0.008 + 6000);

// How far the outlines of landmarks are pushed out of shape
const bends = x => (noise(x * 0.005 + 5000) - 0.5) * 0.24 + (noise(x * 0.022 + 7000) - 0.5) * 0.05;

function oldCraters() {
  return Array.from({ length: Math.round(worldWidth / 900) }, () => {
    const reach = random(45, 150);
    return { x: random(worldWidth), reach, depth: reach * random(0.22, 0.4) };
  });
}

// How deep a crater is, from 1 in the middle to 0 outside. Below 0 is the rim thrown up around it.
// away is 1 at the edge of the bowl
function craterShape(away) {
  if (away < 1) return Math.cos((away * PI) / 2) ** 2 - 0.16 * away ** 4;
  return away < 1.7 ? -0.16 * (1 - smoothly((away - 1) / 0.7)) : 0;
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

const HIGHEST_GROUND = 150; // Leaves room to fly over

// Call after changing any heights
function surfaceChanged() {
  // Diamonds and tectonic shifts would in time wall the sky off, or sink the ground out of sight
  for (const point of moonSurface) point.y = constrain(point.y, HIGHEST_GROUND, height);
  slideLooseRock();
  moonSurface.forEach(tidyRock);
  findCaveMouths();
  moonSurface[moonSurface.length - 1].y = moonSurface[0].y;
  findShores();
  clearTerrainCache();
}

// Lowers whatever stands too steeply above the ground beside it
function slideLooseRock() {
  const count = moonSurface.length - 1,
    drop = STEEPEST * surfaceStep();
  for (const way of [1, -1]) {
    for (let n = 0; n < count * 2; n++) { // Twice round, as a slide can carry on past the seam
      const i = way * n,
        point = surfacePoint(i);
      const beside = surfacePoint(i - way);
      if (isAnyHollow(point) && point.hollows[0].roof < beside.y - 3) {
        // It hangs over the way into a cave, so it is the edge of the rock itself that can't be too thick
        point.y = Math.max(point.y, point.hollows[0].roof - 30);
        continue;
      }
      // A face that has just been cut can stand upright, if it isn't too high
      point.y = Math.max(point.y, beside.y - (point.isCut || beside.isCut ? CUT_FACE : drop));
    }
  }
}

// Older saves have coarser ground, covered in needles. This takes them off, and keeps the hills
function weatherOldSurface() {
  const old = moonSurface.slice(0, -1).map(point => point.y),
    count = Math.round(worldWidth / SURFACE_STEP);
  const around = (list, i, reach) => Array.from({ length: reach * 2 + 1 }, (_, k) => list[(i + k - reach + list.length) % list.length]);
  const median = old.map((_, i) => around(old, i, 7).sort((a, b) => a - b)[7]);
  const eased = median.map((_, i) => around(median, i, 3).reduce((sum, y) => sum + y, 0) / 7);
  moonSurface = Array.from({ length: count + 1 }, (_, i) => {
    const along = (i * old.length) / count,
      k = Math.floor(along);
    return createVector(i * SURFACE_STEP, lerp(eased[k % old.length], eased[(k + 1) % old.length], along - k));
  });
  surfaceChanged();
}

// Eases the last stretch of ground to the height it starts from, so that the ends meet
function joinSurfaceEnds() {
  const last = moonSurface.length - 1,
    stretch = Math.min(40, last);
  const gap = moonSurface[0].y - moonSurface[last].y;
  for (let i = 1; i <= stretch; i++) {
    const point = moonSurface[last - stretch + i];
    point.y = constrain(point.y + (gap * i) / stretch, 0, height);
  }
  surfaceChanged();
}

// Changes the ground within reach of x. newHeight is given each point and its distance from x
function reshapeSurface(x, reach, newHeight) {
  const step = surfaceStep(),
    first = Math.ceil((x - reach) / step),
    last = Math.floor((x + reach) / step);
  for (let i = first; i <= last; i++) {
    const point = surfacePoint(i);
    point.y = newHeight(point, Math.abs(i * step - x), i - first, last - first + 1);
  }
  return { first, last };
}

// A bowl-shaped dent in the top of the ground, with a low rim around it
function digCrater(x, craterWidth, depth) {
  const reach = craterWidth / 2;
  const { first, last } = reshapeSurface(x, reach * 1.7, (point, away) => {
    point.isCut = false;
    return min(point.y + depth * 0.65 * craterShape(away / reach), height);
  });
  looseRock.push({ first, last }); // It may have been holding something up
  caveChanges.push({ first, last });
  surfaceChanged();
}

// Puts everything that stands on the ground back onto it. Call after the ground has moved
function settleOnSurface() {
  const surfaceAt = x => min(getSurfaceYAtX(x), height);
  const settle = (items, heightOf = item => item.size / 2) => {
    for (const item of items) item.pos.y = min(groundUnder(item.pos), height) - heightOf(item);
  };
  const onTheGround = item => !item.isAnchoredToReed; // The others follow the tip of their reed

  settle(MoonBase.moonBases, base => base.height);
  settle(Nest.nests.filter(onTheGround));
  settle(AlienFortress.fortresses.filter(onTheGround));
  settle(turrets);
  settle(DrillRig.rigs);
  settle(Shield.shields, () => 0);
  settle(Wingman.wingmen.filter(wingman => wingman.isLanded));
  for (const plant of AlienPlant.plants) plant.targetPos.y = surfaceAt(plant.pos.x) - plant.size / 2;
  if (pod && pod.pos && !pod.isPickedUp()) pod.pos.y = min(pod.pos.y, groundUnder(pod.pos) - pod.size / 2); // Never buried
  if (ship.isLanded) {
    ship.pos.y = min(ship.getSurfaceY(), height) - ship.size / 2; // Which may be the top of a base
    if (ship.hasGrabbedPod) ship.updatePodPosition();
  }
  RuinedShip.updatePositions();
}

// Once a step, everything that stands on the ground goes up or down with it, whatever made it move
function followGround() {
  // These hover a little above it, and can be picked up and put down elsewhere
  const hovering = [pod && !pod.isPickedUp() && pod, ...SupplyRunMission.supplies, ...ArtifactRecoveryMission.artifacts, AlienArtifactMission.artifact, RescueMission.crashedShip];
  for (const thing of hovering) {
    if (!thing || !thing.pos) continue;
    const { x, y } = thing.pos, ground = groundUnder(thing.pos), was = thing.groundWas;
    if (was && Math.abs(wrapDx(was.x - x)) < 1 && Math.abs(was.ground - y) < 60) thing.pos.y += ground - was.ground;
    thing.groundWas = { x, ground };
  }
  if (!hasGroundMoved) return;
  hasGroundMoved = false;
  settleOnSurface();
}

function touchesSurface(pos, radius) {
  const step = surfaceStep(),
    last = Math.floor((pos.x + radius) / step);
  for (let i = Math.floor((pos.x - radius) / step); i <= last; i++) {
    let touches = false;
    facesAt(i, (start, end) => (touches = touches || distToSegmentSq(pos, start, end) < radius * radius));
    if (touches) return true;
  }
  return false;
}

//helper functions

// Optimized version that returns squared distance (avoids sqrt)
// Use when comparing distance to threshold: distToSegmentSq(p,v,w) < threshold*threshold
function distToSegmentSq(p, v, w) {
  const dx = w.x - v.x;
  const dy = w.y - v.y;
  const l2 = dx * dx + dy * dy;

  if (l2 === 0) {
    const pdx = p.x - v.x;
    const pdy = p.y - v.y;
    return pdx * pdx + pdy * pdy;
  }

  let t = ((p.x - v.x) * dx + (p.y - v.y) * dy) / l2;
  t = constrain(t, 0, 1);

  const projX = v.x + dx * t;
  const projY = v.y + dy * t;
  const distX = p.x - projX;
  const distY = p.y - projY;

  return distX * distX + distY * distY;
}

function getSurfaceYAtX(x) {
  const along = x / surfaceStep(),
    i = Math.floor(along);
  return lerp(surfacePoint(i).y, surfacePoint(i + 1).y, along - i);
}

// --- Terrain height caching layer ---
// We frequently query getSurfaceYAtX(x) for many entities each frame. Most
// queries hit nearby / identical x positions (entities move slowly). We add a
// small-resolution cache so repeated lookups are O(1) instead of looping the
// moonSurface array every time.
const TERRAIN_CACHE_RESOLUTION = SURFACE_STEP; // pixels per bucket
const terrainCache = new Map();

function getCachedSurfaceYAtX(x) {
  if (x == null || isNaN(x)) return height;

  x = longitude(x);

  // Identify surrounding cache buckets for interpolation
  const baseBucket = Math.floor(x / TERRAIN_CACHE_RESOLUTION) * TERRAIN_CACHE_RESOLUTION;
  let nextBucket = baseBucket + TERRAIN_CACHE_RESOLUTION;

  // Handle world wrapping for nextBucket to ensure cache keys are always in bounds
  if (nextBucket >= worldWidth) {
    nextBucket = nextBucket % worldWidth;
  }

  // Fetch (or compute & cache) both bucket heights
  let y1 = terrainCache.get(baseBucket);
  if (y1 === undefined) {
    y1 = getSurfaceYAtX(baseBucket);
    terrainCache.set(baseBucket, y1);
  }

  let y2 = terrainCache.get(nextBucket);
  if (y2 === undefined) {
    y2 = getSurfaceYAtX(nextBucket);
    terrainCache.set(nextBucket, y2);
  }

  // Interpolate smoothly between cached buckets
  const t = (x - baseBucket) / TERRAIN_CACHE_RESOLUTION;
  return lerp(y1, y2, constrain(t, 0, 1));
}

function clearTerrainCache() {
  Scene3D.terrainChanged();
  terrainCache.clear();
}

function drawSurface(shakeX = 0, shakeY = 0) {
  if (Scene3D.active) {
    Scene3D.drawTerrain(shakeX, shakeY);
    return;
  }

  drawSea();
  noStroke();

  // Draw moon surface - only draw points within view for performance
  const surfaceColor = getMoonSurfaceColor();
  fill(surfaceColor);
  beginShape();
  const step = surfaceStep(),
    last = Math.ceil((viewRight + 50) / step);
  vertex(viewLeft - 50, height);
  for (let i = Math.floor((viewLeft - 50) / step); i <= last; i++) {
    vertex(i * step, surfacePoint(i).y);
  }
  vertex(viewRight + 50, height);
  endShape();
}

function getMoonSurfaceColor() {
  const cycleEffect = (sin(dayNightCycle * TWO_PI) + 1) / 2; // Range 0 to 1
  return color(
    lerp(MOON_SURFACE_NIGHT[0], MOON_SURFACE_DAY[0], cycleEffect),
    lerp(MOON_SURFACE_NIGHT[1], MOON_SURFACE_DAY[1], cycleEffect),
    lerp(MOON_SURFACE_NIGHT[2], MOON_SURFACE_DAY[2], cycleEffect)
  );
}

function drawClusterOverlays() {
  noStroke();
  const clusterRadius = 100;
  const alpha = 100; // Constant alpha (map result is always 100 with identical min/max)

  // Pre-calculate angle step vertices (shared across all clusters/rings)
  const angleStep = 0.1;

  for (let i = 0; i < AlienPlant.clusterCenters.length; i++) {
    const center = AlienPlant.clusterCenters[i];

    // Skip clusters outside view (with buffer for partial visibility)
    if (center.x + clusterRadius < viewLeft || center.x - clusterRadius > viewRight) {
      continue;
    }

    // Extract color components once
    const r = red(center.color);
    const g = green(center.color);
    const b = blue(center.color);

    // Draw gradient rings from outside to inside
    for (let radius = clusterRadius; radius > 0; radius -= 10) {
      const interAlpha = map(radius, 0, clusterRadius, alpha, 0);
      fill(r, g, b, interAlpha);

      beginShape();
      // Cache surface lookups for this ring
      for (let a = 0; a < TWO_PI; a += angleStep) {
        const cosA = cos(a);
        const sinA = sin(a);
        const x = center.x + cosA * radius;
        const y = getCachedSurfaceYAtX(x) - sinA * radius * 0.5;
        vertex(x, y);
      }
      endShape(CLOSE);
    }
  }
}
