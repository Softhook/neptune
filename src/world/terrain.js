const MOON_SURFACE_DAY = [0, 0, 255];
const MOON_SURFACE_NIGHT = [0, 0, 50];

function generateMoonSurface() {
  moonSurface = [];
  let x = 0;
  let smoothness = 0;
  const minHeight = height; // Minimum height for the surface

  while (x < worldWidth) {
    if (x % 800 === 0) {
      smoothness = random(0.4, 1.7);
    }

    let y;
    if (Math.random() < smoothness) {
      y = noise(x * 0.005) * (height / 2) + height / 2;
    } else {
      y = random(height / 2, minHeight);
    }

    // Ensure y is not below minHeight
    y = min(y, minHeight);

    moonSurface.push(createVector(x, y));
    // Halve the step size to double the number of points
    x += 10;
  }
  moonSurface.push(createVector(worldWidth, min(random(height / 2, height - 50), minHeight)));
  joinSurfaceEnds();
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
  moonSurface[moonSurface.length - 1].y = moonSurface[0].y;
  clearTerrainCache();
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

// A bowl-shaped dent, with its rim blended into the ground around it
function digCrater(x, craterWidth, depth, smoothingRange) {
  const reach = craterWidth / 2;
  const { first, last } = reshapeSurface(x, reach, (point, away) =>
    min(point.y + depth * max(0, 1 - away / reach) * sin((away / reach) * PI), height)
  );
  for (let i = 0; i < smoothingRange; i++) {
    const left = first - smoothingRange + i,
      right = last + 1 + i,
      weight = i / smoothingRange;
    surfacePoint(left).y = lerp(surfacePoint(left).y, surfacePoint(left + 1).y, weight);
    surfacePoint(right).y = lerp(surfacePoint(right).y, surfacePoint(right - 1).y, 1 - weight);
  }
  surfaceChanged();
}

// Puts everything that stands on the ground back onto it. Call after the ground has moved
function settleOnSurface() {
  const surfaceAt = x => min(getSurfaceYAtX(x), height);
  const settle = (items, heightOf = item => item.size / 2) => {
    for (const item of items) item.pos.y = surfaceAt(item.pos.x) - heightOf(item);
  };
  const onTheGround = item => !item.isAnchoredToReed; // The others follow the tip of their reed

  settle(MoonBase.moonBases, base => base.height);
  settle(Nest.nests.filter(onTheGround));
  settle(AlienFortress.fortresses.filter(onTheGround));
  settle(turrets);
  settle(DrillRig.rigs);
  for (const plant of AlienPlant.plants) plant.targetPos.y = surfaceAt(plant.pos.x) - plant.size / 2;
  if (ship.isLanded) {
    ship.pos.y = min(ship.getSurfaceY(), height) - ship.size / 2; // Which may be the top of a base
    if (ship.hasGrabbedPod) ship.updatePodPosition();
  }
  RuinedShip.updatePositions();
}

function touchesSurface(pos, radius) {
  const step = surfaceStep(),
    last = Math.floor((pos.x + radius) / step);
  for (let i = Math.floor((pos.x - radius) / step); i <= last; i++) {
    const start = { x: i * step, y: surfacePoint(i).y },
      end = { x: (i + 1) * step, y: surfacePoint(i + 1).y };
    if (distToSegmentSq(pos, start, end) < radius * radius) return true;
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
const TERRAIN_CACHE_RESOLUTION = 10; // pixels per bucket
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
