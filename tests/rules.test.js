// Shooting, bombs, energy, upgrades and levels
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

describe('the rules', { concurrency: 4 }, () => {
  test('bullets hurt every kind of alien', play(async ({ run }) => {
    const r = await run(() => {
      const pos = () => createVector(ship.pos.x + 300, 200), still = createVector(0, 0);
      const hurt = (thing, list) => {
        for (const other of [Alien.aliens, Hunter.hunters, Zapper.zappers, Destroyer.destroyers, Nest.nests, AlienFortress.fortresses]) other.length = 0;
        list.push(thing);
        const before = thing.health, bullet = new Bullet(thing.pos.copy(), still, 5, true);
        return bullet.checkCollisions() && thing.health < before;
      };
      return {
        alien: hurt(new Alien(pos(), still, 30), Alien.aliens), hunter: hurt(new Hunter(pos(), still, 30), Hunter.hunters),
        zapper: hurt(new Zapper(pos(), still, 30), Zapper.zappers), destroyer: hurt(new Destroyer(pos(), still, 30), Destroyer.destroyers),
        nest: hurt(new Nest(pos(), 40, color(0, 200, 0)), Nest.nests),
        fortress: hurt(new AlienFortress(pos(), 40, color(0, 200, 0)), AlienFortress.fortresses)
      };
    });
    assert.deepEqual(r, { alien: true, hunter: true, zapper: true, destroyer: true, nest: true, fortress: true });
  }));

  test('so do bombs', play(async ({ run }) => {
    const r = await run(() => {
      const pos = createVector(ship.pos.x + 300, 300), still = createVector(0, 0), lists = { Alien: Alien.aliens, Hunter: Hunter.hunters, Zapper: Zapper.zappers, Destroyer: Destroyer.destroyers };
      const made = [new Alien(pos, still, 30), new Hunter(pos, still, 30), new Zapper(pos, still, 30), new Destroyer(pos, still, 30)];
      made.forEach((thing, i) => { thing.health = 10; Object.values(lists)[i].push(thing); });
      new Bomb(pos, still, 10).explode();
      return made.map(thing => thing.health);
    });
    assert.deepEqual(r, [7, 7, 7, 7]);
  }));

  test('enemy bullets cost the ship energy, and do not hurt aliens', play(async ({ run }) => {
    const r = await run(() => {
      const before = energy, alien = Alien.aliens[0], health = alien.health, still = createVector(0, 0);
      const hitShip = new Bullet(ship.pos, still, 5, false).checkCollisions(), spent = before - energy;
      alien.pos.set(ship.pos.x + 400, 150);
      const hitAlien = new Bullet(alien.pos, still, 5, false).checkCollisions();
      return { hitShip, spent, hitAlien: Boolean(hitAlien), same: alien.health === health };
    });
    assert.deepEqual(r, { hitShip: true, spent: 500, hitAlien: false, same: true });
  }));

  test('bullets are used again, and do not fly for ever', play(async ({ run }) => {
    const r = await run(() => {
      ship.pos.y = 100;
      for (let i = 0; i < 40; i++) Bullet.addBullet(createVector(ship.pos.x, 50), createVector(10, 0), 5, true);
      for (let i = 0; i < 600; i++) { energy = baseEnergy; Lab.step(1); }
      return { mine: Bullet.activeObjects.filter(bullet => bullet.isPlayerBullet && bullet.pos.y === 50).length, pool: Bullet.pool.length };
    });
    assert.equal(r.mine, 0);
    assert.ok(r.pool > 0 && r.pool <= 100);
  }));

  test('a nest never makes more aliens than the limit', play(async ({ run }) => {
    const r = await run(() => {
      for (let i = 0; i < 30; i++) Alien.createAliensAtNest(9, Nest.nests[0]);
      return [Alien.aliens.length, Alien.MAX_ALIENS];
    });
    assert.equal(r[0], r[1]);
  }));

  test('a new level begins when the aliens are gone', play(async ({ run }) => {
    const r = await run(() => {
      Alien.aliens.length = 0;
      const before = money;
      Lab.step(1);
      const shown = showLevelTransition;
      for (let i = 0; i < 200; i++) { energy = baseEnergy; Lab.step(1); }
      return { level, aliens: Alien.aliens.length, earned: money - before, shown, after: showLevelTransition };
    });
    assert.deepEqual({ ...r, aliens: r.aliens > 5 }, { level: 2, aliens: true, earned: 3000, shown: true, after: false });
  }));

  test('upgrades cost money, have a limit, and end with the game', play(async ({ run }) => {
    const r = await run(() => {
      money = 1e7;
      const settings = () => JSON.stringify([maxEnergy, ship.thrustPower, ship.rotationSpeed, astronaut.walkSpeed, Bullet.damageMultiplier, Bomb.defaultBombDamage,
        Bomb.defaultExplosionRadius, Bomb.bombColour, Shield.MAX_SHIELDS, Turret.defaultHealth, Turret.defaultRange, Turret.ShootCooldown, MoonBase.maxBalloons, Wingman.MAX_WINGMEN,
        Missile.defaultExplosionRadius, Missile.defaultDamage, DrillRig.ENERGY_GENERATION_RATE, WalkerRobot.SHOOT_SPEED, WalkerRobot.MAX_WALKERS]);
      const before = settings(), wrong = [];
      for (const [name, upgrade] of Object.entries(upgrades.availableUpgrades)) {
        for (let i = 0; i < Math.min(upgrade.maxLevel, 9); i++) {
          const had = money = 1e15, { cost } = upgrade;
          if (!upgrades.purchase(name) || had - money !== cost || upgrade.cost <= cost) wrong.push(name);
        }
        if (upgrade.maxLevel < 9 && upgrades.purchase(name)) wrong.push(`${name} goes past its limit`);
      }
      const bought = settings();
      money = 0;
      const poor = upgrades.purchase('energyCharge');
      resetGame();
      return { wrong, changed: bought !== before, poor, reset: settings() === before, settings: [before, settings()] };
    });
    assert.deepEqual(r.wrong, []);
    assert.ok(r.changed && !r.poor);
    assert.ok(r.reset, r.settings.join('\n'));
  }));

  test('the game ends when the energy runs out, once', play(async ({ run }) => {
    const r = await run(() => {
      energy = 0;
      Lab.step(1);
      const first = { gameState, wrecks: RuinedShip.ruinedShips.length };
      Lab.step(100);
      Lab.frame();
      return { first, later: RuinedShip.ruinedShips.length, ends: Lab.events.filter(event => event.endsWith('play gameOver')).length };
    });
    assert.deepEqual(r, { first: { gameState: 'gameOver', wrecks: 1 }, later: 1, ends: 1 });
  }));

  test('a warning sounds when energy is low', play(async ({ run }) => {
    const r = await run(() => {
      const warnings = () => Lab.events.filter(event => event.endsWith('play warning')).length;
      Lab.step(10);
      const before = warnings();
      energy = 1000;
      Lab.step(1);
      return [before, warnings()];
    });
    assert.deepEqual(r, [0, 1]);
  }));

  test('a lost wingman can be replaced after a while', play(async ({ run }) => {
    const r = await run(() => {
      Wingman.MAX_WINGMEN = 1;
      Wingman.spawnWingman();
      Wingman.wingmen[0].takeDamage(1000);
      const steps = n => { for (let i = 0; i < n; i++) { energy = baseEnergy; Lab.step(1); } };
      steps(290);
      const soon = Wingman.canSpawn;
      steps(20);
      return [soon, Wingman.canSpawn];
    });
    assert.deepEqual(r, [false, true]);
  }));

  test('a base costs the same from the ship and on foot', play(async ({ run }) => {
    const r = await run(() => [ship, astronaut].map(builder => {
      const before = MoonBase.moonBases.length;
      money = 1200;
      for (let i = 0; i < 4; i++) builder.dropBase();
      return [MoonBase.moonBases.length - before, money];
    }));
    assert.deepEqual(r, [[2, 200], [2, 200]]);
  }));

  test('drill rigs are placed on foot only, and the oldest makes way', play(async ({ run }) => {
    const r = await run(() => {
      Lab.press('r');
      const flying = DrillRig.rigs.length;
      Lab.press('x');
      for (let i = 0; i < DrillRig.MAX_RIGS; i++) DrillRig.placeRig(createVector(1000 + i * 100, 300));
      GameStateManager.saveGame();
      GameStateManager.loadGame();
      const here = astronaut.pos.x;
      Lab.press('r');
      DrillRig.placeRig(createVector(2000, 300));
      return { flying, walking: isWalking, places: DrillRig.rigs.map(rig => rig.pos.x === here ? 'here' : Math.round(longitude(rig.pos.x))) };
    });
    assert.deepEqual(r, { flying: 0, walking: true, places: [1200, 1300, 'here', 2000] });
  }));

  test('destroyers aim at the middle of a base, and missiles damage it', play(async ({ run }) => {
    const r = await run(() => {
      const base = MoonBase.moonBases[0], destroyer = new Destroyer(createVector(0, 0), createVector(0, 0)), before = base.health;
      destroyer.target = base;
      new Missile(base.pos, 10).damageNearbyEntities();
      return { off: destroyer.getTargetCenter().x - base.pos.x, damage: before - base.health };
    });
    assert.deepEqual(r, { off: 0, damage: 5 });
  }));

  test('turrets hit nests and fortresses, whichever side they are on', play(async ({ run }) => {
    const misses = await run(() => {
      const turret = new Turret(createVector(ship.pos.x, 200)), misses = [];
      turret.accuracy = 0; // Or chance decides
      for (const Kind of [Nest, AlienFortress]) {
        for (let angle = 0; angle < TWO_PI; angle += PI / 6) {
          const target = new Kind(p5.Vector.fromAngle(angle, 150).add(turret.pos), 40, color(0, 200, 0)), before = target.health;
          Alien.aliens = [];
          Nest.nests = [];
          AlienFortress.fortresses = [];
          (Kind === Nest ? Nest.nests : AlienFortress.fortresses).push(target);
          Bullet.activeObjects = [];
          turret.shoot(target);
          const [bullet] = Bullet.activeObjects;
          for (let i = 0; i < 60 && target.health === before; i++) {
            bullet.pos.add(bullet.vel); // Without the ground in the way
            bullet.checkCollisions();
          }
          if (target.health === before) misses.push(`${Kind.name} at ${Math.round(degrees(angle))}`);
        }
      }
      return misses;
    });
    assert.deepEqual(misses, []);
  }));

  test('walking uphill is slower the steeper it is, and downhill is not', play(async ({ run }) => {
    const r = await run(() => {
      Alien.aliens.length = 0;
      isWalking = true;
      astronaut.isInShip = false;
      const walk = (key, slope) => { // How far it gets in a second. The ground goes up to the right if the slope is more than 0
        for (const point of moonSurface) point.y = 400 - constrain(wrapDx(point.x - 2000), -300, 300) * slope;
        clearTerrainCache();
        astronaut.pos.set(2000, getSurfaceYAtX(2000) - astronaut.size / 2);
        astronaut.vel.set(0, 0);
        Lab.down(key);
        Lab.step(60);
        Lab.up(key);
        return Math.abs(wrapDx(astronaut.pos.x - 2000));
      };
      return { flat: walk('RIGHT', 0), up: [walk('RIGHT', 0.4), walk('LEFT', -0.4)], steep: walk('RIGHT', 1), down: [walk('RIGHT', -0.4), walk('LEFT', 0.4)] };
    });
    const near = (a, b) => Math.abs(a - b) < 3;
    assert.ok(r.flat > 100 && r.down.every(far => near(far, r.flat)), JSON.stringify(r));
    assert.ok(near(...r.up) && r.up[0] < r.flat * 0.85 && r.steep < r.up[0] * 0.85 && r.steep > r.flat * 0.4, JSON.stringify(r));
  }));

  test('a walker stands on its feet, and its rider sits in it', play(async ({ run }) => {
    const wrong = await run(() => {
      const wrong = [];
      Alien.aliens.forEach(alien => alien.pos.set(wrapX(ship.pos.x + 4000), 100));
      for (const direction of [1, -1]) {
        const walker = new WalkerRobot(createVector(1500, getCachedSurfaceYAtX(1500) - 30));
        WalkerRobot.walkers = [walker];
        walker.direction = direction;
        isWalking = true;
        astronaut.isInShip = false;
        astronaut.mountWalker(walker);
        const feet = () => WalkerRobot.LEGS.map(leg => walker.legPose(leg, 0).foot);
        for (let i = 0; i < 1500; i++) {
          const before = feet().map(({ x }) => walker.pos.x + x);
          energy = baseEnergy;
          Lab.step(1);
          let down = 0;
          feet().forEach((foot, k) => {
            const x = walker.pos.x + foot.x, above = getSurfaceYAtX(x) - (walker.pos.y + foot.y);
            if (Math.abs(wrapDx(x - before[k])) < 0.01) {
              down++;
              if (Math.abs(above + 2.7) > 0.5) wrong.push(`foot ${k} is ${above} above the ground at step ${i}`); // Its feet are a little nearer than the line
            }
          });
          if (down < 2) wrong.push(`only ${down} feet stay still at step ${i}`);
          const off = Math.hypot(wrapDx(astronaut.pos.x - walker.pos.x), astronaut.pos.y - walker.pos.y);
          if (Math.abs(off - WalkerRobot.SEAT_HEIGHT) > 0.01 || astronaut.facing !== walker.direction) wrong.push(`the rider is out of the seat at step ${i}`);
        }
        astronaut.dismountWalker();
      }
      return wrong.slice(0, 5);
    });
    assert.deepEqual(wrong, []);
  }));
});
