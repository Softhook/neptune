// Guards against something becoming many times slower. The limits are well above what a laptop needs, so
// that other programs do not fail the test. For real measurements use npm run bench
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');
const { scenarios } = require('./support/scenarios');

for (const name of ['patrol', 'defences', 'king', 'helium blizzard', 'rainbow rain', 'a crowd']) {
  test(`${name} is quick enough for 60 frames a second`, play(async ({ run }) => {
    const scene = scenarios[name] || {
      setup: () => {
        for (let i = 0; i < 100; i++) Alien.createAliensAtNest(1, Nest.nests[0]);
        for (let i = 0; i < 300; i++) Nest.nests.push(new Nest(createVector(random(worldWidth), 600), 40, color(0, 200, 0)));
      },
      each: () => { energy = baseEnergy; ship.isLanded = false; ship.pos.y = 250; ship.vel.set(5, 0); }
    };
    const r = await run(([setup, each]) => {
      eval(`(${setup})`)();
      each = eval(`(${each})`);
      Lab.step(200, each);
      const steps = [], frames = { '2D': [], '3D': [] };
      const time = (list, work) => { const start = Lab.now(); work(); list.push(Lab.now() - start); };
      for (let i = 200; i < 500; i++) {
        time(steps, () => Lab.step(1, () => each(i)));
        const look = i < 350 ? '2D' : '3D';
        if (Scene3D.active !== (look === '3D')) { Scene3D.toggle(); Lab.frame(); }
        time(frames[look], Lab.frame);
      }
      const middle = list => list.sort((a, b) => a - b)[list.length >> 1];
      return { step: middle(steps), '2D': middle(frames['2D']), '3D': middle(frames['3D']) };
    }, [scene.setup.toString(), scene.each.toString()]);
    const text = JSON.stringify(r);
    assert.ok(r.step < 3, `a step of the game is too slow: ${text}`);
    assert.ok(r['2D'] < 10 && r['3D'] < 10, `drawing is too slow: ${text}`);
  }));
}

test('every refresh of the screen is drawn, and the game keeps its own pace', play(async ({ run }) => {
  const r = await run(() => {
    const p = p5.instance, real = window.requestAnimationFrame, perSecond = {};
    window.requestAnimationFrame = () => 0; // The refreshes are made up here instead
    p._loop = true;
    let time = 1e6;
    for (const hertz of [60, 75, 144]) {
      time += 1000;
      p._lastTargetFrameTime = p._lastRealFrameTime = time;
      const drawn = frameCount, steps = gameFrame;
      for (let i = 0; i < hertz * 2; i++) p._draw(time += 1000 / hertz);
      perSecond[hertz] = [(frameCount - drawn) / 2, Math.round((gameFrame - steps) / 2)];
    }
    p._loop = false;
    window.requestAnimationFrame = real;
    return perSecond;
  });
  assert.deepEqual(r, { 60: [60, 60], 75: [75, 60], 144: [144, 60] });
}));
