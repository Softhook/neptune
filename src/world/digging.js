// Digging. Nothing places a cave: bombs and missiles take rock away, and what they leave is tidied up so that no slivers,
// cracks or needles stay behind.

const THINNEST_ROCK = 9;   // Anything thinner crumbles
const DEEPEST = GROUND_BOTTOM - 20; // Nothing digs lower than this
const TIGHTEST_AIR = 7;    // Lower gaps than this are filled with rubble

// Takes away the rock of one point between two heights. Returns whether there was any
function cutRock(point, from, to) {
  const airs = airsAt(point), cut = { roof: from, floor: Math.min(to, DEEPEST) };
  if (cut.floor <= cut.roof) return false;
  const inside = airs.find(({ roof, floor }) => roof <= cut.roof && floor >= cut.floor);
  if (inside) return false;
  const apart = [];
  for (const air of airs) {
    if (air.floor + THINNEST_ROCK < cut.roof || air.roof - THINNEST_ROCK > cut.floor) apart.push(air);
    else Object.assign(cut, { roof: Math.min(cut.roof, air.roof), floor: Math.max(cut.floor, air.floor) });
  }
  setAirs(point, [...apart, cut]);
  return true;
}

// Joins airs with hardly any rock between them, and fills in those that have become too low
function tidyRock(point) {
  if (!isAnyHollow(point)) return;
  const airs = [];
  for (const air of airsAt(point)) {
    const above = airs[airs.length - 1];
    if (above && air.roof - above.floor < THINNEST_ROCK) above.floor = Math.max(above.floor, air.floor);
    else if (air.floor - air.roof >= TIGHTEST_AIR) airs.push({ ...air });
  }
  setAirs(point, airs);
}

// Digs out a rough ball of rock, wherever it is
function digRock({ x, y }, radius) {
  const step = surfaceStep(), first = Math.ceil((x - radius) / step), last = Math.floor((x + radius) / step);
  const tops = topsAround(first, last), bend = random(TWO_PI);
  for (let i = first; i <= last; i++) {
    const point = surfacePoint(i), half = Math.sqrt(Math.max(0, radius * radius - (i * step - x) ** 2));
    const before = point.y;
    const rough = 0.1 * Math.sin((i * step - x) * 0.16 + bend);
    cutRock(point, y - half * (1 + rough), y + half * (1 - rough));
    if (before !== point.y) point.isCut = true;
  }
  wearSmooth(first - 1, last + 1);
  for (let i = first - 1; i <= last + 1; i++) tidyRock(surfacePoint(i));
  fillPockets(first - 5, last + 5);
  groundChanges.loose.push({ first, last });
  rockMoved(first, last, tops);
}

// Takes the sharpest edges off roofs and floors
function wearSmooth(first, last) {
  const only = (a, b) => (isAnyHollow(a) && isAnyHollow(b) && a.hollows.length === 1 && b.hollows.length === 1 && joinedAirs(a, b).length === 2 ? b.hollows[0] : null);
  const moves = [];
  for (let i = first; i <= last; i++) {
    const point = surfacePoint(i), before = only(point, surfacePoint(i - 1)), after = only(point, surfacePoint(i + 1));
    if (before && after) moves.push([point.hollows[0], ...['roof', 'floor'].map(part => (before[part] + after[part] + 2 * point.hollows[0][part]) / 4)]);
  }
  for (const [hollow, roof, floor] of moves) Object.assign(hollow, { roof, floor });
}

