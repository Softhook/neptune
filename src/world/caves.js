// Digging, and the caves that come of it. Nothing here places a cave: bombs and missiles take rock away, and rock
// that has lost its support falls in.
//
// Each point of moonSurface lists where its rock starts and stops, from the top down. y is the top, as it always was.
// If anything has been dug out below that, there is also hollows, a list of { roof, floor } from the top down. There is
// no other record of the ground, so the surface and the caves can't disagree.
//
// Below, an "air" is one of the gaps in a point's rock: the sky, or a hollow.

const SKY = -1e6;
const THINNEST_ROCK = 9;   // Anything thinner crumbles
const DEEPEST = 940;       // Nothing digs lower than this
const TIGHTEST_AIR = 7;    // Lower gaps than this are filled with rubble

const airsAt = ({ y, hollows }) => [{ roof: SKY, floor: y }, ...(hollows || [])];
const isAnyHollow = point => Boolean(point.hollows && point.hollows.length);

// The airs of two points next to each other that open into one another, in groups of { a, b }, from the top down
function joinedAirs(a, b) {
  if (!isAnyHollow(a) && !isAnyHollow(b)) return [{ a: airsAt(a), b: airsAt(b) }];
  const rest = { a: airsAt(a), b: airsAt(b) }, groups = [];
  const meets = (p, q) => Math.min(p.floor, q.floor) - Math.max(p.roof, q.roof) > 2;
  while (rest.a.length || rest.b.length) {
    const from = !rest.b.length || (rest.a.length && rest.a[0].roof <= rest.b[0].roof) ? 'a' : 'b', group = { a: [], b: [] };
    group[from].push(rest[from].shift());
    for (let grew = true; grew;) {
      grew = false;
      for (const [side, other] of [['a', 'b'], ['b', 'a']]) {
        if (rest[side].length && group[other].some(air => meets(air, rest[side][0]))) {
          group[side].push(rest[side].shift());
          grew = true;
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

// Every face of rock between point i and the next one. Calls see with its two ends, and 'top', 'floor', 'roof' or 'wall'
function facesAt(i, see) {
  const step = surfaceStep(), a = surfacePoint(i), b = surfacePoint(i + 1), x = i * step;
  const face = (ax, ay, bx, by, kind) => see({ x: ax, y: ay }, { x: bx, y: by }, kind);
  if (!isAnyHollow(a) && !isAnyHollow(b)) {
    face(x, a.y, x + step, b.y, 'top');
    return;
  }
  for (const group of joinedAirs(a, b)) {
    for (const [airs, at] of [[group.a, x], [group.b, x + step]]) {
      for (let k = 1; k < airs.length; k++) face(at, airs[k - 1].floor, at, airs[k].roof, 'wall');
    }
    const [one, two] = [group.a, group.b];
    if (!one.length || !two.length) { // It ends here
      const at = one.length ? x : x + step;
      for (const { roof, floor } of [...one, ...two]) if (roof !== SKY) face(at, roof, at, floor, 'wall');
      continue;
    }
    const last = airs => airs[airs.length - 1].floor;
    if (one[0].roof !== SKY && two[0].roof !== SKY) face(x, one[0].roof, x + step, two[0].roof, 'roof');
    else if (one[0].roof !== two[0].roof) { // Only on one side is there rock over it
      const at = one[0].roof === SKY ? x + step : x;
      face(at, surfacePoint(one[0].roof === SKY ? i + 1 : i).y, at, Math.max(one[0].roof, two[0].roof), 'wall');
    }
    face(x, last(one), x + step, last(two), one[0].roof === SKY || two[0].roof === SKY ? 'top' : 'floor');
  }
}

// The air at a place, or the nearest one above or below it: { roof, floor }, where a roof of SKY means there is none
function airAt({ x, y }) {
  const along = longitude(x) / surfaceStep(), i = Math.floor(along), t = along - i;
  const a = surfacePoint(i), b = surfacePoint(i + 1);
  if (!isAnyHollow(a) && !isAnyHollow(b)) return { roof: SKY, floor: lerp(a.y, b.y, t) };
  let best = null, nearest = Infinity;
  for (const group of joinedAirs(a, b)) {
    const one = group.a.length ? group.a : null, two = group.b.length ? group.b : null;
    if (!one || !two) continue;
    const last = airs => airs[airs.length - 1].floor, isSky = one[0].roof === SKY || two[0].roof === SKY;
    const air = { roof: isSky ? SKY : lerp(one[0].roof, two[0].roof, t), floor: lerp(last(one), last(two), t) };
    const away = y < air.roof ? air.roof - y : Math.max(0, y - air.floor);
    if (away < nearest) { nearest = away; best = air; }
  }
  return best;
}

const isRock = pos => {
  const { roof, floor } = airAt(pos);
  return pos.y < roof || pos.y > floor;
};
const groundUnder = pos => airAt(pos).floor; // What something at this place would stand on
const isUnderground = pos => airAt(pos).roof !== SKY; // Under a roof of rock

// Where something round touches a roof or wall, and which way that pushes it. Null if nowhere
function touchesCave({ x, y }, radius) {
  const step = surfaceStep(), last = Math.floor((x + radius) / step);
  let nearest = null;
  for (let i = Math.floor((x - radius) / step); i <= last; i++) {
    if (!isAnyHollow(surfacePoint(i)) && !isAnyHollow(surfacePoint(i + 1))) continue;
    facesAt(i, (a, b, kind) => {
      if (kind === 'top' || kind === 'floor') return;
      const dx = b.x - a.x, dy = b.y - a.y, t = constrain(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const away = { x: x - a.x - dx * t, y: y - a.y - dy * t }, distance = Math.hypot(away.x, away.y);
      if (distance < radius && (!nearest || distance < nearest.distance)) nearest = { distance, away };
    });
  }
  if (!nearest) return null;
  const length = nearest.distance || 1;
  return { depth: radius - nearest.distance, x: nearest.away.x / length, y: nearest.distance ? nearest.away.y / length : 1 };
}

let hasGroundMoved = false; // Since everything that stands on it was last brought down with it, see followGround

// --- Ways in ---
let caveMouths = []; // { x, y, way }, where way is 1 if the cave lies to the right of it. Only those worth flying into
function findCaveMouths() {
  const step = surfaceStep(), count = moonSurface.length - 1;
  caveMouths = [];
  hasGroundMoved = true;
  knownWays.clear(); // The ways through the caves have changed, see flying.js
  for (let i = 0; i < count; i++) {
    for (const way of [1, -1]) {
      const inside = surfacePoint(i), outside = surfacePoint(i - way);
      if (!isAnyHollow(inside)) continue;
      const hollow = inside.hollows.find(({ roof, floor }) => floor - roof > 22 && roof < outside.y - 15);
      if (!hollow) continue;
      let k = i;
      while (Math.abs(k - i) < 12 && isAnyHollow(surfacePoint(k))) k += way;
      if (Math.abs(k - i) >= 12) caveMouths.push({ x: i * step, y: (hollow.roof + hollow.floor) / 2, way });
    }
  }
}

// Whether something is inside a cave, or about to go in
const isAtCave = (pos, reach) => isUnderground(pos)
  || caveMouths.some(mouth => Math.abs(wrapDx(pos.x - mouth.x)) < reach && Math.abs(pos.y - mouth.y) < reach * 0.8);

// --- Digging ---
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

function setAirs(point, airs) {
  const [sky, ...hollows] = airs.sort((a, b) => a.roof - b.roof);
  point.y = sky.floor;
  point.hollows = hollows.length ? hollows.map(({ roof, floor }) => ({ roof, floor })) : null;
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
  // Most of the force of something falling goes into the wall, and not into the floor. So bombs dig caves, and not wells
  const isFalling = vel.y > 0, into = isAtCliff ? (wallAt(way) ? way : -way) : vel.x / speed;
  const middle = { x: pos.x + into * radius * 0.45, y: pos.y + (isFalling ? -radius * 0.6 : (vel.y / speed) * radius * 0.35) };
  digRock(middle, radius);
  for (let n = 0; n < 4 + radius / 6; n++) crumble(pos.x + random(-radius, radius) * 0.5, pos.y + random(-radius, radius) * 0.5);
}

const crumble = (x, y, size = random(3, 9)) => Particle.create(createVector(x, y), createVector(random(-0.5, 0.5), random(0.3, 2)), size, random(18, 45), color(random(58, 104)));

// --- Falling in ---
let looseRock = []; // Stretches of ground to look at, as { first, last }, until nothing more falls there
const caveChanges = []; // The same for drawing, see caves3d.js

// How high the ground is around some points, to see afterwards whether it has changed. Thin rock above a hole crumbles too, so
// the surface can drop further off than where the digging was
const AROUND_DIG = 8;
const topsAround = (first, last) => Array.from({ length: last - first + 1 + 2 * AROUND_DIG }, (_, n) => surfacePoint(first - AROUND_DIG + n).y);
const haveTopsChanged = (first, tops) => tops.some((y, n) => surfacePoint(first - AROUND_DIG + n).y !== y);

// Call after changing the rock of some points, with the heights from before
function rockMoved(first, last, tops) {
  for (let i = first - 1; i <= last + 1; i++) tidyRock(surfacePoint(i));
  fillPockets(first - 5, last + 5);
  looseRock.push({ first, last });
  caveChanges.push({ first, last });
  if (haveTopsChanged(first, tops)) { breakNeedles(first - 5, last + 5); surfaceChanged(); }
  else {
    findCaveMouths();
    Scene3D.cavesChanged();
  }
}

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

// How far from its support a roof can reach
const farthestHeld = thick => 130 + 0.6 * Math.min(thick, 200);

// The solid rock that a roof rests on, from point i on: how many points wide it is, up to what it takes to hold the roof
function pillarBeside(i, way, { top, bottom, tall }) {
  const needed = Math.ceil((15 + 0.25 * (bottom - top)) / surfaceStep()), y = bottom + tall / 2;
  let wide = 0;
  while (wide < needed && !airsAt(surfacePoint(i + way * wide)).some(({ roof, floor }) => roof < y && floor > y)) wide++;
  return { wide, needed };
}

// The stretch of hollow ground around some points, as far as it goes on both sides. Caves with only a pillar between them
// belong together, as they may be all that holds up a hill
const WIDEST_PILLAR = 25; // In points
function hollowStretch({ first, last }) {
  const count = moonSurface.length - 1;
  const reach = (from, way) => { // How far off the next hollow point is, or 0 if there is none
    for (let k = 1; k <= WIDEST_PILLAR; k++) if (isAnyHollow(surfacePoint(from + way * k))) return k;
    return 0;
  };
  for (let k; (k = reach(first, -1)) && last - first + k < count - 1;) first -= k;
  for (let k; (k = reach(last, 1)) && last - first + k < count - 1;) last += k;
  return { first, last };
}

// Has every cave looked at again
function checkAllRoofs() {
  for (let i = 0; i < moonSurface.length - 1; i++) {
    if (isAnyHollow(surfacePoint(i)) && !isAnyHollow(surfacePoint(i - 1))) looseRock.push({ first: i, last: i });
  }
}

const WIDE_SLAB = 130;    // Narrower lumps than this can't rest on the sides of a tunnel
const MOUTH_STRAIN = 0.25;
const TALLEST_BROW = 125; // The rock over a way in falls if the opening is taller than this
const TALLEST_ROOM = 125; // Under thick rock. Anything lower can be as long as you like
const LONGEST_BRIDGE = 1400; // How long a very low tunnel can be if it has no solid rock at either end
const REACH_WIDTH = 9; // How many points to either side decide whether a roof is arched

// How close each piece of hanging rock is to falling, from 0 where it meets solid ground. Above 1 it falls.
// A piece is the rock between two airs of a point. It is carried by those next to it. Each adds to the strain: more if it is
// thin or the hole beneath it is tall, and less if the roof is an arch.
// What we see is a tunnel cut open, with rock in front of it and behind. So a roof also finds some support at its mouth, and
// however long it is, it is never more strained than the height of the room and the rock above it make it, see roomStrain
function strains(first, last) {
  const step = surfaceStep(), count = last - first + 1;
  const hanging = Array.from({ length: count }, (_, n) => {
    const point = surfacePoint(first + n), airs = airsAt(point);
    return airs.slice(1).map((air, k) => ({ k, top: airs[k].floor, bottom: air.roof, tall: air.floor - air.roof, strain: Infinity }));
  });
  const roofNear = (n, y) => { // The height of the roof there, or null where there is solid rock
    const pieces = n >= 0 && n < count ? hanging[n] : [];
    const near = pieces.find(piece => Math.abs(piece.bottom - y) < 70);
    if (near) return near.bottom;
    return airsAt(surfacePoint(first + n)).some(({ roof, floor }) => y - 6 > roof && y - 6 < floor) ? y : null;
  };
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) {
      const thick = piece.bottom - piece.top, width = REACH_WIDTH * step;
      const sides = [roofNear(n - REACH_WIDTH, piece.bottom), roofNear(n + REACH_WIDTH, piece.bottom)].map(y => (y === null ? width * 0.4 : y - piece.bottom));
      const arch = 1 + 7 * constrain((sides[0] + sides[1]) / 2 / width, -0.1, 0.5);
      piece.cost = (step * 22 * constrain(piece.tall / 80, 0.4, 2.4)) / (thick * thick * arch) + step / farthestHeld(thick);
    }
  });
  // Pieces that hang together are a slab
  const touching = (one, two) => Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 4;
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) {
      if (piece.slab) continue;
      const slab = piece.slab = { from: n, to: n }, queue = [[piece, n]];
      while (queue.length) {
        const [here, at] = queue.pop();
        slab.from = Math.min(slab.from, at);
        slab.to = Math.max(slab.to, at);
        for (const m of [at - 1, at + 1]) for (const next of hanging[m] || []) {
          if (next.slab || !touching(here, next)) continue;
          next.slab = slab;
          queue.push([next, m]);
        }
      }
    }
  });
  const isOpenSky = (i, { bottom }) => surfacePoint(i).y > bottom + 6;
  const supportFrom = (piece, i, way, others) => {
    const other = surfacePoint(i), airs = airsAt(other), solid = airs[airs.length - 1].floor;
    if (piece.bottom - Math.max(solid, piece.top) > 4) {
      const { wide, needed } = pillarBeside(i, way, piece);
      return 0.8 * (1 - wide / needed); // The thinner the pillar, the more strained
    }
    if (piece.k === 0 && isOpenSky(i, piece)) return (piece.slab.to - piece.slab.from) * step > WIDE_SLAB ? MOUTH_STRAIN : Infinity;
    let support = Infinity;
    for (const next of others) if (touching(next, piece)) support = Math.min(support, next.strain);
    return support;
  };
  const carry = (n, way) => {
    let changed = false;
    for (const piece of hanging[n]) {
      const support = supportFrom(piece, first + n + way, way, hanging[n + way] || []);
      if (support + piece.cost < piece.strain - 1e-6) { piece.strain = support + piece.cost; changed = true; }
    }
    return changed;
  };
  for (let round = 0, changed = true; changed && round < 12; round++) {
    changed = false;
    for (let n = 0; n < count; n++) changed = carry(n, -1) || changed;
    for (let n = count - 1; n >= 0; n--) changed = carry(n, 1) || changed;
  }
  findBridges(hanging, first);
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) if (piece.strain !== Infinity) piece.strain = Math.min(piece.strain, roomStrain(piece, n));
  });
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) {
      const isBrow = piece.k === 0 && (isOpenSky(first + n - 1, piece) || isOpenSky(first + n + 1, piece));
      if (!isBrow) continue;
      // So does a horn, where the roof rises steeply towards the open
      const inwards = isOpenSky(first + n - 1, piece) ? 8 : -8, behind = (hanging[n + inwards] || [])[0];
      const isHorn = piece.tall > 60 && behind && behind.bottom - piece.bottom > 25;
      if (piece.tall <= TALLEST_BROW && !isHorn) continue;
      piece.strain = Math.max(piece.strain, 2);
      piece.fallsWhole = true; // Or it would drag the roof behind it up with it
    }
  });
  return hanging;
}

