// The sea. It fills the landmark of that name up to SEA_LEVEL, between two shores that move when the ground does.
//
// Water is not ground: things fall through it to the seabed, but slowly, and the ship floats. Each thing that can
// get wet calls wade() once a step, which says how deep in it is and makes the splash.

const SEA_LEVEL = 760;
const SEA_SHORE = 712; // How high the land around it is

let sea = null; // { x, left, right }: its middle, and how far away the shores are. Left is negative

// Call after the ground has changed
function findShores() {
  const middle = landmarks.find(({ kind }) => kind === 'sea');
  sea = null;
  if (!middle) return;
  const shore = way => {
    const isWet = away => getSurfaceYAtX(middle.x + way * away) > SEA_LEVEL;
    let away = middle.reach;
    if (isWet(away)) while (isWet(away) && away < middle.reach + 600) away += 5; // Something has dug the shore away
    else while (!isWet(away) && away > 0) away -= 5;
    return away;
  };
  const left = shore(-1),
    right = shore(1);
  if (left + right > 0) sea = { x: middle.x, left: -left, right };
}

// How deep the water is at x. 0 on land
function waterDepth(x) {
  if (!sea) return 0;
  const along = wrapDx(x - sea.x);
  return along < sea.left || along > sea.right ? 0 : Math.max(0, getCachedSurfaceYAtX(x) - SEA_LEVEL);
}

// The height of whatever is on top at x, water or ground
const topAt = x => getCachedSurfaceYAtX(x) - waterDepth(x);

// How far the waves lift the water at x just now. water3d.js draws the same waves
const waveAt = x => 2.4 * Math.sin(gameFrame * 0.035 + wrapDx(x - sea.x) * 0.018) + 1.3 * Math.sin(gameFrame * 0.021 - wrapDx(x - sea.x) * 0.031);

// How much of something is under water, from 0 to 1
function submersion({ pos, size }) {
  if (!waterDepth(pos.x)) return 0;
  return constrain((pos.y + size / 2 - SEA_LEVEL + waveAt(pos.x)) / size, 0, 1);
}

// Slows something in the water, and splashes when it goes in or comes out. drag is how much of its speed it loses
// each step when it is all the way under. Returns how much of it is under water
function wade(thing, drag, splash = 1) {
  const under = submersion(thing),
    isWet = under > 0.5;
  if (thing.isWet !== undefined && isWet !== thing.isWet) {
    const power = (thing.size * Math.abs(thing.vel.y) * splash) / 45;
    if (power > 0.15) Splash.add(thing.pos.x, power);
  }
  thing.isWet = isWet;
  if (under) thing.vel.mult(1 - drag * under);
  return under;
}

// The nearest place to x that is not in the water
function dryLand(x) {
  const room = 60; // And not right on the edge
  if (!sea) return x;
  const along = wrapDx(x - sea.x);
  if (along < sea.left - room || along > sea.right + room) return x;
  return x - along + (along < (sea.left + sea.right) / 2 ? sea.left - room : sea.right + room);
}

// Water thrown up where something went in. power is about 1 for a bomb
class Splash {
  static all = [];

  static add(x, power) {
    if (Splash.all.length > 40) Splash.all.shift();
    const strength = Math.min(power, 5);
    Splash.all.push({ x, y: SEA_LEVEL, power: strength, age: 0, lasts: 40 + 22 * Math.sqrt(strength), seed: Math.floor(random(10000)) });
    if (strength > 0.4) soundManager.play('splash');
  }

  // Drops and where they are now, for drawing
  static drops({ x, y, power, age, lasts, seed }) {
    const reach = Math.sqrt(power);
    return Array.from({ length: Math.round(14 + 20 * reach) }, (_, i) => {
      const a = Maths3D.hash(seed + i),
        b = Maths3D.hash(seed + i * 3 + 1);
      const up = (1.2 + 2.6 * b) * reach,
        fall = 0.09;
      return { x: x + (a - 0.5) * 3 * reach * age * (1.2 - b * 0.7), y: y - up * age + (fall * age * age) / 2, size: (2 + 3.6 * a) * Math.min(1.6, reach) * (1 - age / lasts) };
    }).filter(drop => drop.y <= y);
  }

  static update() {
    for (const splash of Splash.all) splash.age++;
    Splash.all = Splash.all.filter(({ age, lasts }) => age < lasts);
  }
}

// They rise to the surface and are gone
class Bubble {
  static all = [];

  static add(pos, size = random(2, 5)) {
    if (Bubble.all.length < 200) Bubble.all.push({ pos: createVector(pos.x + random(-4, 4), pos.y + random(-4, 4)), size, sway: random(TWO_PI) });
  }

  // A few from everything that is moving under water
  static trail(thing, every) {
    if (thing.isWet && gameFrame % every === 0) Bubble.add(thing.pos);
  }

  static update() {
    for (const { pos, size, sway } of Bubble.all) {
      pos.y -= 0.35 + size * 0.12;
      pos.x += 0.3 * Math.sin(gameFrame * 0.09 + sway);
    }
    Bubble.all = Bubble.all.filter(({ pos }) => pos.y > SEA_LEVEL + 3 && waterDepth(pos.x));
  }
}

function updateSea() {
  Splash.update();
  Bubble.update();
}

// For the 2D look. The 3D one is in render3d/water3d.js
function drawSea() {
  if (!sea) return;
  const x = wrapX(sea.x);
  noStroke();
  fill(0, 90, 130, 150);
  beginShape();
  for (let away = sea.left; away <= sea.right; away += 10) vertex(x + away, SEA_LEVEL - waveAt(x + away));
  for (let away = sea.right; away >= sea.left; away -= 10) vertex(x + away, Math.max(SEA_LEVEL, getCachedSurfaceYAtX(x + away)));
  endShape(CLOSE);
  fill(210, 235, 245, 200);
  for (const splash of Splash.all) for (const drop of Splash.drops(splash)) ellipse(wrapX(drop.x), drop.y, drop.size * 2);
  fill(210, 235, 245, 110);
  for (const { pos, size } of Bubble.all) ellipse(wrapX(pos.x), pos.y, size * 2);
}
