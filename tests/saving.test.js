// A saved game comes back as it was
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { play } = require('./support/play');
const { missions, scenarios } = require('./support/scenarios');

// Sets something up, saves, plays on, loads, and returns what was saved and what came back
const thereAndBack = ([setup, each, steps]) => {
  eval(`(${setup})`)();
  each = eval(`(${each})`);
  Lab.step(steps, each);
  const copy = () => JSON.parse(JSON.stringify(GameStateManager.describeGame()));
  const before = copy();
  const saved = GameStateManager.saveGame();
  const at = gameState;
  Lab.step(100);
  money += 77;
  const loaded = GameStateManager.loadGame();
  const after = copy();
  for (let i = 0; i < 300; i++) { energy = baseEnergy; ship.pos.y = 200; ship.vel.set(0, 0); Lab.step(1); }
  Lab.frame();
  return { saved, loaded, before, after, at, gameState };
};

// Loading looks for new places to name, which otherwise happens every 15 seconds
function checkLabels(before, after) {
  const text = label => JSON.stringify(label), found = after.map(text);
  for (const label of before) assert.ok(found.includes(text(label)), `the label ${text(label)} is missing`);
}

function checkSame({ saved, loaded, before, after, at, gameState }) {
  assert.equal(at, 'playing', 'the game was over before it was saved');
  assert.ok(saved && loaded);
  for (const part of Object.keys(before)) {
    if (part === 'entities' || part === 'world') {
      for (const list of Object.keys(before[part])) {
        if (list === 'mapLabels') checkLabels(before[part][list], after[part][list]);
        else assert.deepEqual(after[part][list], before[part][list], `${part}.${list}`);
      }
    } else assert.deepEqual(after[part], before[part], part);
  }
  assert.equal(gameState, 'playing');
}

const calm = i => { energy = baseEnergy - 1234; return i; };

describe('saving', { concurrency: 4 }, () => {
  for (const name of missions) {
    test(`during the mission ${name}`, play(async ({ run }) => {
      const setup = `() => { money = 5001; MissionControl.startMission('${name}'); }`;
      const result = await run(thereAndBack, [setup, calm.toString(), 200]);
      assert.equal(result.before.gameVariables.currentMission, name);
      checkSame(result);
    }));
  }

  for (const name of ['left alone', 'defences', 'infested with plants', 'caves', 'on foot', 'riding a walker', 'saving a busy world',
    'methane blizzard', 'helium blizzard', 'rainbow rain', 'quantum storm', 'magnetic storm', 'eclipse', 'diamond rain', 'meteor shower']) {
    test(`with: ${name}`, play(async ({ run }) => {
      const scene = scenarios[name];
      checkSame(await run(thereAndBack, [scene.setup.toString(), `i => { (${scene.each})(i); energy = baseEnergy - 1234; }`, 150]));
    }));
  }

  for (const boss of ['alienQueen', 'alienKing']) {
    test(`with: ${boss} on the planet`, play(async ({ run }) => {
      checkSame(await run(thereAndBack, [`() => ${boss}.enterPlanet()`, `i => { energy = baseEnergy - 1234; ship.isLanded = false; ship.pos.y = 300; ship.vel.set(0, 0); if (i === 100) ${boss}.takeDamage(50); }`, 200]));
    }));
  }

  test('keeps upgrades, and does not give them twice', play(async ({ run }) => {
    const r = await run(() => {
      money = 1e9;
      for (const name of Object.keys(upgrades.availableUpgrades)) upgrades.purchase(name);
      energy = 4321;
      const look = () => JSON.stringify([maxEnergy, energy, ship.thrustPower, ship.parachuteSize, ship.parachuteDrag, astronaut.walkSpeed, Bullet.damageMultiplier,
        Bomb.defaultBombDamage, Shield.MAX_SHIELDS, Turret.defaultRange, Wingman.MAX_WINGMEN, WalkerRobot.MAX_WALKERS, MoonBase.maxBalloons,
        MoonBase.moonBases.map(base => [base.id, base.maxHealth, base.towerWidth, base.healRate]), upgrades.availableUpgrades]);
      const before = look();
      GameStateManager.saveGame();
      const seen = [];
      for (let i = 0; i < 3; i++) { GameStateManager.loadGame(); seen.push(look()); }
      return { before, seen };
    });
    for (const after of r.seen) assert.equal(after, r.before);
  }));

  test('a game from before the world became bigger still opens', play(async ({ run }) => {
    const old = fs.readFileSync(path.join(__dirname, 'fixtures/save-2.4.json'), 'utf8');
    const r = await run(text => {
      localStorage.setItem(GameStateManager.STORAGE_KEY, text);
      const loaded = GameStateManager.loadGame();
      const ends = moonSurface[0].y - moonSurface.at(-1).y, aliens = Alien.aliens.length, size = worldWidth, spiky = moonSurface.slice(1).some((point, i) => Math.abs(point.y - moonSurface[i].y) > 2.21 * (point.x - moonSurface[i].x));
      for (let i = 0; i < 600; i++) { energy = baseEnergy; Lab.step(1); }
      Lab.frame();
      resetGame();
      return { loaded, ends, aliens, size, spiky, gameState, money };
    }, old);
    assert.deepEqual(r, { loaded: true, ends: 0, aliens: JSON.parse(old).entities.aliens.length, size: 6000, spiky: false, gameState: 'playing', money: 0 });
  }));

  test('without a saved game, loading changes nothing', play(async ({ run }) => {
    assert.ok(await run(() => {
      const before = JSON.stringify(Lab.snapshot());
      return !GameStateManager.loadGame() && JSON.stringify(Lab.snapshot()) === before;
    }));
  }));

  test('a damaged save starts a new game', async t => {
    // This one is meant to report a problem
    await play(async game => {
      const r = await game.run(() => {
        localStorage.setItem(GameStateManager.STORAGE_KEY, '{"version":"2.5","gameVariables":{}}');
        const loaded = GameStateManager.loadGame();
        Lab.step(50);
        return { loaded, gameState, aliens: Alien.aliens.length > 0 };
      });
      assert.deepEqual(r, { loaded: false, gameState: 'playing', aliens: true });
      assert.equal(game.problems.length, 1);
      assert.match(game.problems.pop(), /incomplete/);
    })(t);
  });

  // Macs keep F5 and F6 for themselves, so Shift+S and Shift+L must work too
  for (const [save, load] of [['F5', 'F6'], ['Shift+S', 'Shift+L']]) {
    test(`${save} saves, and ${load} loads from any screen`, play(async ({ run, page }) => {
      await run(() => { money = 777; });
      await page.keyboard.press(save);
      assert.equal(await run(() => notice.words), 'Game saved');
      for (const screen of ['playing', 'title', 'start', 'gameOver', 'victory']) {
        await run(screen => { money = 1; gameState = screen; notice.words = ''; }, screen);
        await page.keyboard.press(load);
        assert.deepEqual(await run(() => [gameState, money, notice.words]), ['playing', 777, 'Game loaded'], screen);
      }
      await run(() => { localStorage.clear(); gameState = 'start'; });
      await page.keyboard.press(load);
      assert.deepEqual(await run(() => [gameState, notice.words]), ['start', 'There is no saved game']);
    }));
  }
});