// Slabs with only a thin pillar between them are one bridge. Notes for each whether it ends in solid rock anywhere, and
// how many points of pillar it has
function findBridges(hanging, first) {
  const whole = slab => (slab.partOf ? whole(slab.partOf) : slab);
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) for (const way of [1, -1]) {
      const airs = airsAt(surfacePoint(first + n + way));
      if (piece.bottom - Math.max(airs[airs.length - 1].floor, piece.top) <= 4) continue; // No rock there to stand on
      const { wide, needed } = pillarBeside(first + n + way, way, piece), here = whole(piece.slab);
      if (wide >= needed) { here.isHeld = true; continue; }
      const beyond = (hanging[n + way * (wide + 1)] || [])[0], other = beyond && whole(beyond.slab);
      here.pillars = (here.pillars || 0) + (other ? wide / 2 : wide); // One between two slabs is seen from both
      if (!other || other === here) continue;
      other.partOf = here;
      here.from = Math.min(here.from, other.from);
      here.to = Math.max(here.to, other.to);
      here.isHeld = here.isHeld || other.isHeld;
      here.pillars += other.pillars || 0;
    }
  });
  for (const piece of hanging.flat()) piece.bridge = whole(piece.slab);
}

// How strained a roof is that the rock in front and behind helps to carry. A bridge without solid rock at either end is the
// worse the longer it is, or a hill could stand on nothing. It gives way in the middle, and the rubble holds up the rest
function roomStrain({ top, bottom, tall, bridge: { from, to, isHeld, pillars = 0 } }, n) {
  const free = isHeld ? 0 : Math.max(0, to - from - 3 * pillars) * surfaceStep();
  const offMiddle = Math.abs(n - (from + to) / 2) / Math.max(1, (to - from) / 2);
  return (tall / TALLEST_ROOM) * (1 + 20 / (bottom - top)) + (free / LONGEST_BRIDGE) * Math.max(0, 1 - 2 * offMiddle);
}

