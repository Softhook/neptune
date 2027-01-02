// What is different for the turrets, shields, bases and walkers in caves: whether there is room for them, and what
// falling rock does to them. They stand on the floor of the cave, see settleOnSurface.

const BASE_ROOM = 70;     // How high a cave has to be for a base, with its mast and room to land on it
const BASE_UNEVEN = 25;   // How far the floor under it can go up or down
const CRUSHING = 40;      // This much rock falling on all of something destroys it

const allBuilt = () => [...MoonBase.moonBases, ...turrets, ...Shield.shields, ...WalkerRobot.walkers];
const widthOf = built => built.width || built.size || 20;
const fullHealth = built => built.maxHealth || (built instanceof Turret ? Turret.defaultHealth : 100);

// Why a base can't stand in the cave at a place, or null if it can
function whyNoBase(pos) {
  const middle = airAt(pos).floor;
  for (const way of [1, -1]) {
    let y = middle - 10;
    for (let away = 0; away <= MoonBase.BASE_WIDTH / 2; away += surfaceStep()) {
      const { roof, floor } = airAt({ x: pos.x + way * away, y });
      if (middle - roof < BASE_ROOM || floor - roof < BASE_ROOM / 2) return 'There is not enough room for a base in here';
      if (Math.abs(floor - middle) > BASE_UNEVEN) return 'The ground is too uneven for a base in here';
      y = floor - 10;
    }
  }
  return null;
}

// Rock comes down at x, from one height to another
function crushBuilt(x, from, to, amount) {
  for (const built of allBuilt()) {
    const wide = widthOf(built);
    if (Math.abs(wrapDx(built.pos.x - x)) > wide / 2 || built.pos.y < from || built.pos.y > to + 30) continue;
    built.health -= (fullHealth(built) * amount * surfaceStep()) / (wide * CRUSHING);
  }
}

// After rock has fallen: whatever of these was in a cave that has filled up is gone
function buryBuilt(wereInside) {
  for (const built of wereInside) {
    const { roof, floor } = airAt(built.pos);
    if (isFarBelow(built.pos, floor) || (roof !== SKY && floor - roof < 20)) built.health = 0;
  }
}

// Whether the nearest ground is so far above something that it can only be inside the rock
const isFarBelow = (pos, ground) => pos.y - ground > 60;