// A bomb or a missile went off against the ground. Falling on open ground it leaves a bowl, as it always has. Going sideways
// into a slope, or under ground, it eats into the rock in front of it
function blastRock(pos, vel, radius, bowl) {
  const speed = Math.hypot(vel.x, vel.y) || 1, back = { x: pos.x - (vel.x / speed) * 12, y: pos.y - (vel.y / speed) * 12 }; // Where it came from
  const wallAt = way => isRock({ x: pos.x + way * 24, y: pos.y - 34 }); // Right beside it, and well above it
  const way = Math.sign(vel.x) || 1, isAtCliff = wallAt(way) || wallAt(-way);
  if (!isUnderground(back) && !isUnderground(pos) && !isAtCliff) {
    if (bowl) digCrater(pos, bowl.width, bowl.depth);
    return;
  }
  // Beside a wall, most of the force of something falling goes into that, and not into the floor. So bombs dig caves, and only
  // dig down where there is no wall
  const into = isAtCliff ? (wallAt(way) ? way : -way) : vel.x / speed;
  const middle = { x: pos.x + into * radius * 0.45, y: pos.y + (vel.y > 0 && isAtCliff ? -radius * 0.6 : (vel.y / speed) * radius * 0.35) };
  digRock(middle, radius);
  for (let n = 0; n < 4 + radius / 6; n++) crumble(pos.x + random(-radius, radius) * 0.5, pos.y + random(-radius, radius) * 0.5);
}

const crumble = (x, y, size = random(3, 9)) => Particle.create(createVector(x, y), createVector(random(-0.5, 0.5), random(0.3, 2)), size, random(18, 45), color(random(58, 104)));

// Breaks off spikes too thin to stand
function breakNeedles(first, last) {
  for (let wide = 1; wide <= 4; wide++) {
    for (let i = first; i <= last; i++) {
      const beside = Math.min(surfacePoint(i - 1).y, surfacePoint(i + wide).y), highest = beside - 6 * wide;
      for (let k = i; k < i + wide; k++) {
        const point = surfacePoint(k);
        if (point.y < highest && !isAnyHollow(point)) point.y = highest;
      }
    }
  }
}

// Fills in cracks and pockets too small to matter. Small hollows open to the sky stay if they were just dug, as they may
// be the start of a cave
function fillPockets(first, last, isAfterFall = false) {
  const meets = (i, { roof, floor }) => airsAt(surfacePoint(i)).find(air => Math.min(air.floor, floor) - Math.max(air.roof, roof) > 2);
  for (let i = first; i <= last; i++) {
    const point = surfacePoint(i);
    if (!isAnyHollow(point)) continue;
    const left = point.hollows.filter(hollow => {
      let wide = 1, isOpen = false;
      for (const way of [1, -1]) {
        for (let k = i + way, air = hollow; wide < 5; k += way, wide++) {
          air = meets(k, air);
          if (!air) break;
          if (air.roof === SKY) { isOpen = true; break; }
        }
      }
      return wide >= 5 || (isOpen && !isAfterFall && wide >= 3 && hollow.floor - hollow.roof > 12);
    });
    if (left.length < point.hollows.length) setAirs(point, [airsAt(point)[0], ...left]);
  }
}

// --- Telling the rest of the game ---
// What has changed and still has to be dealt with. Stretches of ground are { first, last }
const groundChanges = {
  loose: [],       // Stretches that may fall in, see caveIns.js
  toDraw: [],      // Stretches to draw again, see caves3d.js
  hasMoved: false  // Since everything that stands on it was last brought down with it, see followGround
};

// How high the ground is around some points, to see afterwards whether it has changed. Thin rock above a hole crumbles too, so
// the surface can drop further off than where the digging was
const AROUND_DIG = 8;
const topsAround = (first, last) => Array.from({ length: last - first + 1 + 2 * AROUND_DIG }, (_, n) => surfacePoint(first - AROUND_DIG + n).y);
const haveTopsChanged = (first, tops) => tops.some((y, n) => surfacePoint(first - AROUND_DIG + n).y !== y);

// Call after changing the rock of some points, with the heights from before
function rockMoved(first, last, tops) {
  groundChanges.toDraw.push({ first, last });
  if (haveTopsChanged(first, tops)) {
    breakNeedles(first - 5, last + 5);
    surfaceChanged();
  } else {
    hollowsChanged();
    Scene3D.cavesChanged();
  }
}

// What is known about the caves, and has to be found again
function hollowsChanged() {
  findCaveMouths();
  knownWays.clear(); // See flying.js
  groundChanges.hasMoved = true;
}