const FALL_EVERY = 4;     // Steps between one lot of falling rock and the next
const CREAKS = 9;         // How many times it only trickles dust first, as a warning

function updateFallingRock() {
  if (!looseRock.length || gameFrame % FALL_EVERY) return;
  const stretches = [];
  for (const found of looseRock.map(hollowStretch).sort((a, b) => a.first - b.first)) {
    const before = stretches[stretches.length - 1];
    if (before && found.first <= before.last + 1) before.last = Math.max(before.last, found.last);
    else stretches.push(found);
  }
  looseRock = [];
  for (const { first, last } of stretches) if (fallIn(first, last)) looseRock.push({ first, last });
}

// One lot of falling rock. Returns whether there may be more to come
function fallIn(first, last) {
  const step = surfaceStep(), shaking = earthquakeManager.isShaking || tectonicShiftManager.isShaking ? 0.85 : 1;
  const tops = topsAround(first, last);
  let isMoving = false, hasFallen = false;
  strains(first, last).forEach((pieces, n) => {
    const point = surfacePoint(first + n), x = wrapX((first + n) * step);
    const falling = pieces.filter(({ strain }) => strain > shaking);
    if (!falling.length) { point.creaks = 0; return; }
    isMoving = true;
    const isLoose = falling.some(({ strain }) => strain === Infinity); // Nothing holds it at all
    point.creaks = (point.creaks || 0) + 1;
    if (point.creaks < CREAKS && !isLoose) {
      if (random() < 0.12) crumble(x, falling[0].bottom + 3, random(2, 4));
      return;
    }
    const airs = airsAt(point);
    for (const { k, top: from, bottom, strain, fallsWhole } of falling) {
      const thick = bottom - from, amount = fallsWhole ? thick : strain === Infinity ? Math.min(thick, 26) : Math.min(thick, 4 + 14 * noise((first + n) * 0.12, gameFrame * 0.03));
      const air = airs[k + 1];
      air.roof -= amount;
      air.floor -= amount * 1.25; // Rubble takes up more room than rock, so a small fall fills its own hole
      if (air.roof - airs[k].floor < THINNEST_ROCK) air.roof = airs[k].floor; // The last of it comes down too
      if (random() < 0.4) crumble(x, bottom + random(4), random(4, 12));
      hurtBelow(x, bottom, air.floor, amount);
    }
    for (let k = 1; k < airs.length; k++) airs[k].floor = Math.max(airs[k].floor, airs[k].roof);
    setAirs(point, airs);
    tidyRock(point);
    point.isCut = false;
    point.hasFallen = true;
    hasFallen = true;
  });
  if (!hasFallen) return isMoving;
  spreadRubble(first, last);
  fillPockets(first, last, true);
  if (gameFrame - lastRumble > 50) {
    lastRumble = gameFrame;
    if (Math.abs(wrapDx(thePlayer().pos.x - ((first + last) / 2) * step)) < width) soundManager.play('shipBomb');
  }
  caveChanges.push({ first, last });
  if (haveTopsChanged(first, tops)) { breakNeedles(first - 5, last + 5); surfaceChanged(); } else { findCaveMouths(); Scene3D.cavesChanged(); }
  settleOnSurface(); // They are lifted by the rubble, or sink with the ground
  const { roof, floor } = airAt(thePlayer().pos);
  if (roof !== SKY && floor - roof < thePlayer().size * 0.9) energy -= 10000; // Buried
  return true;
}
let lastRumble = -100;

