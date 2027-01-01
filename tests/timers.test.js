// Game time
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

describe('timers', { concurrency: 4 }, () => {
  test('run once or again and again, and can be paused', play(async ({ run }) => {
    const r = await run(() => {
      GameTimer.clearAllTimers();
      let once = 0, often = 0;
      GameTimer.create('once', () => once++, 100);
      GameTimer.create('often', () => often++, 100, true);
      for (let i = 0; i < 35; i++) GameTimer.update(10);
      const counted = [once, often, GameTimer.exists('once'), GameTimer.exists('often')];
      GameTimer.pauseAll();
      for (let i = 0; i < 35; i++) GameTimer.update(10);
      GameTimer.resumeAll();
      return [...counted, often];
    });
    assert.deepEqual(r, [1, 3, false, true, 3]);
  }));

  test('may clear each other, or all timers, when they run out', play(async ({ run }) => {
    const r = await run(() => {
      const ran = [];
      GameTimer.clearAllTimers();
      GameTimer.create('a', () => { ran.push('a'); GameTimer.clearTimer('b'); }, 10);
      GameTimer.create('b', () => ran.push('b'), 10);
      GameTimer.create('c', () => { ran.push('c'); GameTimer.clearAllTimers(); }, 10);
      GameTimer.create('d', () => ran.push('d'), 10);
      GameTimer.update(10);
      return { ran, left: Object.keys(GameTimer.timers) };
    });
    assert.deepEqual(r, { ran: ['a', 'c'], left: [] });
  }));

  test('may start themselves again', play(async ({ run }) => {
    const r = await run(() => {
      let count = 0;
      const again = () => { count++; GameTimer.create('chain', again, 10); };
      again();
      for (let i = 0; i < 5; i++) GameTimer.update(10);
      return { count, exists: GameTimer.exists('chain') };
    });
    assert.deepEqual(r, { count: 6, exists: true });
  }));

  test('stand still, with everything else, while the upgrade menu is open', play(async ({ run }) => {
    const r = await run(() => {
      const look = () => [Lab.snapshot().aliens, GameTimer.getTimeRemaining('moonbase_heal_1'), Bullet.activeObjects.length];
      Lab.step(30);
      Lab.press('u');
      const before = look();
      Lab.step(60);
      Lab.press(' ');
      const during = look();
      Lab.press('u');
      Lab.step(30);
      return { before, during, after: look() };
    });
    assert.deepEqual(r.during, r.before);
    assert.notDeepEqual(r.after, r.before);
  }));

  test('run again after a restart with the menu open', play(async ({ run }) => {
    assert.ok(await run(() => {
      Lab.press('u');
      resetGame();
      const before = GameTimer.getTimeRemaining('moonbase_heal_1');
      Lab.step(10);
      return GameTimer.getTimeRemaining('moonbase_heal_1') < before && !upgradeMenu.isOpen;
    }));
  }));

  test('missiles are ready at once, and do not reload while the upgrade menu is open', play(async ({ run }) => {
    const r = await run(() => {
      const wait = seconds => { for (let i = 0; i < seconds * 60; i++) { energy = baseEnergy; Lab.step(1); } };
      const launches = () => {
        Lab.press('w');
        const launched = Boolean(activeMissile && activeMissile.active);
        if (launched) Lab.press('w'); // Blows it up
        wait(0.1);
        return launched;
      };
      const first = launches(), tooSoon = launches();
      Lab.press('u');
      wait(20);
      Lab.press('u');
      const afterMenu = launches();
      wait(15);
      return { first, tooSoon, afterMenu, later: launches() };
    });
    assert.deepEqual(r, { first: true, tooSoon: false, afterMenu: false, later: true });
  }));
});
