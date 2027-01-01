// How aliens find their way: over the hills, in and out of caves, and never through rock.

const nodeKey = (i, k) => (((i % (moonSurface.length - 1)) + moonSurface.length - 1) % (moonSurface.length - 1)) * 16 + k;

// The airs that open into air k of point i, as { i, k }. See caves.js for what an air is
function airsBeside(i, k) {
  const here = airsAt(surfacePoint(i))[k], found = [];
  for (const way of [1, -1]) {
    const next = airsAt(surfacePoint(i + way));
    const group = joinedAirs(surfacePoint(i), surfacePoint(i + way)).find(({ a }) => a.some(air => air.roof === here.roof));
    for (const air of group.b) found.push({ i: i + way, k: next.findIndex(({ roof }) => roof === air.roof) });
  }
  return found;
}

// The way through the caves to somewhere, from everywhere it can be reached. For each air: the next one, and how far it is.
// `mouths` are the places where the way comes in from the open
function wayThrough(starts) {
  const ways = new Map(starts.map(({ i, k }) => [nodeKey(i, k), { i, k, next: null, far: 0 }])), mouths = [];
  for (let queue = [...ways.values()]; queue.length;) {
    const later = [];
    for (const here of queue) {
      if (here.k === 0 && here.next) { mouths.push(here); continue; }
      for (const { i, k } of airsBeside(here.i, here.k)) {
        if (ways.has(nodeKey(i, k))) continue;
        const way = { i, k, next: here, far: here.far + 1 };
        ways.set(nodeKey(i, k), way);
        later.push(way);
      }
    }
    queue = later;
  }
  return { ways, mouths, frame: gameFrame };
}

const knownWays = new Map(); // By where they lead to. They soon go out of date, as everything moves
function wayLeadingTo(name, findStarts) {
  const known = knownWays.get(name);
  if (known && gameFrame >= known.frame && gameFrame - known.frame < 20) return known;
  for (const [other, { frame }] of knownWays) if (gameFrame < frame || gameFrame - frame >= 20) knownWays.delete(other);
  const way = wayThrough(findStarts());
  knownWays.set(name, way);
  return way;
}

// Which air of the nearest point something is in
function airNumberAt(pos) {
  const i = Math.round(longitude(pos.x) / surfaceStep()), airs = airsAt(surfacePoint(i));
  let best = 0, nearest = Infinity;
  airs.forEach(({ roof, floor }, k) => {
    const away = Math.max(roof - pos.y, pos.y - floor, 0);
    if (away < nearest) { nearest = away; best = k; }
  });
  return { i, k: best };
}

// Every opening from a cave to the sky
function openings() {
  const found = [];
  for (let i = 0; i < moonSurface.length - 1; i++) {
    if (isAnyHollow(surfacePoint(i)) || !(isAnyHollow(surfacePoint(i - 1)) || isAnyHollow(surfacePoint(i + 1)))) continue;
    if (airsBeside(i, 0).some(({ k }) => k > 0)) found.push({ i, k: 0 });
  }
  return found;
}

function hasClearView(from, to) {
  const dx = wrapDx(to.x - from.x), dy = to.y - from.y, steps = Math.ceil(Math.hypot(dx, dy) / 9);
  for (let n = 1; n < steps; n++) if (isRock({ x: from.x + (dx * n) / steps, y: from.y + (dy * n) / steps })) return false;
  return true;
}

// Where to fly now to get to a goal in the end. It is the goal itself if nothing is in the way
function wayTo(flyer, goal) {
  const { pos } = flyer, isInside = isUnderground(pos), isGoalInside = isUnderground(goal);
  if (!isInside && !isGoalInside) return wayOver(flyer, goal);
  if (worldDist(pos, goal) < 700 && hasClearView(pos, goal)) return goal;

  const step = surfaceStep(), end = airNumberAt(goal);
  const { ways, mouths } = isGoalInside ? wayLeadingTo(nodeKey(end.i, end.k), () => [end]) : wayLeadingTo('out', openings);
  const start = airNumberAt(pos);
  let here = start.k > 0 ? ways.get(nodeKey(start.i, start.k)) : null;
  if (!here && !isInside) {
    let nearest = Infinity;
    for (const mouth of mouths) {
      const far = Math.abs(wrapDx(mouth.i * step - pos.x)) + mouth.far * step;
      if (far < nearest) { nearest = far; here = mouth; }
    }
    if (here) { // First to just outside it
      const { roof, floor } = airsAt(surfacePoint(here.next.i))[here.next.k], out = Math.sign(here.i - here.next.i) * 25;
      const outside = createVector(wrapX(here.i * step + out), (Math.max(roof, floor - 120) + floor) / 2);
      if (Math.abs(wrapDx(outside.x - pos.x)) > 35 || Math.abs(outside.y - pos.y) > 30) return wayOver(flyer, outside);
    }
  }
  if (!here) return isInside ? pos.copy() : wayOver(flyer, createVector(goal.x, getCachedSurfaceYAtX(goal.x) - 130)); // There is no way
  for (let n = 0; n < 5 && here.next; n++) here = here.next;
  const { roof, floor } = airsAt(surfacePoint(here.i))[here.k];
  return createVector(wrapX(here.i * step), roof === SKY ? Math.min(pos.y, floor - flyer.size) : (roof + floor) / 2);
}

// Climbs early enough to clear the hills
function wayOver({ pos, size }, goal) {
  const dx = wrapDx(goal.x - pos.x), way = Math.sign(dx) || 1, lowest = getCachedSurfaceYAtX(goal.x) - size * 0.4;
  const y = Math.min(goal.y, lowest), wanted = (y - pos.y) / Math.max(Math.abs(dx), 1);
  let slope = wanted;
  for (let ahead = 20; ahead < Math.min(Math.abs(dx), 260); ahead += 20) {
    slope = Math.min(slope, (getCachedSurfaceYAtX(pos.x + way * ahead) - size / 2 - 12 - pos.y) / ahead);
  }
  if (slope < wanted) return createVector(pos.x + way * 50, pos.y + slope * 50);
  return goal.y - y < size ? goal : createVector(goal.x, y); // What is on the ground is always a little lower than they can go
}

// Rock stops them. They slide along it, and work their way out if it has come down on them
function keepAliensOutOfRock() {
  for (const flyer of flyingAliens()) {
    const { pos, vel } = flyer, radius = flyer.size * 0.4, was = flyer.wasAt || pos.copy();
    const clearAt = x => {
      const { roof, floor } = airAt({ x, y: pos.y });
      return floor - roof < radius * 2 ? (roof + floor) / 2 : constrain(pos.y, roof + radius, floor - radius);
    };
    const moved = wrapDx(pos.x - was.x), most = 4 + 3 * Math.abs(moved) + Math.abs(vel.y); // Enough for any ordinary slope
    let y = clearAt(pos.x);
    if (Math.abs(y - pos.y) > most) { // It flew against something steep
      pos.x -= moved;
      vel.x *= -0.3;
      y = clearAt(pos.x);
    }
    if (y !== pos.y) {
      if ((y - pos.y) * vel.y < 0) vel.y *= -0.3;
      pos.y += constrain(y - pos.y, -most, most);
    }
    flyer.wasAt = pos.copy();
  }
}
