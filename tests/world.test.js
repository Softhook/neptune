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
      const x = 4012, before = getCachedSurfaceYAtX(x); // Craters are deepest halfway out from the middle
      digCrater(4000, 60, 25, 3);
      return { before, cached: getCachedSurfaceYAtX(x), exact: getSurfaceYAtX(x) };
    });
    assert.ok(r.cached > r.before + 5, 'the crater is there');
    assert.ok(Math.abs(r.cached - r.exact) < 2);
  }));

  test('a crater at the seam is dug on both sides of it', play(async ({ run }) => {
    const r = await run(() => {
      const left = getSurfaceYAtX(-10), right = getSurfaceYAtX(10);
      digCrater(0, 60, 25, 3);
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
          if (seen.has(thing)) worst = Math.max(worst, Math.abs(thing.pos.x - middle));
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
});
