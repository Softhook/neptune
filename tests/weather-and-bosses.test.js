// Storms, quakes, the Alien Queen and the Alien King
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

describe('weather', { concurrency: 4 }, () => {
  for (const name of ['methaneBlizzard', 'heliumBlizzard', 'rainbowrain', 'quantumStorm', 'magneticStorm', 'eclipse', 'storm', 'lightningStorm']) {
    test(`${name} ends, and leaves the world as it found it`, play(async ({ run }) => {
      const r = await run(name => {
        const weather = eval(name), pull = gravity.y;
        const particles = () => (weather.particles || weather.threads || []).length, count = particles();
        weather.activate(); // Some give a warning first
        const going = () => Boolean(weather.isActive || weather.isWarning), began = going();
        let steps = 0;
        for (; steps < 12000 && going(); steps++) {
          energy = baseEnergy;
          ship.isLanded = false;
          ship.pos.y = 200;
          ship.vel.set(0, 0);
          Lab.step(1);
        }
        const light = name !== 'heliumBlizzard' && heliumBlizzard.isActive; // One can start by chance during another storm
        return { began, over: !going(), gravity: light || gravity.y === pull, particles: particles() - count, gameState };
      }, name);
      assert.deepEqual(r, { began: true, over: true, gravity: true, particles: 0, gameState: 'playing' });
    }));
  }

  for (const name of ['earthquakeManager', 'tectonicShiftManager']) {
    test(`${name} moves the ground, and what stands on it`, play(async ({ run }) => {
      const r = await run(name => {
        const ground = () => JSON.stringify(moonSurface.map(point => point.y)), before = ground();
        eval(name).start();
        for (let i = 0; i < 400; i++) { energy = baseEnergy; Lab.step(1); }
        const base = MoonBase.moonBases[0];
        return {
          moved: ground() !== before, joined: moonSurface[0].y === moonSurface.at(-1).y, over: !eval(name).isShaking, sane: moonSurface.every(({ y }) => y >= 0 && y <= height),
          gap: Math.abs(base.pos.y + base.height - getSurfaceYAtX(base.pos.x))
        };
      }, name);
      assert.ok(r.gap < 25, `the base is ${r.gap} from the ground`);
      assert.deepEqual([r.moved, r.joined, r.over, r.sane], [true, true, true, true]);
    }));
  }

  test('lightning destroys things in the same way as anything else', play(async ({ run }) => {
    const r = await run(() => {
      const still = createVector(0, 0), at = x => createVector(ship.pos.x + x, 200), strike = ({ x, y }) => lightningStorm.applyStrikeDestruction(x, y);
      Alien.aliens = [];
      Nest.nests = [];

      const alien = new Alien(at(600), still, 30), nest = new Nest(at(600), 40, color(0, 200, 0)), wingman = new Wingman(at(900), still, 14);
      for (let i = 0; i < 5; i++) Alien.aliens.push(new Alien(at(1500 + i * 100), still, 30)); // Or the level would end
      Alien.aliens.push(alien);
      Nest.nests.push(nest);
      alien.health = 2.5; // As after an upgraded bullet
      alien.hasGrabbedPod = true;
      pod.updatePickupState('alien');
      pod.pos = alien.pos.copy();
      wingman.isActive = true;
      Wingman.wingmen.push(wingman);

      const walker = new WalkerRobot(at(-600)), base = new MoonBase(100, 20, at(1200));
      WalkerRobot.walkers.push(walker);
      Lab.press('x');
      astronaut.mountWalker(walker);

      money = 0;
      for (const thing of [alien, wingman, walker, base]) strike(thing.pos);
      const carried = pod.pickedUpByAlien, ruins = RuinedBase.ruinedBases.length;
      Lab.step(1);
      return {
        carried, podFree: !pod.isPickedUp(), paid: money, alien: Alien.aliens.includes(alien), nest: Nest.nests.includes(nest),
        wingmen: Wingman.wingmen.length, cooldown: !Wingman.canSpawn, walkers: WalkerRobot.walkers.length, riding: Boolean(astronaut.ridingWalker),
        base: MoonBase.moonBases.includes(base), ruins: RuinedBase.ruinedBases.length - ruins, healing: GameTimer.exists(`moonbase_heal_${base.id}`)
      };
    });
    assert.deepEqual(r, {
      carried: true, podFree: true, paid: 400, alien: false, nest: false, wingmen: 0, cooldown: true, walkers: 0, riding: false,
      base: false, ruins: 1, healing: false
    });
  }));

  test('rigs and walkers can be worn down to nothing', play(async ({ run }) => {
    const r = await run(() => {
      DrillRig.placeRig(createVector(2000, 300));
      WalkerRobot.walkers.push(new WalkerRobot(createVector(2200, 300)));
      DrillRig.rigs[0].health = WalkerRobot.walkers[0].health = 0;
      Lab.step(1);
      return [DrillRig.rigs.length, WalkerRobot.walkers.length];
    });
    assert.deepEqual(r, [0, 0]);
  }));
});

// Keeps the player out of trouble
const safe = `n => { for (let i = 0; i < n; i++) { energy = baseEnergy; ship.isLanded = false; ship.pos.y = 100; ship.vel.set(0, 0); Lab.step(1); } }`;

describe('bosses', { concurrency: 4 }, () => {
  for (const name of ['alienQueen', 'alienKing']) {
    test(`${name} is announced, arrives, comes down and leaves`, play(async ({ run }) => {
      const r = await run(([name, safe]) => {
        const steps = eval(safe), boss = eval(name), seen = {};
        boss.appearOnPlanet();
        steps(60);
        seen.waiting = !boss.isAlive;
        steps(boss.appearDelay / STEP_MS);
        seen.here = boss.isAlive;
        steps(1200);
        seen.down = boss.pos.y > height / 4;
        for (let i = 0; i < 200 && boss.isAlive; i++) steps(60);
        return { ...seen, gone: !boss.isAlive, alive: !boss.hasDied };
      }, [name, safe]);
      assert.deepEqual(r, { waiting: true, here: true, down: true, gone: true, alive: true });
    }));
  }

  test('killing the queen pays, and lets the king come', play(async ({ run }) => {
    const r = await run(safe => {
      const steps = eval(safe);
      alienQueen.enterPlanet();
      steps(300);
      const before = money;
      alienQueen.takeDamage(1e6);
      const earned = money - before;
      steps(400);
      level = 9;
      Alien.aliens.length = 0;
      steps(2);
      return { earned, dead: alienQueen.hasDied, king: GameTimer.exists('kingAppear'), timers: Object.keys(GameTimer.timers).filter(key => key.startsWith('queen')) };
    }, safe);
    assert.deepEqual(r, { earned: 20000, dead: true, king: true, timers: [] });
  }));

  for (const loads of [false, true]) {
    test(`killing the king wins the game${loads ? ', even if it is saved and loaded in between' : ''}`, play(async ({ run }) => {
      const r = await run(([safe, loads]) => {
        const steps = eval(safe);
        alienQueen.hasDied = true;
        alienKing.enterPlanet();
        steps(300);
        alienKing.takeDamage(1e6);
        steps(60);
        if (loads) { GameStateManager.saveGame(); GameStateManager.loadGame(); }
        steps(200);
        const left = flyingAliens().length + Nest.nests.length;
        for (let i = 0; i < 20 && gameState === 'playing'; i++) steps(60);
        Lab.frame();
        return { left, gameState };
      }, [safe, loads]);
      assert.deepEqual(r, { left: 0, gameState: 'victory' });
    }));
  }
});
