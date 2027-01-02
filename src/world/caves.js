// Ground that can be hollow, and what there is to know about it: where its rock is, what is under something, and where a
// cave can be entered. digging.js makes the caves, caveIns.js brings them down, and caves3d.js draws them.
//
// At the very bottom lies bedrock. Nothing digs into it, cracks it or moves it, and it is drawn as something else, so that
// it is clear why it won't give way.
//
// Each point of moonSurface lists where its rock starts and stops, from the top down. y is the top, as it always was.
// If anything has been dug out below that, there is also hollows, a list of { roof, floor } from the top down. There is
// no other record of the ground, so the surface and the caves can't disagree.
//
// Below, an "air" is one of the gaps in a point's rock: the sky, or a hollow.

const SKY = -1e6;

// The top of the bedrock, in gentle waves that go round the world without a seam. caves3d.js draws the same ones
const BEDROCK = { level: 1872, waves: [{ high: 5, laps: 9, turn: 0 }, { high: 3, laps: 23, turn: 1 }] };
const HIGHEST_BEDROCK = BEDROCK.waves.reduce((y, { high }) => y - high, BEDROCK.level);
const bedrockAt = x => BEDROCK.waves.reduce((y, { high, laps, turn }) => y + high * Math.sin((x / worldWidth) * TWO_PI * laps + turn), BEDROCK.level);
const isBedrock = (x, y) => y > HIGHEST_BEDROCK - 2 && y > bedrockAt(x) - 2; // Whether ground this high is the bedrock itself

const airsAt = ({ y, hollows }) => [{ roof: SKY, floor: y }, ...(hollows || [])];
const isAnyHollow = point => Boolean(point.hollows && point.hollows.length);

function setAirs(point, airs) {
  const [sky, ...hollows] = airs.sort((a, b) => a.roof - b.roof);
  point.y = sky.floor;
  point.hollows = hollows.length ? hollows.map(({ roof, floor }) => ({ roof, floor })) : null;
}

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

// The airs that open into air k of point i, as { i, k }.
function airsBeside(i, k) {
  const here = airsAt(surfacePoint(i))[k], found = [];
  for (const way of [1, -1]) {
    const next = airsAt(surfacePoint(i + way));
    const group = joinedAirs(surfacePoint(i), surfacePoint(i + way)).find(({ a }) => a.some(air => air.roof === here.roof));
    for (const air of group.b) found.push({ i: i + way, k: next.findIndex(({ roof }) => roof === air.roof) });
  }
  return found;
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

// --- Ways in ---
let caveMouths = []; // { x, y, way }, where way is 1 if the cave lies to the right of it. Only those worth flying into
function findCaveMouths() {
  const step = surfaceStep(), count = moonSurface.length - 1;
  caveMouths = [];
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

// There is no wind in a cave
const windAt = pos => (isUnderground(pos) ? createVector() : wind.copy());

// Whether something is inside a cave, or about to go in
const isAtCave = (pos, reach) => isUnderground(pos)
  || caveMouths.some(mouth => Math.abs(wrapDx(pos.x - mouth.x)) < reach && Math.abs(pos.y - mouth.y) < reach * 0.8);
