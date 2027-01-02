// Roofs that fall in. digging.js says where the ground has changed, and the rock there is looked at every few steps until
// nothing more comes down.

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
    if (isAnyHollow(surfacePoint(i)) && !isAnyHollow(surfacePoint(i - 1))) groundChanges.loose.push({ first: i, last: i });
  }
}

// --- How strained it is ---
const WIDE_SLAB = 80;     // Narrower lumps than this can't rest on the sides of a tunnel
const MOUTH_STRAIN = 0.25;
const TALLEST_BROW = 180; // The rock over a way in falls if the opening is taller than this
const TALLEST_ROOM = 180; // Under thick rock. Anything lower can be as long as you like
const LONGEST_BRIDGE = 3500; // How long a very low tunnel can be if it has no solid rock at either end
const REACH_WIDTH = 9; // How many points to either side decide whether a roof is arched

// How close each piece of hanging rock is to falling, from 0 where it meets solid ground. Above 1 it falls.
// A piece is the rock between two airs of a point. It is carried by those next to it. Each adds to the strain: more if it is
// thin or the hole beneath it is tall, and less if the roof is an arch.
// What we see is a tunnel cut open, with rock in front of it and behind. So a roof also finds some support at its mouth, and
// however long it is, it is never more strained than the height of the room and the rock above it make it, see roomStrain
function strains(first, last) {
  const hanging = Array.from({ length: last - first + 1 }, (_, n) => {
    const airs = airsAt(surfacePoint(first + n));
    return airs.slice(1).map((air, k) => ({ k, top: airs[k].floor, bottom: air.roof, tall: air.floor - air.roof, strain: Infinity }));
  });
  findCosts(hanging, first);
  findSlabs(hanging);
  carryStrain(hanging, first);
  findBridges(hanging, first);
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) {
      if (piece.strain === Infinity) continue;
      piece.strain = Math.min(piece.strain, roomStrain(piece, n, piece.tall));
      // Looking for shafts is slow, so only where it could make a difference
      if (piece.strain > 0.9) piece.strain = Math.min(piece.strain, roomStrain(piece, n, roomHeight(hanging, piece, n)));
    }
  });
  findBrows(hanging, first);
  return hanging;
}

// Below, hanging is a list for each point, from first on, of its pieces

// How much strain each piece adds to that of the one it hangs from
function findCosts(hanging, first) {
  const step = surfaceStep(), width = REACH_WIDTH * step;
  const roofNear = (n, y) => { // The height of the roof there, or null where there is solid rock
    const near = (hanging[n] || []).find(piece => Math.abs(piece.bottom - y) < 70);
    if (near) return near.bottom;
    return airsAt(surfacePoint(first + n)).some(({ roof, floor }) => y - 6 > roof && y - 6 < floor) ? y : null;
  };
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) {
      const thick = piece.bottom - piece.top;
      const sides = [roofNear(n - REACH_WIDTH, piece.bottom), roofNear(n + REACH_WIDTH, piece.bottom)].map(y => (y === null ? width * 0.4 : y - piece.bottom));
      const arch = 1 + 7 * constrain((sides[0] + sides[1]) / 2 / width, -0.1, 0.5);
      piece.cost = (step * 22 * constrain(piece.tall / 80, 0.4, 2.4)) / (thick * thick * arch) + step / farthestHeld(thick);
    }
  });
}

const hangTogether = (one, two) => Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 4;

// Pieces that hang together are a slab: { from, to }
function findSlabs(hanging) {
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) {
      if (piece.slab) continue;
      const slab = piece.slab = { from: n, to: n }, queue = [[piece, n]];
      while (queue.length) {
        const [here, at] = queue.pop();
        slab.from = Math.min(slab.from, at);
        slab.to = Math.max(slab.to, at);
        for (const m of [at - 1, at + 1]) for (const next of hanging[m] || []) {
          if (next.slab || !hangTogether(here, next)) continue;
          next.slab = slab;
          queue.push([next, m]);
        }
      }
    }
  });
}

const isOpenSky = (i, { bottom }) => surfacePoint(i).y > bottom + 6; // Beside a piece, at point i
function isSolid(i, { top, bottom }) { // The same: whether it meets rock there that goes all the way down
  const airs = airsAt(surfacePoint(i));
  return bottom - Math.max(airs[airs.length - 1].floor, top) > 4;
}

// Adds up the strain from wherever there is support, over the pieces that hang from it
function carryStrain(hanging, first) {
  const step = surfaceStep();
  const supportFrom = (piece, i, way, others) => {
    if (isSolid(i, piece)) {
      const { wide, needed } = pillarBeside(i, way, piece);
      return 0.8 * (1 - wide / needed); // The thinner the pillar, the more strained
    }
    if (piece.k === 0 && isOpenSky(i, piece)) return (piece.slab.to - piece.slab.from) * step > WIDE_SLAB ? MOUTH_STRAIN : Infinity;
    return Math.min(Infinity, ...others.filter(next => hangTogether(next, piece)).map(next => next.strain));
  };
  const carry = (n, way) => {
    let changed = false;
    for (const piece of hanging[n]) {
      const strain = supportFrom(piece, first + n + way, way, hanging[n + way] || []) + piece.cost;
      if (strain < piece.strain - 1e-6) { piece.strain = strain; changed = true; }
    }
    return changed;
  };
  for (let round = 0, changed = true; changed && round < 12; round++) {
    changed = false;
    for (let n = 0; n < hanging.length; n++) changed = carry(n, -1) || changed;
    for (let n = hanging.length - 1; n >= 0; n--) changed = carry(n, 1) || changed;
  }
}

