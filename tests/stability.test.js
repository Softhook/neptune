// Long games, many games, and the real browser
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

// What must not pile up. Canvases and timers are the page's, the rest the game's
const count = `() => ({
  canvases: document.querySelectorAll('canvas').length, elements: p5.instance._elements.length, pageTimers: Lab.timers.size,
  contexts: Lab.audio.contexts - Lab.audio.closed, playing: soundManager.playing.length, gameTimers: Object.keys(GameTimer.timers).length,
  announcements: announcer.queue.length + announcer.delayed.size
})`;

describe('stability', { concurrency: 3 }, () => {
  test('starting again leaves nothing behind', play(async ({ run }) => {
    const r = await run(count => {
      const look = eval(count), restart = () => { resetGame(); Lab.step(60); };
      restart();
      const first = look();
      for (let i = 0; i < 60; i++) restart();
      return { first, last: look() };
    }, count);
    for (const [what, number] of Object.entries(r.last)) assert.ok(number <= r.first[what] + 12, `${what} went from ${r.first[what]} to ${number}`);
    assert.equal(r.last.canvases, r.first.canvases);
    assert.equal(r.last.contexts, 1);
  }));

  test('a new game is always the same, whatever was played before', play(async ({ run }) => {
    const r = await run(() => {
      const start = () => { randomSeed(5); noiseSeed(5); gameFrame = 0; resetGame(); generateMoonSurface(); };
      const settings = () => JSON.stringify([energy, maxEnergy, money, level, isWalking, atEarth, gravity.y, Ship.enginesLocked, Wingman.canSpawn, MissionControl.currentMission,
        Object.keys(GameTimer.timers).sort(), turrets.length, bombs.length, Bullet.activeObjects.length, Meteor.meteorShowerActive, DiamondRain.isActive, EarthDefenseMission.hasMissionOccurred,
        methaneBlizzard.isActive, eclipse.isActive, shootingStarFrequency]);
      start();
      const before = settings();
      for (const weather of [methaneBlizzard, heliumBlizzard, quantumStorm, magneticStorm, eclipse, storm, lightningStorm]) weather.activate();
      Meteor.startMeteorShower();
      DiamondRain.startDiamondRain();
      MissionControl.startMission('earthDefense');
      Ship.enginesLocked = true;
      for (let i = 0; i < 400; i++) { energy = baseEnergy; Lab.step(1); }
      start();
      return [before, settings()];
    });
    assert.equal(r[1], r[0]);
  }));

  test('a long game stays within limits', play(async ({ run }) => {
    const r = await run(count => {
      const look = eval(count), most = {};
      for (let i = 0; i < 5 * 60 * 60; i++) { // Five minutes
        energy = baseEnergy;
        ship.isLanded = false;
        ship.pos.y = 260;
        ship.vel.set(8, 0);
        if (i % 9 === 0) Lab.press(' ');
        if (i % 1500 === 0 && level < 9) Alien.aliens.length = 0;
        if (!MoonBase.moonBases.length) new MoonBase(MoonBase.BASE_WIDTH, MoonBase.BASE_HEIGHT);
        Lab.step(1);
        if (i % 60) continue;
        Lab.frame();
        const now = { ...look(), particles: Particle.activeParticles.length, bullets: Bullet.activeObjects.length + Bullet.pool.length, explosions: explosions.length,
          wrecks: RuinedShip.ruinedShips.length + RuinedBase.ruinedBases.length, labels: MapLabel.labels.length, plants: AlienPlant.plants.length, reeds: WindReed.reeds.length };
        for (const key of Object.keys(now)) most[key] = Math.max(most[key] || 0, now[key]);
      }
      return { most, gameState, minutes: Lab.audio.automations / 5 };
    }, count);
    assert.equal(r.gameState, 'playing');
    // Plants may pass AlienPlant.maxPlants while the queen is there, as she sows four a second
    const limits = { canvases: 4, elements: 4, pageTimers: 60, contexts: 1, playing: 10, gameTimers: 40, announcements: 40, particles: 1000, bullets: 400, explosions: 150, wrecks: 80, labels: 120, plants: 450, reeds: 400 };
    for (const [what, limit] of Object.entries(limits)) assert.ok(r.most[what] <= limit, `${what} reached ${r.most[what]}`);
    assert.ok(r.minutes < 3000, `${r.minutes} changes to the sound a minute`);
  }));

  test('wrecks do not pile up', play(async ({ run }) => {
    assert.deepEqual(await run(() => {
      for (let i = 0; i < 60; i++) { RuinedShip.createFromShip(ship); RuinedBase.createFromMoonBase(MoonBase.moonBases[0]); }
      return [RuinedShip.ruinedShips.length, RuinedBase.ruinedBases.length];
    }), [40, 40]);
  }));

  test('announcements wait their turn, but not without end', play(async ({ run }) => {
    const r = await run(() => {
      for (let i = 0; i < 200; i++) announcer.speak(`Message ${i}`, 0, i % 3, i % 2 ? 100 : 0);
      Lab.step(30);
      const waiting = announcer.queue.length;
      announcer.dispose();
      Lab.step(30);
      return { waiting, left: announcer.queue.length + announcer.delayed.size };
    });
    assert.ok(r.waiting <= 30);
    assert.equal(r.left, 0);
  }));

  test('runs in real time with real sound', play({ lab: false }, async ({ page, run, problems }) => {
    await page.keyboard.press('Enter');
    await page.keyboard.press('1');
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(1500);
    const before = await run(() => ({ gameFrame, now: performance.now(), sound: getAudioContext().state, sounds: Object.keys(soundManager.sounds).length, playing: soundManager.isPlaying('shipThrust') }));
    await page.keyboard.up('ArrowUp');
    await page.waitForTimeout(1500);
    const after = await run(() => ({ gameFrame, now: performance.now(), playing: soundManager.isPlaying('shipThrust'), gameState }));
    assert.equal(before.sound, 'running');
    assert.equal(before.sounds, 40);
    assert.deepEqual([before.playing, after.playing, after.gameState], [true, false, 'playing']);
    const rate = (after.gameFrame - before.gameFrame) / (after.now - before.now) * 1000;
    assert.ok(rate > 50 && rate < 65, `the game ran at ${rate.toFixed(1)} steps a second`);
    // Chrome has no voices when it runs without a window
    for (let i = problems.length - 1; i >= 0; i--) if (/has no voices/.test(problems[i])) problems.splice(i, 1);
  }));

  for (const [where, breakIt, key] of [
    ['while drawing', () => { const draw = Scene3D.drawWorld; Scene3D.drawWorld = () => { Scene3D.drawWorld = draw; throw new Error('broken on purpose'); }; }],
    ['in a key press', () => { ship.shoot = () => { throw new Error('broken on purpose'); }; }, ' ']
  ]) {
    test(`an error ${where} shows the error screen, and a key starts again`, play({ lab: false }, async ({ page, run, problems }) => {
      await page.keyboard.press('Enter');
      await page.keyboard.press('1');
      await run(breakIt);
      if (key) await page.keyboard.press(key);
      page.setDefaultTimeout(10000);
      await page.waitForFunction("gameState === 'error'");
      const frame = await run('frameCount');
      await page.waitForFunction(`frameCount > ${frame + 5}`); // Still drawing
      assert.equal(await run('gameState'), 'error');
      await page.keyboard.press(' ');
      await page.waitForFunction(`gameState === 'playing' && frameCount > ${frame + 10}`);
      assert.ok(problems.length && problems.every(problem => /broken on purpose/.test(problem)), `reported: ${problems}`);
      problems.length = 0;
    }));
  }

  test('the free flight prototype still opens', play({ lab: false }, async ({ page, problems }) => {
    await page.goto(new URL('freeflight/index.htm', page.url()).href);
    await page.waitForTimeout(1500);
    assert.ok(await page.evaluate(() => typeof THREE !== 'undefined' && document.querySelectorAll('canvas').length > 0));
    assert.deepEqual(problems, []);
  }));
});
