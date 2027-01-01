// Plays every scenario, and draws it in both looks
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');
const { scenarios } = require('./support/scenarios');

describe('drawing', { concurrency: 4 }, () => {
  for (const [name, scene] of Object.entries(scenarios)) {
    if (scene.draw3D) continue; // The same scenario, for comparing pictures
    test(`changes nothing in the game: ${name}`, play({ players: scene.players }, async ({ run }) => {
      const changed = await run(([setup, each, steps]) => {
        eval(`(${setup})`)();
        each = eval(`(${each})`);
        const wrong = [];
        for (let done = 0; done < steps; done += 50) {
          Lab.step(50, i => each(done + i));
          for (const style of ['2D', '3D']) {
            if (Scene3D.active !== (style === '3D')) Scene3D.toggle();
            // Three.js uses Math.random for the ids of what it makes, so only the game's own random numbers count
            const look = () => ({ ...Lab.snapshot(), random: p5.instance._lcg_random_state }), before = look();
            Lab.frame();
            const after = look();
            for (const part of Object.keys(before)) if (after[part] !== before[part]) wrong.push(`${part} in ${style} at step ${done + 50}`);
          }
        }
        return wrong;
      }, [scene.setup.toString(), scene.each.toString(), Math.min(scene.steps, 1500)]);
      assert.deepEqual(changed, []);
    }));
  }

  for (const draw3D of [false, true]) {
    test(`shows something on every screen in ${draw3D ? '3D' : '2D'}`, play({ players: 0, draw3D }, async ({ run }) => {
      const shades = await run(() => {
        const seen = {}, look = name => {
          Lab.frame();
          const { data } = drawingContext.getImageData(0, 0, drawingContext.canvas.width, drawingContext.canvas.height), colors = new Set();
          for (let i = 0; i < data.length; i += 4004) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
          seen[name] = colors.size;
        };
        look('title');
        Lab.press('ENTER');
        look('start');
        Lab.press('1');
        Lab.step(60);
        look('playing');
        Lab.press('u');
        look('upgrades');
        Lab.press('u');
        energy = 0;
        Lab.step(5);
        look('gameOver');
        gameState = 'victory';
        look('victory');
        return seen;
      });
      for (const [screen, count] of Object.entries(shades)) assert.ok(count > 5, `${screen} has ${count} colours`);
    }));
  }
});
