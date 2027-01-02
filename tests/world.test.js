// The looped world, the ground and the camera
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

describe('the world', { concurrency: 4 }, () => {
  test('distances are measured the short way round', play(async ({ run }) => {
    const r = await run(() => ({
      short: wrapDx(worldWidth - 100), back: wrapDx(100 - worldWidth), lap: wrapDx(5 * worldWidth + 7),
      far: worldDist({ x: 50, y: 0 }, { x: worldWidth - 50, y: 0 }),
      touching: overlaps({ pos: { x: 2, y: 0 }, size: 10 }, { pos: { x: worldWidth - 2, y: 0 }, size: 10 }),
      apart: overlaps({ pos: { x: 6, y: 0 }, size: 10 }, { pos: { x: worldWidth - 6, y: 0 }, size: 10 }),
      toward: vectorTo({ x: 10, y: 5 }, { x: worldWidth - 10, y: 8 }).x, longitude: longitude(-10) - worldWidth
    }));
    assert.deepEqual(r, { short: -100, back: 100, lap: 7, far: 100, touching: true, apart: false, toward: -20, longitude: -10 });
  }));

  test('the ground joins up, and is the same on every lap', play(async ({ run }) => {
    const r = await run(() => {
      const gaps = [];
      for (let x = -worldWidth; x < 2 * worldWidth; x += 37) gaps.push(Math.abs(getSurfaceYAtX(x) - getSurfaceYAtX(x + worldWidth)));
      return { first: moonSurface[0].y, last: moonSurface.at(-1).y, worst: Math.max(...gaps), step: Math.abs(getSurfaceYAtX(-0.01) - getSurfaceYAtX(0.01)) };
    });
    assert.equal(r.first, r.last);
    assert.ok(r.worst < 1e-6, `laps differ by ${r.worst}`);
    assert.ok(r.step < 0.1);
  }));

  test('the quick way to look up the ground follows digging', play(async ({ run }) => {
    const r = await run(() => {
      const x = 4012, before = getCachedSurfaceYAtX(x);
      digCrater({ x: 4000, y: getSurfaceYAtX(4000) }, 60, 25);
      return { before, cached: getCachedSurfaceYAtX(x), exact: getSurfaceYAtX(x) };
    });
    assert.ok(r.cached > r.before + 5, 'the crater is there');
    assert.ok(Math.abs(r.cached - r.exact) < 2);
  }));

  test('a crater at the seam is dug on both sides of it', play(async ({ run }) => {
    const r = await run(() => {
      const left = getSurfaceYAtX(-10), right = getSurfaceYAtX(10);
      digCrater({ x: 0, y: getSurfaceYAtX(0) }, 60, 25);
      return { left: getSurfaceYAtX(-10) - left, right: getSurfaceYAtX(10) - right, ends: moonSurface[0].y - moonSurface.at(-1).y };
    });
    assert.ok(r.left > 2 && r.right > 2, JSON.stringify(r));
    assert.equal(r.ends, 0);
  }));

  test('the ground never closes off the sky, or sinks out of sight', play(async ({ run }) => {
    const r = await run(() => {
      for (let i = 0; i < 25; i++) { tectonicShiftManager.start(); tectonicShiftManager.isShaking = false; }
      const spike = new DiamondRain(createVector(3000, 0), createVector(0, 0), 15);
      for (let i = 0; i < 60; i++) spike.buildSurface();
      const heights = moonSurface.map(point => point.y);
      return { top: Math.min(...heights), bottom: Math.max(...heights), height };
    });
    assert.ok(r.top >= 150 && r.bottom <= r.height, JSON.stringify(r));
  }));

  // The steepest place, as height over distance
  const steepest = `Math.max(...moonSurface.slice(1).map((point, i) => Math.abs(point.y - moonSurface[i].y) / (point.x - moonSurface[i].x)))`;

  for (const seed of [1, 2, 3, 4]) {
    test(`new ground is hills, not spikes, with seed ${seed}`, play({ seed }, async ({ run }) => {
      const r = await run(steepest => {
        const heights = moonSurface.map(point => point.y), base = MoonBase.moonBases[0];
        const under = [-50, 0, 50].map(x => getSurfaceYAtX(base.pos.x + x));
        return { steepest: eval(steepest), tallest: Math.min(...heights), lowest: Math.max(...heights), height, tilt: Math.max(...under) - Math.min(...under) };
      }, steepest);
      assert.ok(r.steepest < 2.21, `the ground is as steep as ${r.steepest}`);
      assert.ok(r.lowest - r.tallest > 120 && r.lowest <= r.height - 30, JSON.stringify(r));
      assert.ok(r.tilt < 20, `the ground under the base drops by ${r.tilt}`);
    }));
  }

  for (const seed of [1, 2, 3]) {
    test(`every world has a sea and some other landmarks, apart from each other, with seed ${seed}`, play({ seed }, async ({ run }) => {
      const r = await run(() => {
        const kinds = landmarks.map(({ kind }) => kind);
        return {
          kinds, twice: kinds.length - new Set(kinds).size,
          gap: Math.min(...landmarks.flatMap((a, i) => landmarks.slice(i + 1).map(b => Math.abs(wrapDx(a.x - b.x)) - a.reach - b.reach))),
          named: landmarks.every(({ x }) => MapLabel.labels.some(label => label.type === 'landmark' && Math.abs(wrapDx(label.pos.x - x)) < 1)),
          base: landmarkAt(MoonBase.moonBases[0].pos.x), depth: waterDepth(sea.x), wide: sea.right - sea.left,
          shores: [sea.left, sea.right].map(away => Math.abs(getSurfaceYAtX(sea.x + away) - SEA_LEVEL)), beyond: [sea.left - 20, sea.right + 20].map(away => waterDepth(sea.x + away))
        };
      });
      assert.ok(r.kinds.includes('sea') && r.kinds.length >= 5 && r.twice === 0, JSON.stringify(r.kinds));
      assert.ok(r.gap >= 0, `two overlap by ${-r.gap}`);
      assert.ok(r.depth > 100 && r.wide > 700, JSON.stringify(r));
      assert.ok(r.shores.every(height => height < 12), `the water ends ${r.shores} from the ground`);
      assert.deepEqual(r.beyond, [0, 0]);
      assert.ok(r.named, 'they have names');
      assert.equal(r.base, null, 'the first base is in ordinary country');
    }));
  }

  test('nothing makes the ground too steep', play(async ({ run }) => {
    const r = await run(steepest => {
      for (let i = 0; i < 20; i++) {
        digCrater({ x: 4000, y: getSurfaceYAtX(4000) }, 60, 25);
        new DiamondRain(createVector(6000, 0), createVector(0, 0), 5).buildSurface();
      }
      for (let i = 0; i < 10; i++) tectonicShiftManager.start();
      tectonicShiftManager.isShaking = false;
      return eval(steepest);
    }, steepest);
    assert.ok(r < 2.21, `the ground is as steep as ${r}`);
  }));

  test('everything stays near the camera while the ship goes round', play(async ({ run }) => {
    const r = await run(() => {
      const seen = new WeakSet(); // New things appear anywhere, and are moved on the next step
      let worst = 0, jumps = 0, last = ship.pos.x - cameraOffset;
      for (let i = 0; i < 2400; i++) {
        energy = baseEnergy;
        ship.isLanded = false;
        ship.pos.y = 250;
        ship.vel.set(9, 0);
        Lab.step(1);
        const middle = cameraOffset + width / 2;
        for (const thing of [...Alien.aliens, ...Nest.nests, ...MoonBase.moonBases, ...AlienPlant.plants]) {
          const lean = thing.isAnchoredToReed ? 300 : 0; // It goes where the tip of its reed is, and it is the root that stays near
          if (seen.has(thing)) worst = Math.max(worst, Math.abs(thing.pos.x - middle) - lean);
          seen.add(thing);
        }
        const now = ship.pos.x - cameraOffset;
        if (Math.abs(now - last) > 40) jumps++;
        last = now;
      }
      return { laps: ship.pos.x / worldWidth, worst: worst / worldWidth, jumps, playing: gameState };
    });
    assert.ok(r.laps > 2, `went round ${r.laps} times`);
    assert.ok(r.worst < 0.51, `something was ${r.worst} of a lap away`);
    assert.equal(r.jumps, 0);
    assert.equal(r.playing, 'playing');
  }));

  test('what stands on the ground settles when the ground drops', play(async ({ run }) => {
    const r = await run(() => {
      const base = MoonBase.moonBases[0], rig = new DrillRig(createVector(base.pos.x + 150, getCachedSurfaceYAtX(base.pos.x + 150) - 15));
      DrillRig.rigs.push(rig);
      const before = [base.pos.y, rig.pos.y];
      for (const point of moonSurface) point.y += 20;
      settleOnSurface();
      return [base.pos.y - before[0], rig.pos.y - before[1]];
    });
    for (const drop of r) assert.ok(Math.abs(drop - 20) < 2, `dropped by ${drop}`);
  }));

  test('a landed ship stands on its base, not on the rock under it', play(async ({ run }) => {
    const gap = await run(() => { Lab.step(60); return ship.pos.y + ship.size / 2 - MoonBase.moonBases[0].pos.y; });
    assert.ok(Math.abs(gap) < 0.01, `it is ${gap} too low`);
  }));

  test('plants and reeds are never left in the air when the ground under them is dug away', play(async ({ run }) => {
    const r = await run(() => {
      const hold = () => { energy = baseEnergy; ship.isLanded = false; ship.vel.set(0, 0); ship.pos.y = 200; };
      const above = item => getSurfaceYAtX(item.pos.x) - item.pos.y;
      for (let i = 0; i < 3; i++) AlienPlant.createNewCluster();
      WindReed.reeds = AlienPlant.clusterCenters.flatMap(({ x, color }) => [false, true].map(isSunk => new WindReed(createVector(x, getSurfaceYAtX(x) + (isSunk ? 10 : 0)), isSunk, 1, color)));
      WindReed.reeds.forEach((reed, i) => (reed.id = i + 1));
      for (let i = 0; i < 12; i++) AlienPlant.spawnNewPlant();
      const onGround = () => AlienPlant.plants.filter(plant => !plant.isAnchoredToReed);
      const fresh = onGround().map(above), before = WindReed.reeds.map(reed => reed.pos.y);
      for (const { pos } of [...WindReed.reeds]) digCrater({ x: pos.x, y: getSurfaceYAtX(pos.x) }, 120, 70);
      Lab.step(200, hold);
      return { fresh, sunk: WindReed.reeds.slice(0, before.length).map((reed, i) => reed.pos.y - before[i]), reeds: WindReed.reeds.map(above), plants: onGround().map(plant => above(plant) - plant.currentSize / 2) };
    });
    assert.ok(r.fresh.length && Math.max(...r.fresh) < 10, `new plants start ${r.fresh} up`);
    assert.ok(Math.min(...r.sunk) > 20, 'the ground was dug away');
    assert.ok(Math.max(...r.reeds) < 2, `reeds are ${r.reeds} up`);
    assert.ok(Math.max(...r.plants) < 2, `plants are ${r.plants} up`);
  }));
});