// Rubble runs down until it lies no steeper than this, and roofs lose the points hanging from them
function spreadRubble(first, last) {
  const steepest = 1.1 * surfaceStep();
  for (let round = 0; round < 6; round++) {
    for (let i = first - 1; i <= last; i++) {
      const a = surfacePoint(i), b = surfacePoint(i + 1);
      if (!isAnyHollow(a) || !isAnyHollow(b)) continue;
      for (const { a: one, b: two } of joinedAirs(a, b)) {
        if (one.length !== 1 || two.length !== 1 || one[0].roof === SKY || two[0].roof === SKY) continue;
        const [p, q] = [one[0], two[0]], drop = q.floor - p.floor, loose = Math.abs(drop) - steepest;
        if (loose > 0) {
          p.floor += (Math.sign(drop) * loose) / 3;
          q.floor -= (Math.sign(drop) * loose) / 3;
        }
        const hang = p.roof - q.roof;
        if (hang > 12) p.roof -= (hang - 12) / 2;
        else if (hang < -12) q.roof -= (-hang - 12) / 2;
      }
    }
  }
  // Rubble that has reached the open settles into a smooth heap
  const isHeap = i => surfacePoint(i).hasFallen && !isAnyHollow(surfacePoint(i));
  const tops = [];
  for (let i = first; i <= last; i++) if (isHeap(i) && !isAnyHollow(surfacePoint(i - 1)) && !isAnyHollow(surfacePoint(i + 1))) tops.push([surfacePoint(i), (surfacePoint(i - 1).y + 2 * surfacePoint(i).y + surfacePoint(i + 1).y) / 4]);
  for (const [point, y] of tops) point.y = y;
  for (let i = first; i <= last; i++) tidyRock(surfacePoint(i));
}

// Falling rock hurts, and a hole that fills up buries whoever is in it
function hurtBelow(x, from, to, amount) {
  const { pos, size } = thePlayer();
  if (Math.abs(wrapDx(pos.x - x)) < size / 2 && pos.y > from - size && pos.y < to + size) energy -= amount * 7;
}
