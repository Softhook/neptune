// Things that are for looking at: place names, the crash at the end, and what has been bought
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

describe('looks', { concurrency: 3 }, () => {
  for (const draw3D of [false, true]) {
    test(`place names move exactly with the ground, and never flicker, in ${draw3D ? '3D' : '2D'}`, play({ draw3D }, async ({ run }) => {
      const r = await run(() => {
        const frames = [], write = window.text;
        ship.isLanded = false;
        const fly = () => { energy = baseEnergy; ship.pos.y = 250; ship.vel.set(3.37, 0); };
        Lab.step(200, fly);
        for (let i = 0; i < 100; i++) { Lab.step(2, fly); Lab.frame(); } // Until the camera is at rest
        const names = new Set(MapLabel.labels.map(label => label.name));
        for (let i = 0; i < 900; i++) {
          Lab.step(1, fly);
          const seen = {};
          window.text = function (words, x, y) { if (names.has(words)) seen[words] = { x: x + cameraOffset, y }; return write.apply(this, arguments); };
          Lab.frame();
          window.text = write;
          frames.push(seen);
        }
        let slips = 0, returns = 0;
        const gone = new Set();
        for (let i = 1; i < frames.length; i++) {
          for (const [name, { x, y }] of Object.entries(frames[i])) {
            const before = frames[i - 1][name];
            if (!before) { if (gone.has(name)) returns++; continue; }
            if (Math.abs(wrapDx(x - before.x)) > 1e-6 || Math.abs(y - before.y) > 4) slips++;
          }
          for (const name of Object.keys(frames[i - 1])) if (!frames[i][name]) gone.add(name);
        }
        return { slips, returns, seen: new Set(frames.flatMap(Object.keys)).size };
      });
      assert.ok(r.seen >= 2, JSON.stringify(r));
      assert.deepEqual([r.slips, r.returns], [0, 0]);
    }));
  }

  test('a ship destroyed on the ground leaves a crater with its wreck in it, and others do not', play({ draw3D: true }, async ({ run }) => {
    const r = await run(() => {
      const crash = (x, above) => {
        resetGame();
        for (const alien of Alien.aliens) alien.pos.x = x + worldWidth / 2;
        const before = moonSurface.map(point => point.y);
        ship.pos.set(x, getSurfaceYAtX(x) - ship.size / 2 - above);
        ship.isLanded = above === 0;
        ship.vel.set(0, 0);
        energy = 0;
        Lab.step(1);
        Lab.frame();
        const deepest = Math.max(...moonSurface.map((point, i) => point.y - before[i])), wreck = RuinedShip.ruinedShips.at(-1);
        return { deepest, lifted: Math.abs(wreck.pos.y + wreck.size / 2 - getSurfaceYAtX(x)) };
      };
      const open = Array.from({ length: 90 }, (_, i) => i * 100).find(x => !waterDepth(x) && !landmarkAt(x) && getSurfaceYAtX(x) < 850 && MoonBase.moonBases.every(base => Math.abs(wrapDx(base.pos.x - x)) > 400));
      return { ground: crash(open, 0), air: crash(open, 200), base: crash(MoonBase.moonBases[0].pos.x, 0) };
    });
    assert.ok(r.ground.deepest > 20 && r.ground.lifted < 2, JSON.stringify(r));
    assert.deepEqual([r.air.deepest, r.base.deepest], [0, 0]);
  }));

  test('every level of every upgrade can be seen, on every design of ship', play({ draw3D: true }, async ({ run }) => {
    const hidden = await run(() => {
      const wrong = [], canvas = drawingContext.canvas;
      const on = dx => createVector(MoonBase.moonBases[0].pos.x + dx, getSurfaceYAtX(MoonBase.moonBases[0].pos.x + dx));
      const picture = () => { // Without the numbers in the corner
        turrets = [new Turret(on(-90).sub(0, 10))]; // They keep the level they were built at
        Lab.frame();
        return drawingContext.getImageData(canvas.width * 0.2, canvas.height * 0.3, canvas.width * 0.6, canvas.height * 0.6).data;
      };
      for (let i = 0; i < Ships3D.names.length; i++, Ships3D.next()) {
        resetGame();
        for (const alien of Alien.aliens) alien.pos.x = ship.pos.x + worldWidth / 2;
        DrillRig.rigs = [new DrillRig(on(100).sub(0, 15))];
        WalkerRobot.walkers = [new WalkerRobot(on(170).sub(0, 30))];
        Lab.step(200, () => { energy = baseEnergy; });
        isWalking = true;
        astronaut.isInShip = false;
        astronaut.pos = on(-60).sub(0, 10);
        for (const [name, upgrade] of Object.entries(upgrades.availableUpgrades)) {
          for (let n = 1; n <= Math.min(upgrade.maxLevel, 8); n++) {
            money = 1e18;
            energy = name === 'energyCharge' ? 100 : maxEnergy;
            const before = picture();
            upgrades.purchase(name);
            if (name !== 'energyCharge') energy = maxEnergy;
            const after = picture();
            let changed = 0;
            for (let k = 0; k < after.length; k += 4) if (Math.abs(after[k] - before[k]) + Math.abs(after[k + 1] - before[k + 1]) + Math.abs(after[k + 2] - before[k + 2]) > 24) changed++;
            if (changed < 6) wrong.push(`${name} ${n} on the ${Ships3D.name}: ${changed}`);
          }
        }
      }
      return wrong;
    });
    assert.deepEqual(hidden, []);
  }));
});
