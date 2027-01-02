// Caves: digging them, what falls in, what lives in them, and how they are drawn
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');

// A wide flat hill with its top at 480 and its middle at x = 2500, on a plain at 760 without a sea.
// tunnel() digs into it from the left, at the height of the plain
const HILL = `
  landmarks = [];
  for (const point of moonSurface) point.y = Math.abs(wrapDx(point.x - 2500)) < 450 ? 480 : 760;
  surfaceChanged();
  Alien.aliens = []; Nest.nests = []; AlienPlant.plants = []; AlienPlant.clusterCenters = []; WindReed.reeds = [];
  var hover = (x = 2000, y = 250) => () => { energy = baseEnergy; ship.isLanded = false; ship.vel.set(0, 0); ship.pos.set(x, y); };
  var tunnel = (to, y = 725, radius = 32) => { for (let x = 1900; x <= to; x += 15) digRock({ x, y }, radius); };
  var hollow = (from, to) => moonSurface.filter(({ x, hollows }) => x > from && x < to && hollows && hollows.length).length;
`;
const inHill = check => play(async game => {
  await game.run(HILL);
  await check(game);
});

describe('caves', { concurrency: 3 }, () => {
  test('a new world has none: they all come from digging', play(async ({ run }) => {
    assert.equal(await run(() => moonSurface.filter(isAnyHollow).length), 0);
  }));

  test('missiles and bombs dig into a slope, and shots do not', inHill(async ({ run }) => {
    const r = await run(() => {
      const before = moonSurface.map(({ y }) => y).join(), isSame = () => moonSurface.map(({ y }) => y).join() === before && !moonSurface.some(isAnyHollow);
      for (let i = 0; i < 30; i++) { Bullet.addBullet(createVector(1900, 700), createVector(12, 0), 5, true); Lab.step(5, hover()); }
      const shots = isSame(), wall = 1900 + Array.from({ length: 300 }, (_, i) => i).find(i => isRock({ x: 1900 + i, y: 700 }));
      for (let i = 0; i < 4; i++) blastRock(createVector(wall + i * 30, 700), createVector(6, 0), 40, { width: 110, depth: 50 });
      return { shots, hollow: hollow(1900, 2500), opened: !isRock({ x: wall + 60, y: 700 }), top: getSurfaceYAtX(2500) };
    });
    assert.ok(r.shots, 'shots changed the ground');
    assert.ok(r.hollow > 8 && r.opened, JSON.stringify(r));
    assert.equal(r.top, 480);
  }));

  test('a bomb on open ground leaves a bowl, not a cave', inHill(async ({ run }) => {
    const r = await run(() => {
      blastRock(createVector(4500, 760), createVector(0, 5), 30, { width: 90, depth: 40 });
      return { hollow: moonSurface.filter(isAnyHollow).length, deeper: getSurfaceYAtX(4500) - 760 };
    });
    assert.ok(r.hollow === 0 && r.deeper > 10, JSON.stringify(r));
  }));

  test('a narrow tunnel holds, and a hall that is too tall falls in', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2200);
      Lab.step(600, hover());
      const narrow = hollow(2080, 2200), quiet = groundChanges.loose.length;
      for (let x = 2250; x <= 2750; x += 20) for (const y of [600, 640, 680, 720, 760]) digRock({ x, y }, 32);
      const wide = hollow(2250, 2750);
      Lab.step(1500, hover());
      return { narrow, quiet, wide, left: hollow(2250, 2750), loose: groundChanges.loose.length, top: getSurfaceYAtX(2500) };
    });
    assert.ok(r.narrow > 15 && r.quiet === 0, `the tunnel: ${JSON.stringify(r)}`);
    assert.ok(r.left < r.wide * 0.7, `the hall: ${JSON.stringify(r)}`);
    assert.equal(r.loose, 0, 'the rock never comes to rest');
  }));

  // The rock in front and behind holds a roof, so only its height counts while there is solid rock at one end
  test('a low tunnel holds however long it is, in a quake too, and a hill can not stand on nothing', play(async ({ run }) => {
    await run(HILL);
    const r = await run(() => {
      for (const point of moonSurface) point.y = point.x > 2000 && point.x < 4000 ? 480 : 760;
      surfaceChanged();
      tunnel(3200, 698, 42);
      Lab.step(600, hover());
      const long = hollow(2000, 4000);
      earthquakeManager.start();
      Lab.step(900, hover());
      const shaken = hollow(2000, 4000);
      for (let x = 3200; x <= 4100; x += 15) digRock({ x, y: 698 }, 42); // Out at the other side
      const through = hollow(2000, 4000);
      Lab.step(1500, hover());
      return { long, shaken, through, left: hollow(2000, 4000), loose: groundChanges.loose.length };
    });
    assert.ok(r.long > 220 && r.shaken > r.long * 0.9, JSON.stringify(r));
    assert.ok(r.left < r.through * 0.95 && r.left > r.through * 0.3, `the middle should fall in, and not the rest: ${JSON.stringify(r)}`);
    assert.equal(r.loose, 0);
  }));

  test('missiles dig a tunnel, and do not bring the hill down', inHill(async ({ run }) => {
    const r = await run(() => {
      for (let i = 0; i < 8; i++) {
        const missile = new Missile(createVector(1900, 705), 10);
        for (let x = 1900; x < 3000 && !isRock({ x, y: 705 }); x += 3) missile.pos.x = x;
        missile.vel.set(7, 0);
        missile.explode();
        Lab.step(60, hover());
      }
      Lab.step(900, hover());
      return { hollow: hollow(1900, 2900), top: getSurfaceYAtX(2500) };
    });
    assert.ok(r.hollow > 50, JSON.stringify(r));
    assert.equal(r.top, 480);
  }));

  test('a meteor in a cave leaves its crater in the floor there, and not on top of the hill', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2250);
      Lab.step(300, hover());
      const place = { x: 2160, y: 725 }, look = () => [getSurfaceYAtX(place.x), groundUnder(place)], [top, floor] = look();
      const meteor = new Meteor(createVector(place.x, floor - 5), createVector(0, 5), 20);
      meteor.reshapeMoonSurface();
      const [topAfter, floorAfter] = look();
      return { under: isUnderground(place), top: topAfter - top, floor: floorAfter - floor };
    });
    assert.ok(r.under && Math.abs(r.top) < 0.01 && r.floor > 5, JSON.stringify(r));
  }));

  test('the rock is always in order, whatever is dug', inHill(async ({ run }) => {
    const wrong = await run(() => {
      const out = [];
      for (let n = 0; n < 120; n++) {
        const x = random(2000, 3000);
        digRock({ x, y: random(getSurfaceYAtX(x), 860) }, random(15, 45));
        Lab.step(8, hover());
        moonSurface.forEach((point, i) => {
          let below = point.y;
          for (const { roof, floor } of point.hollows || []) {
            if (!(roof >= below && floor > roof)) out.push(`${i} after ${n}: ${JSON.stringify([point.y, point.hollows])}`);
            below = floor;
          }
        });
        if (moonSurface[0].y !== moonSurface.at(-1).y) out.push('the ends do not meet');
      }
      return out.slice(0, 3);
    });
    assert.deepEqual(wrong, []);
  }));

  test('the ship flies in, and can not pass through the rock', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2330);
      Lab.step(60, hover());
      const inside = [];
      ship.pos.set(1960, 722);
      for (let i = 0; i < 400; i++) {
        energy = baseEnergy;
        ship.isLanded = false;
        ship.vel.set(2, 0);
        ship.pos.y = Math.min(ship.pos.y, groundUnder(ship.pos) - 15);
        Lab.step(1);
        inside.push([ship.pos.x, isRock(ship.pos)]);
      }
      return { deepest: Math.max(...inside.map(([x]) => x)), inRock: inside.filter(([, rock]) => rock).length, underground: isUnderground({ x: 2250, y: 722 }) };
    });
    assert.ok(r.underground && r.deepest > 2250 && r.deepest < 2380, JSON.stringify(r));
    assert.equal(r.inRock, 0);
  }));

  test('aliens find their way in, and never fly through rock', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2330);
      Lab.step(60, hover());
      for (let i = 0; i < 8; i++) Alien.aliens.push(new Alien(createVector(1500 + i * 40, 500), createVector(0, 0), 20, 300));
      for (let i = 0; i < 4; i++) Hunter.hunters.push(new Hunter(createVector(1600 + i * 40, 550), createVector(0, 0), 20));
      let inRock = 0, entered = 0;
      for (let i = 0; i < 1500; i++) {
        energy = baseEnergy;
        ship.isLanded = false;
        ship.vel.set(0, 0);
        ship.pos.set(2290, 722);
        Lab.step(1);
        for (const { pos } of [...Alien.aliens, ...Hunter.hunters]) { if (isRock(pos)) inRock++; if (isUnderground(pos)) entered++; }
      }
      return { inRock, entered };
    });
    assert.equal(r.inRock, 0);
    assert.ok(r.entered > 0, 'none came in');
  }));

  test('bombs dig down far below the screen, and the cave above holds', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2500);
      const stay = y => hover(2300, y), floor = () => groundUnder({ x: 2300, y: 725 }), { roof } = airAt({ x: 2300, y: 725 });
      for (let n = 0; n < 60; n++) {
        blastRock(createVector(2300 + (n % 3 - 1) * 12, floor() - 4), createVector(0, 4), 30, { width: 60, depth: 25 });
        Lab.step(10, stay(725));
      }
      Lab.step(600, stay(725));
      const deep = floor();
      for (let i = 0; i < 60; i++) { Lab.step(4, stay(deep - 40)); Lab.frame(); }
      return { deep, bottom: GROUND_BOTTOM, roof: airAt({ x: 2300, y: 725 }).roof - roof, ship: ship.pos.y, isRock: isRock(ship.pos), onScreen: screenSpot(ship.pos).y / height, drawn: Caves3D.hasWalls(Math.round(2300 / surfaceStep())) };
    });
    assert.ok(r.deep > r.bottom - 100 && Math.abs(r.roof) < 1, JSON.stringify(r));
    assert.ok(Math.abs(r.ship - r.deep) < 50 && !r.isRock && r.drawn && r.onScreen > 0.4 && r.onScreen < 0.8, JSON.stringify(r));
  }));

  test('worms crawl into a cave, turn round at its end and come out again', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2250);
      Lab.step(60, hover());
      const worm = new AlienWorm(createVector(1950, 745), color(99), 1), [{ pos }] = worm.segments;
      worm.speed = 2;
      let inside = 0, inRock = 0, deepest = 0;
      for (let i = 0; i < 400; i++) {
        worm.crawl(worm.speed);
        if (isUnderground(pos)) inside++;
        if (isRock(pos)) inRock++;
        deepest = Math.max(deepest, pos.x);
      }
      return { inside, inRock, deepest, x: pos.x, direction: worm.direction };
    });
    assert.ok(r.inside > 50 && r.deepest > 2200 && r.deepest < 2300, JSON.stringify(r));
    assert.equal(r.inRock, 0);
    assert.ok(r.direction === -1 && r.x < 2000, JSON.stringify(r));
  }));

  test('a missile fired in a cave flies along it, whichever way the ship leans', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2400);
      Lab.step(60, hover());
      const inside = hover(2200, 735), roof = airAt({ x: 2200, y: 725 }).roof, flown = [];
      for (const lean of [0.4, -0.4]) {
        Lab.step(1, inside);
        ship.angle = -HALF_PI + lean;
        Missile.lastLaunchTime = -Infinity;
        Missile.launchMissile();
        const { x } = activeMissile.pos, missile = activeMissile;
        Lab.step(12, inside);
        flown.push(missile.pos.x - x);
        missile.active = false;
        Lab.step(2, inside);
      }
      return { flown, roof: airAt({ x: 2200, y: 725 }).roof - roof };
    });
    assert.ok(r.flown[0] > 40 && r.flown[1] < -40, JSON.stringify(r));
    assert.ok(Math.abs(r.roof) < 1, 'it hit the roof');
  }));

  test('there is no wind in a cave, and no wingmen', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2400);
      Lab.step(60, hover());
      wind.set(0.3, 0);
      const pushed = y => { const bomb = new Bomb(createVector(2200, y), createVector(0, 0), 10); bomb.update(); return bomb.vel.x; };
      ship.pos.set(2200, 735);
      Wingman.MAX_WINGMEN = 1;
      key = 'q';
      handlePlayingState();
      const called = Wingman.wingmen.length;
      ship.pos.set(2200, 300);
      handlePlayingState();
      return { inside: pushed(720), outside: pushed(300), called, calledOutside: Wingman.wingmen.length };
    });
    assert.ok(r.inside === 0 && r.outside > 0.2, JSON.stringify(r));
    assert.deepEqual([r.called, r.calledOutside], [0, 1]);
  }));

  test('a wingman that flies against the rock costs the player nothing', inHill(async ({ run }) => {
    const lost = await run(() => {
      tunnel(2200);
      const wingman = new Wingman(createVector(2150, 725), createVector(4, 0), 14);
      wingman.isActive = true;
      Wingman.wingmen.push(wingman);
      while (wingman.pos.x < 2400 && !touchesCave(wingman.pos, 7)) wingman.pos.x++;
      energy = baseEnergy;
      wingman.hitRock();
      return [baseEnergy - energy, Wingman.wingmen.length];
    });
    assert.deepEqual(lost, [0, 0]);
  }));

  test('turrets do not shoot at what is behind rock', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2400);
      const alien = new Alien(createVector(2200, 700), createVector(0, 0), 20, 300), turret = new Turret(createVector(2200, 465));
      Alien.aliens = [alien];
      AlienWorm.worms = [];
      turret.range = 300;
      const under = turret.findClosestTarget() === alien;
      alien.pos.y = 300;
      return [under, turret.findClosestTarget() === alien];
    });
    assert.deepEqual(r, [false, true]);
  }));

  test('what stands on the hill comes down with it', inHill(async ({ run }) => {
    const gaps = await run(() => {
      const at = x => createVector(x, 480 - 10);
      Nest.nests.push(new Nest(at(2400), 40, color(0, 200, 0)));
      turrets.push(new Turret(at(2500)));
      DrillRig.rigs.push(new DrillRig(at(2600)));
      const things = { nest: Nest.nests[0], turret: turrets[0], rig: DrillRig.rigs[0] };
      for (let x = 2250; x <= 2750; x += 20) for (const y of [530, 570, 610]) digRock({ x, y }, 30);
      Lab.step(1500, hover());
      return { dropped: getSurfaceYAtX(2500) - 480, ...Object.fromEntries(Object.entries(things).map(([name, { pos, size }]) => [name, Math.abs(groundUnder(pos) - pos.y - size / 2)])) };
    });
    assert.ok(gaps.dropped > 20, `the hill is still there: ${JSON.stringify(gaps)}`);
    for (const name of ['nest', 'turret', 'rig']) assert.ok(gaps[name] < 2, `${name} is ${gaps[name]} from the ground`);
  }));

  test('come back from a saved game', inHill(async ({ run }) => {
    const r = await run(() => {
      tunnel(2250);
      Lab.step(300, hover());
      const look = () => JSON.stringify(moonSurface.map(({ y, hollows }) => [y, hollows && hollows.length ? hollows : null])), before = look(), count = hollow(1900, 2400);
      GameStateManager.saveGame();
      for (let x = 2100; x < 2900; x += 30) digRock({ x, y: 600 }, 40);
      const changed = look() !== before, loaded = GameStateManager.loadGame();
      return { count, changed, loaded, same: look() === before };
    });
    assert.ok(r.count > 10 && r.changed && r.loaded && r.same, JSON.stringify(r));
  }));

  test('a hall that is falling in goes on falling after loading', inHill(async ({ run }) => {
    const r = await run(() => {
      for (let x = 2250; x <= 2750; x += 20) for (const y of [600, 640, 680, 720, 760]) digRock({ x, y }, 32);
      Lab.step(30, hover());
      const before = hollow(2200, 2800);
      GameStateManager.saveGame();
      const loaded = GameStateManager.loadGame();
      Lab.step(1500, hover());
      return { before, loaded, after: hollow(2200, 2800) };
    });
    assert.ok(r.loaded && r.before > 80 && r.after < r.before * 0.7, JSON.stringify(r));
  }));

  test('every cave is drawn where it is, even those dug out of sight', inHill(async ({ run }) => {
    const r = await run(() => {
      Lab.step(1, hover(7000));
      Lab.frame();
      // Several, over more than one section of the walls, and far from the camera
      tunnel(2200);
      for (let x = 2900; x >= 2650; x -= 15) digRock({ x, y: 725 }, 30);
      Lab.step(300, hover(7000));
      let frames = 0;
      do { Lab.frame(); frames++; } while (Caves3D.isBehind && frames < 50);
      const look = () => {
        const points = moonSurface.map((_, i) => i).filter(i => [-2, -1, 0, 1, 2].every(d => isAnyHollow(surfacePoint(i + d))));
        return { points: points.length, floor: Math.max(...points.map(i => Caves3D.floorError(i))), bare: points.filter(i => !Caves3D.hasWalls(i)).length };
      };
      const away = look();
      Lab.step(60, hover(2400));
      Lab.frame();
      return { frames, away, near: look() };
    });
    assert.ok(r.frames < 50, 'the drawing never catches up');
    for (const seen of [r.away, r.near]) {
      assert.ok(seen.points > 30, JSON.stringify(r));
      assert.ok(seen.floor < 4, `the drawn floor is ${seen.floor} off`);
      assert.equal(seen.bare, 0, 'there are caves without a back wall');
    }
  }));
});
