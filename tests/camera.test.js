// The 3D camera's close-ups. What it shows changes nothing in the game: see drawing.test.js
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

// Plays on, drawing as it goes, and describes what the camera does
const watch = ([steps, setup]) => {
  eval(setup);
  for (let i = 0; i < steps; i += 2) {
    if (gameState === 'playing') energy = baseEnergy;
    Lab.step(2);
    Lab.frame();
  }
  const { zoom, yaw } = Camera3D.shot, spot = screenSpot(thePlayer().pos);
  return { kind: Camera3D.kind, active: Camera3D.active, zoom, yaw: Math.abs(yaw), across: spot.x / width, down: spot.y / height };
};
const FLY = 'ship.isLanded = false; ship.pos.y = 300; ship.vel.set(0, -1); Alien.aliens.forEach(alien => alien.pos.x = ship.pos.x + 3000);';
const LAND = 'ship.placeOnMoonBase();';

describe('the camera', { concurrency: 4 }, () => {
  test('comes in close when the ship lands, and goes back when it takes off', play({ draw3D: true }, async ({ run }) => {
    const opening = await run(watch, [2, '']), landed = await run(watch, [300, '']);
    assert.ok(opening.kind === 'landed' && opening.zoom > 2.2, JSON.stringify(opening));
    assert.ok(landed.zoom > 1.3 && landed.zoom < opening.zoom && landed.yaw > 0.3, JSON.stringify(landed));
    assert.ok(Math.abs(landed.across - 0.5) < 0.01 && landed.down > 0.4 && landed.down < 0.8, JSON.stringify(landed));

    const flying = await run(watch, [200, FLY]);
    assert.deepEqual([flying.kind, flying.active, flying.zoom, flying.yaw], ['wide', false, 1, 0]);
    const again = await run(watch, [200, LAND]);
    assert.ok(again.kind === 'landed' && again.zoom > 1.3, JSON.stringify(again));
  }));

  test('follows the astronaut, and whoever steers a missile', play({ draw3D: true }, async ({ run }) => {
    const walking = await run(watch, [200, "Lab.press('x')"]);
    assert.ok(walking.kind === 'walking' && walking.zoom > 1.2, JSON.stringify(walking));
    const missile = await run(watch, [40, `isWalking = false; astronaut.isInShip = true; ${FLY} Lab.press('w'); activeMissile.vel.set(4, 0);`]);
    assert.ok(missile.kind === 'missile' && missile.active, JSON.stringify(missile));
  }));

  test('shows the player blowing up before the words appear', play({ draw3D: true }, async ({ run }) => {
    await run(watch, [60, FLY]);
    const r = await run(() => {
      let words = 0;
      const { gameOver } = Menus;
      Menus.gameOver = () => { words++; gameOver(); };
      energy = 0;
      Lab.step(1);
      const blasts = explosions.length;
      for (let i = 0; i < 100; i += 2) { Lab.step(2); Lab.frame(); }
      const early = words, { kind, shot: { zoom } } = Camera3D;
      for (let i = 0; i < 100; i += 2) { Lab.step(2); Lab.frame(); }
      return { blasts, early, late: words, kind, zoom, left: explosions.length };
    });
    assert.ok(r.blasts > 0 && r.early === 0 && r.late > 0 && r.left === 0, JSON.stringify(r));
    assert.ok(r.kind === 'death' && r.zoom > 1.8, JSON.stringify(r));
  }));

  test('leaves the original 2D look alone', play(async ({ run }) => {
    const spot = await run(() => { Lab.step(100); Lab.frame(); const at = screenSpot(ship.pos); return [at.x - (ship.pos.x - cameraOffset), at.y - ship.pos.y, at.scale]; });
    assert.deepEqual(spot, [0, 0, 1]);
  }));
});
