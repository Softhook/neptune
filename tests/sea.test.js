// What is different in the water
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

// Sends the ship down into the middle of the sea, in still air
const DIVE = `(speed, angle = -PI / 2) => {
  Alien.aliens.forEach(alien => alien.pos.x = sea.x + worldWidth / 2);
  ship.isLanded = false; ship.angle = angle; ship.pos.set(sea.x, SEA_LEVEL - 60); ship.vel.set(0, speed);
}`;
const calm = `n => { let deepest = 0; for (let i = 0; i < n; i++) { wind.set(0, 0); Lab.step(1); deepest = Math.max(deepest, ship.pos.y); } return deepest; }`;

describe('the sea', { concurrency: 4 }, () => {
  test('a ship that falls in is not wrecked, and floats up again', play(async ({ run }) => {
    const r = await run(([dive, steps]) => {
      dive = eval(dive); steps = eval(steps);
      const before = energy;
      dive(6);
      const deepest = steps(60), splashed = Splash.all.length;
      steps(700);
      return { deepest: deepest - SEA_LEVEL, splashed, lost: before - energy, at: ship.pos.y - SEA_LEVEL, speed: ship.vel.mag(), gameState, landed: ship.isLanded };
    }, [DIVE, calm]);
    assert.equal(r.gameState, 'playing');
    assert.ok(r.splashed > 0 && r.deepest > 30, JSON.stringify(r));
    assert.ok(Math.abs(r.at) < 10 && r.speed < 0.5 && !r.landed, `it does not float: ${JSON.stringify(r)}`);
  }));

  test('the ship can take off from the water, and is slower under it', play(async ({ run }) => {
    const r = await run(([dive, steps]) => {
      dive = eval(dive); steps = eval(steps);
      dive(0, PI / 2);
      Lab.down('UP');
      steps(200);
      const under = ship.vel.mag();
      Lab.up('UP');
      const down = ship.pos.y - SEA_LEVEL, landed = ship.isLanded;
      dive(0); ship.pos.y = SEA_LEVEL;
      Lab.down('UP');
      steps(60);
      Lab.up('UP');
      return { under, down, landed, up: ship.pos.y - SEA_LEVEL, gameState };
    }, [DIVE, calm]);
    assert.ok(r.down > 80 && r.under < 2.5, JSON.stringify(r));
    assert.ok(r.up < -60 && r.gameState === 'playing', JSON.stringify(r));
  }));

  test('hitting the seabed at speed still wrecks it', play(async ({ run }) => {
    assert.equal(await run(() => { ship.isLanded = false; ship.pos.set(sea.x, getSurfaceYAtX(sea.x) - 14); ship.vel.set(0, 9); Lab.step(3); return gameState; }), 'gameOver');
  }));

  test('bombs sink slowly and go off on the seabed, with a bigger blast and a smaller crater', play(async ({ run }) => {
    const r = await run(() => {
      const drop = x => {
        const ground = getSurfaceYAtX(x), bomb = new Bomb(createVector(x, topAt(x) - 80), createVector(0, 2), 10);
        bombs = [bomb];
        let steps = 0, slowest = Infinity;
        for (; bombs.length && steps < 600; steps++) { energy = baseEnergy; wind.set(0, 0); Lab.step(1); if (bomb.isWet && bombs.length) slowest = bomb.vel.y; }
        return { steps, slowest, above: ground - bomb.pos.y, crater: getSurfaceYAtX(x) - ground, blast: bomb.explosionRadius };
      };
      Alien.aliens.forEach(alien => alien.pos.x = sea.x + 2500);
      const wet = drop(sea.x), splashes = Splash.all.length;
      return { wet, splashes, dry: drop(MoonBase.moonBases[0].pos.x + 90) };
    });
    assert.ok(r.wet.above < 20 && r.wet.slowest < 1.5 && r.wet.steps > r.dry.steps * 2, JSON.stringify(r));
    assert.ok(r.wet.blast > r.dry.blast * 1.5 && r.wet.crater < r.dry.crater && r.splashes > 0, JSON.stringify(r));
  }));

  test('bullets do not get far under water', play(async ({ run }) => {
    const far = await run(() => {
      const bullet = Bullet.addBullet(createVector(sea.x, SEA_LEVEL + 40), createVector(10, 0), 5, true) || Bullet.activeObjects.at(-1);
      Lab.step(60);
      return { went: wrapDx(bullet.pos.x - sea.x), left: Bullet.activeObjects.includes(bullet) };
    });
    assert.ok(far.went > 20 && far.went < 120 && !far.left, JSON.stringify(far));
  }));

  test('meteors are put out, and leave no crater', play(async ({ run }) => {
    const r = await run(() => {
      const ground = getSurfaceYAtX(sea.x);
      wind.set(0, 0);
      Meteor.meteors = [new Meteor(createVector(sea.x, SEA_LEVEL - 60), createVector(0, 5), 20)];
      Lab.step(40);
      return { left: Meteor.meteors.length, dug: getSurfaceYAtX(sea.x) - ground, splashes: Splash.all.length, explosions: explosions.length };
    });
    assert.deepEqual(r, { left: 0, dug: 0, splashes: 1, explosions: 0 });
  }));

  test('what needs dry land is never put in the sea', play(async ({ run }) => {
    const r = await run(() => {
      const wet = [];
      for (let i = 0; i < 40; i++) {
        placePodOnSurface();
        Nest.nests = [];
        Nest.createNests(3);
        for (const [name, thing] of [['pod', pod], ...Nest.nests.map(nest => ['nest', nest])]) if (waterDepth(thing.pos.x)) wet.push(name);
      }
      for (const center of AlienPlant.clusterCenters) if (waterDepth(center.x)) wet.push('plants');
      BuildBaseMission.requiredBases = 7;
      for (const spot of BuildBaseMission.spots()) if (waterDepth(spot)) wet.push('mission');
      money = 1e6;
      const bases = MoonBase.moonBases.length, before = money;
      MoonBase.deploy({ x: sea.x, y: 0 });
      if (MoonBase.moonBases.length !== bases || money !== before) wet.push('base');
      BuildBaseMission.missionStartBaseIds = MoonBase.moonBases.map(({ id }) => id);
      const empty = BuildBaseMission.checkBaseDistribution();
      for (const spot of BuildBaseMission.spots()) MoonBase.deploy({ x: spot, y: 0 });
      return { wet, empty, done: BuildBaseMission.checkBaseDistribution() };
    });
    assert.deepEqual(r, { wet: [], empty: false, done: true });
  }));

  test('bases can be built in pits near the sea and in caves under it, and a canyon dug into the sea fills up', play(async ({ run }) => {
    const r = await run(() => {
      const found = [], middle = landmarks.find(({ kind }) => kind === 'sea').x, shore = sea.right;
      const pit = (from, to, deep) => { for (let x = from; x <= to; x += 30) for (let y = getSurfaceYAtX(x); y < deep; y += 30) digRock({ x, y }, 45); };
      const build = pos => {
        const before = MoonBase.moonBases.length;
        money = 1e4;
        MoonBase.deploy(pos);
        return MoonBase.moonBases.length - before;
      };
      const start = middle + shore + 260;
      pit(start, start + 120, 1100);
      found.push(['pit', waterDepth(start + 60), build({ x: start + 60, y: 700 }), sea.right - shore]);
      const spot = { x: middle - 100, y: 1300 }; // A cave well below the seabed
      for (let x = spot.x - 150; x <= spot.x + 150; x += 15) digRock({ x, y: spot.y }, 50);
      found.push(['cave', isUnderground(spot), waterDepth(spot.x) > 0, submersion({ pos: spot, size: 20 }), build(spot)]);
      found.push(['seabed', build({ x: middle + 200, y: 800 })]);
      pit(middle + shore - 100, middle + shore + 900, 1000); // Now it does join up
      const edge = middle + sea.right;
      found.push(['canyon', waterDepth(start + 60) > 100, sea.right > shore + 850, getSurfaceYAtX(edge + 10) <= SEA_LEVEL + 15]);
      return found;
    });
    assert.deepEqual(r, [['pit', 0, 1, 0], ['cave', true, true, 0, 1], ['seabed', 0], ['canyon', true, true, true]]);
  }));

  test('the sea is the same after saving and loading', play(async ({ run }) => {
    const r = await run(() => {
      const before = JSON.stringify([sea, landmarks]);
      ship.isLanded = false; ship.pos.set(sea.x, SEA_LEVEL + 50); ship.vel.set(0, 0);
      GameStateManager.saveGame();
      landmarks = []; findShores();
      const gone = sea;
      GameStateManager.loadGame();
      return { gone, same: JSON.stringify([sea, landmarks]) === before, deep: ship.pos.y - SEA_LEVEL };
    });
    assert.deepEqual(r, { gone: null, same: true, deep: 50 });
  }));

  test('bombing the shore lets the water in', play(async ({ run }) => {
    const r = await run(() => {
      const shore = sea.x + sea.right;
      for (let i = 0; i < 12; i++) digCrater({ x: shore + 15, y: getSurfaceYAtX(shore + 15) }, 90, 25);
      return { wet: waterDepth(shore + 15), end: Math.abs(getSurfaceYAtX(sea.x + sea.right) - SEA_LEVEL) };
    });
    assert.ok(r.wet > 10 && r.end < 15, JSON.stringify(r));
  }));
});