// Slabs with only a thin pillar between them are one bridge. Notes for each whether it ends in solid rock anywhere, and
// how many points of pillar it has
function findBridges(hanging, first) {
  const whole = slab => (slab.partOf ? whole(slab.partOf) : slab);
  hanging.forEach((pieces, n) => {
    for (const piece of pieces) for (const way of [1, -1]) {
      if (!isSolid(first + n + way, piece)) continue;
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

// How high the room under a piece is: the most that it is over a stretch wider than a shaft. The rock on both sides of a
// shaft is near enough to hold what is over it, so its depth doesn't count. Under a bridge what is beside it may only be
// rubble, and that doesn't help
const SHAFT = 20; // The widest, in points
const UNEVEN = 1.15; // A floor that is only this much deeper in places is rough, and not a shaft
function roomHeight(hanging, { bottom, tall, bridge }, n) {
  const heights = [];
  for (let m = n - SHAFT; m <= n + SHAFT; m++) {
    const near = (hanging[m] || []).filter(piece => Math.abs(piece.bottom - bottom) < 70).map(piece => piece.tall);
    heights.push(near.length ? Math.max(...near) : bridge.isHeld ? 0 : tall);
  }
  let highest = 0;
  for (let from = 0; from <= SHAFT; from++) highest = Math.max(highest, Math.min(...heights.slice(from, from + SHAFT + 1)));
  return Math.min(tall, highest * UNEVEN);
}

// How strained a roof is that the rock in front and behind helps to carry. A bridge without solid rock at either end is the
// worse the longer it is, or a hill could stand on nothing. It gives way in the middle, and the rubble holds up the rest
function roomStrain({ top, bottom, bridge: { from, to, isHeld, pillars = 0 } }, n, tall) {
  const free = isHeld ? 0 : Math.max(0, to - from - 3 * pillars) * surfaceStep();
  const offMiddle = Math.abs(n - (from + to) / 2) / Math.max(1, (to - from) / 2);
  return (tall / TALLEST_ROOM) * (1 + 10 / (bottom - top)) + (free / LONGEST_BRIDGE) * Math.max(0, 1 - 2 * offMiddle);
}

// The rock over a way in falls if the opening is too tall. So does a horn, where the roof rises steeply towards the open
function findBrows(hanging, first) {
  hanging.forEach((pieces, n) => {
    const piece = pieces[0];
    if (!piece || !(isOpenSky(first + n - 1, piece) || isOpenSky(first + n + 1, piece))) return;
    const inwards = isOpenSky(first + n - 1, piece) ? 8 : -8, behind = (hanging[n + inwards] || [])[0];
    const isHorn = piece.tall > 110 && behind && behind.bottom - piece.bottom > 25;
    if (piece.tall <= TALLEST_BROW && !isHorn) return;
    piece.strain = Math.max(piece.strain, 2);
    piece.fallsWhole = true; // Or it would drag the roof behind it up with it
  });
}

// --- Falling ---
const FALL_EVERY = 4;     // Steps between one lot of falling rock and the next
const CREAKS = 9;         // How many times it only trickles dust first, as a warning
let lastRumble = -100;

function updateFallingRock() {
  if (!groundChanges.loose.length || gameFrame % FALL_EVERY) return;
  const stretches = [];
  for (const found of groundChanges.loose.map(hollowStretch).sort((a, b) => a.first - b.first)) {
    const before = stretches[stretches.length - 1];
    if (before && found.first <= before.last + 1) before.last = Math.max(before.last, found.last);
    else stretches.push(found);
  }
  groundChanges.loose = [];
  for (const { first, last } of stretches) if (fallIn(first, last)) groundChanges.loose.push({ first, last });
}

// One lot of falling rock. Returns whether there may be more to come
function fallIn(first, last) {
  const step = surfaceStep(), shaking = earthquakeManager.isShaking || tectonicShiftManager.isShaking ? 0.95 : 1;
  const tops = topsAround(first, last), wereInside = allBuilt().filter(({ pos }) => isUnderground(pos));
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
  rockMoved(first, last, tops);
  buryBuilt(wereInside);
  settleOnSurface(); // They are lifted by the rubble, or sink with the ground
  const { roof, floor } = airAt(thePlayer().pos);
  if (roof !== SKY && floor - roof < thePlayer().size * 0.9) energy -= 10000; // Buried
  return true;
}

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
  crushBuilt(x, from, to, amount);
  const { pos, size } = thePlayer();
  if (Math.abs(wrapDx(pos.x - x)) < size / 2 && pos.y > from - size && pos.y < to + size) energy -= amount * 7;
}
