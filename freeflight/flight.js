// Free-flight prototype: the ship, a chase camera, shooting and a few aliens over the land in land.js.
//
// The ship is steered by where its nose points: `yaw` turns it, `pitch` raises the nose. Thrust
// pushes along the nose and gravity pulls down, as in the main game. The simulation runs at a fixed
// 60 steps a second, and drawing blends between the last two steps.
(() => {
  const { clamp, mix, smooth } = Maths3D;
  const { near, apart, hash } = Land;

  // --- Things to tune ---
  const FLIGHT = {
    gravity: 0.045,
    thrust: 0.17,
    drag: 0.985,        // Speed kept each step. With thrust, this sets the top speed
    grip: 0.03,         // How quickly thrust turns a sideways slide into forward flight. 0 is pure drift
    turn: 0.034,
    nose: 0.03,
    mouse: 0.0022,
    lowestNose: -1.2,
    ceiling: 1500,
    safeSpeed: 3.4,     // Fastest safe landing
    fireGap: 8,
    bulletSpeed: 26
  };
  const AIM = { range: 1700, sideways: 0.26, above: 0.9, below: 1.2 }; // Where shots are helped on to a target
  const CAMERA = { back: 200, lift: 0.34, landingLift: 0.95, ahead: 130, turn: 0.1, lens: 62 };

  const STEP = 1000 / 60, UPRIGHT = Math.PI / 2;
  const SHIP_SCALE = 15, SHIP_RADIUS = 20, ALIEN_RADIUS = 24, NEST_RADIUS = 58, ALIEN_SHOT = 15;
  const BASE_SIZE = [2.3, 2.3, 2.9], PAD_HEIGHT = 46;

  let state = 'title', frame = 0, wave = 1, kills = 0;
  let ship, base, nests = [], aliens = [], shots = [], bombs = [], blasts = [], puffs = [], shards = [];
  let eye = { x: 0, y: 300, z: 0, yaw: 0, lift: 0.3, ahead: 0 };
  let target = null, message = '', messageUntil = 0, waveAt = 0;
  const random = Math.random, between = (a, b) => a + random() * (b - a);

  const forward = (yaw, pitch = 0) => ({ x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.sin(yaw) * Math.cos(pitch) });
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const turnBetween = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  // --- Input ---
  const keys = new Set(), buttons = new Set();
  const held = (...names) => names.some(name => keys.has(name));
  const thrusting = () => held('ArrowUp') || buttons.has(2);
  const firing = () => held('Space') || buttons.has(0);
  let mouseX = 0, mouseY = 0;

  addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey) return;
    if (/^Arrow|^Space$/.test(event.code)) event.preventDefault();
    keys.add(event.code);
    if (event.code === 'Enter' && !event.repeat && state !== 'playing') start();
  });
  addEventListener('keyup', event => keys.delete(event.code));
  addEventListener('blur', () => { keys.clear(); buttons.clear(); });
  addEventListener('contextmenu', event => event.preventDefault());
  addEventListener('mousedown', event => {
    if (state !== 'playing') return;
    if (document.pointerLockElement) buttons.add(event.button);
    else renderer.domElement.requestPointerLock();
  });
  addEventListener('mouseup', event => buttons.delete(event.button));
  addEventListener('mousemove', event => {
    if (!document.pointerLockElement) return;
    mouseX += event.movementX;
    mouseY += event.movementY;
  });

  // --- Sound ---
  const sound = (() => {
    const buffers = {}, lastPlayed = {};
    let context, engine;
    const files = ['shipThrust', 'shipShooting', 'shipHit', 'shipBomb', 'shipDropOffPod', 'alienShooting', 'alienDestruction',
      'nestDestruction', 'missileImpact', 'gameOver', 'nextLevel'];
    return {
      async open() {
        if (context) return context.resume();
        context = new AudioContext();
        await Promise.all(files.map(async name => {
          const response = await fetch(`../assets/${name}.wav`);
          buffers[name] = await context.decodeAudioData(await response.arrayBuffer());
        }));
        engine = context.createGain();
        engine.gain.value = 0;
        engine.connect(context.destination);
        const loop = context.createBufferSource();
        loop.buffer = buffers.shipThrust;
        loop.loop = true;
        loop.connect(engine);
        loop.start();
      },
      // Quieter when it happens further from the ship
      play(name, volume = 1, from) {
        if (!buffers[name] || frame - (lastPlayed[name] || -99) < 4) return;
        lastPlayed[name] = frame;
        const source = context.createBufferSource(), level = context.createGain();
        source.buffer = buffers[name];
        level.gain.value = volume * (from ? clamp(1 - gap(from, ship) / 2600, 0, 1) ** 2 : 1);
        source.connect(level).connect(context.destination);
        source.start();
      },
      engine(on) { if (engine) engine.gain.setTargetAtTime(on ? 0.2 : 0, context.currentTime, 0.04); }
    };
  })();

  // --- Starting ---
  function newShip() {
    const ground = base.y;
    return {
      x: base.x, y: ground + SHIP_RADIUS, z: base.z, vx: 0, vy: 0, vz: 0,
      yaw: 0.6, pitch: UPRIGHT, roll: 0, turning: 0, landed: true, atBase: true,
      energy: 100, reload: 0, bombReload: 0, hurt: 0, burning: false, flown: false
    };
  }

  function placeNests(count) {
    for (let i = 0; i < count; i++) {
      const spot = Land.findSpot([base, ...nests], 2000, random);
      nests.push({ x: spot.x, z: spot.z, y: Land.height(spot.x, spot.z) + 30, health: 8, hatch: 60 + i * 50, face: random() * 6, hit: 0 });
      for (let n = 0; n < 2; n++) hatch(nests[nests.length - 1]);
    }
  }

  function hatch(nest) {
    const angle = random() * 6.3;
    aliens.push({
      nest, x: nest.x, y: nest.y + 60, z: nest.z, vx: Math.cos(angle) * 3, vy: 3, vz: Math.sin(angle) * 3,
      health: 2, reload: between(90, 220), seed: random() * 100, face: 0, attackMode: false, hit: 0
    });
  }

  function start() {
    sound.open().catch(error => console.warn('No sound:', error));
    nests = []; aliens = []; shots = []; bombs = []; blasts = []; puffs = []; shards = [];
    wave = 1; kills = 0; waveAt = 0;
    ship = newShip();
    placeNests(3);
    eye.yaw = ship.yaw;
    remember([ship]);
    state = 'playing';
    say('', 0);
  }

  function say(text, steps = 150) { message = text; messageUntil = frame + steps; }

  // --- Simulation ---
  const everything = () => [ship, ...aliens, ...shots, ...bombs, ...blasts, ...puffs, ...shards, ...nests, base];

  function remember(items) {
    for (const item of items) { item.px = item.x; item.py = item.y; item.pz = item.z; }
    ship.pyaw = ship.yaw; ship.ppitch = ship.pitch; ship.proll = ship.roll;
  }

  // Keeps an item on the copy of the land nearest the ship
  function settle(item) {
    const dx = near(item.x, ship.x) - item.x, dz = near(item.z, ship.z) - item.z;
    if (dx) { item.x += dx; item.px += dx; }
    if (dz) { item.z += dz; item.pz += dz; }
  }

  const overPad = (x, z) => Math.hypot(apart(x, base.x) / (50 * BASE_SIZE[0]), apart(z, base.z) / (31 * BASE_SIZE[2])) < 1;
  // The height of whatever is underneath, including the base if it is not overhead
  const floorAt = (x, y, z) => (overPad(x, z) && y > base.y - 12 ? base.y : Land.height(x, z));

  function step() {
    frame++;
    const all = everything();
    remember(all);
    eye.px = eye.x; eye.py = eye.y; eye.pz = eye.z; eye.pyaw = eye.yaw;
    if (state === 'playing') moveShip();
    moveAliens();
    moveShots();
    moveBombs();
    moveEffects();
    for (const item of everything()) {
      if (item.px === undefined) { item.px = item.x; item.py = item.y; item.pz = item.z; }
      settle(item);
    }
    if (state === 'playing') {
      target = findTarget();
      checkWave();
    }
    moveEye();
    sound.engine(state === 'playing' && ship.burning);
  }

  function moveShip() {
    const s = ship;
    const steer = (held('ArrowLeft', 'KeyA') ? 1 : 0) - (held('ArrowRight', 'KeyD') ? 1 : 0);
    const lift = (held('KeyS') ? 1 : 0) - (held('KeyW') ? 1 : 0);
    s.turning += (steer * FLIGHT.turn - s.turning) * 0.2;
    const mouseTurn = -mouseX * FLIGHT.mouse;
    s.yaw += s.turning + mouseTurn;
    if (!s.landed) s.pitch = clamp(s.pitch + lift * FLIGHT.nose - mouseY * FLIGHT.mouse, FLIGHT.lowestNose, UPRIGHT);
    mouseX = mouseY = 0;
    const bank = clamp((s.turning + mouseTurn) * -17, -0.75, 0.75) * Math.cos(s.pitch); // Leans into turns, for looks only
    s.roll += (bank - s.roll) * 0.12;

    s.burning = thrusting();
    const nose = forward(s.yaw, s.pitch);
    if (s.burning) {
      s.landed = s.atBase = false;
      s.vx += nose.x * FLIGHT.thrust; s.vy += nose.y * FLIGHT.thrust; s.vz += nose.z * FLIGHT.thrust;
      const ahead = forward(s.yaw), along = s.vx * ahead.x + s.vz * ahead.z;
      const grip = FLIGHT.grip * Math.cos(s.pitch);
      s.vx += (ahead.x * along - s.vx) * grip; s.vz += (ahead.z * along - s.vz) * grip;
      for (let i = 0; i < 2; i++) {
        smoke(s.x - nose.x * 24, s.y - nose.y * 24, s.z - nose.z * 24,
          s.vx - nose.x * 4 + between(-0.7, 0.7), s.vy - nose.y * 4 + between(-0.7, 0.7), s.vz - nose.z * 4 + between(-0.7, 0.7),
          between(3, 6), 18, random() < 0.5 ? [255, 190, 80] : [255, 120, 50]);
      }
    }

    if (s.landed) {
      s.pitch += (UPRIGHT - s.pitch) * 0.12; // Settles on its tail
      if (s.atBase) s.energy = Math.min(100, s.energy + 0.4);
      if (!s.atBase) s.y = Land.height(s.x, s.z) + SHIP_RADIUS; // The ground may have been bombed away
    } else {
      s.vy -= FLIGHT.gravity;
      s.vx *= FLIGHT.drag; s.vy *= FLIGHT.drag; s.vz *= FLIGHT.drag;
      s.x += s.vx; s.y += s.vy; s.z += s.vz;
      if (s.y > FLIGHT.ceiling) { s.y = FLIGHT.ceiling; s.vy = Math.min(0, s.vy); }
      touchGround();
      if (s.y - floorAt(s.x, s.y, s.z) > 120) s.flown = true;
    }

    s.hurt = Math.max(0, s.hurt - 1);
    s.reload--; s.bombReload--;
    if (firing() && s.reload <= 0) shoot(nose);
    if (held('ArrowDown') && s.bombReload <= 0 && !s.landed) {
      s.bombReload = 32;
      bombs.push({ x: s.x, y: s.y - 20, z: s.z, vx: s.vx, vy: s.vy - 1, vz: s.vz });
      sound.play('shipBomb', 0.7);
    }
  }

  function touchGround() {
    const s = ship, floor = floorAt(s.x, s.py, s.z), onPad = floor === base.y && overPad(s.x, s.z);
    if (s.y > floor + SHIP_RADIUS) return;
    const up = onPad ? { x: 0, y: 1, z: 0 } : Land.normal(s.x, s.z);
    const speed = Math.hypot(s.vx, s.vy, s.vz), into = -(s.vx * up.x + s.vy * up.y + s.vz * up.z);
    s.y = floor + SHIP_RADIUS;
    if (speed < FLIGHT.safeSpeed && up.y > 0.82) {
      if (s.burning) return; // Skimming or taking off
      s.landed = true;
      s.atBase = onPad;
      s.vx = s.vy = s.vz = 0;
      sound.play('shipDropOffPod', 0.5);
      if (onPad && s.energy < 99) say('RECHARGING', 90);
      return;
    }
    if (into <= 0) return;
    // Bounce, and take damage for how hard it was
    s.vx = (s.vx + up.x * into * 1.5) * 0.8; s.vy = (s.vy + up.y * into * 1.5) * 0.9; s.vz = (s.vz + up.z * into * 1.5) * 0.8;
    if (into > 2) {
      burst(s.x, floor, s.z, 26, [150, 190, 255]);
      hurt((into - 2) * 7);
    }
  }

  function hurt(amount) {
    if (state !== 'playing') return;
    ship.energy -= amount;
    ship.hurt = 12;
    sound.play('shipHit', 0.7);
    if (ship.energy > 0) return;
    ship.energy = 0;
    state = 'over';
    target = null;
    blast(ship.x, ship.y, ship.z, 130);
    sound.play('gameOver');
  }

  // The best thing to shoot at. It has to be roughly ahead, but can be well above or below
  function findTarget() {
    let best = null, bestScore = Infinity;
    for (const item of [...aliens, ...nests]) {
      const dx = item.x - ship.x, dy = item.y - ship.y, dz = item.z - ship.z, flat = Math.hypot(dx, dz), far = Math.hypot(flat, dy);
      const aside = Math.abs(turnBetween(Math.atan2(-dz, dx), ship.yaw)), rise = Math.atan2(dy, flat);
      if (far > AIM.range || aside > AIM.sideways + 30 / far || rise > AIM.above || rise < -AIM.below) continue;
      const score = far * (1 + aside * 4) * (item === target ? 0.7 : 1); // Prefers to stay on the same one
      if (score < bestScore) { best = item; bestScore = score; }
    }
    return best;
  }

  function aimAt(from, item, speed) {
    const time = gap(from, item) / speed;
    const dx = item.x + (item.vx || 0) * time - from.x, dy = item.y + (item.vy || 0) * time - from.y, dz = item.z + (item.vz || 0) * time - from.z;
    const far = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / far, y: dy / far, z: dz / far };
  }

  function shoot(nose) {
    ship.reload = FLIGHT.fireGap;
    const way = target ? aimAt(ship, target, FLIGHT.bulletSpeed) : nose, speed = FLIGHT.bulletSpeed;
    shots.push({
      x: ship.x + nose.x * 26, y: ship.y + nose.y * 26, z: ship.z + nose.z * 26,
      vx: way.x * speed, vy: way.y * speed, vz: way.z * speed, life: 75, mine: true
    });
    sound.play('shipShooting', 0.35);
  }

  function moveAliens() {
    for (const nest of nests) {
      nest.hit = Math.max(0, nest.hit - 1);
      if (state === 'playing' && --nest.hatch <= 0) {
        nest.hatch = 620;
        if (aliens.filter(alien => alien.nest === nest).length < 4) hatch(nest);
      }
    }
    for (const a of aliens) {
      const away = gap(a, ship), t = frame / 60 + a.seed;
      a.attackMode = state === 'playing' && !ship.atBase && away < 1500;
      // Circles the ship when hunting, or its nest when not
      const round = a.attackMode ? 260 : 330, middle = a.attackMode ? ship : a.nest;
      const goal = {
        x: middle.x + Math.cos(t * 0.7 + a.seed) * round,
        y: middle.y + (a.attackMode ? 50 : 170) + Math.sin(t * 1.3) * 70,
        z: middle.z + Math.sin(t * 0.7 + a.seed) * round
      };
      goal.x = near(goal.x, a.x); goal.z = near(goal.z, a.z);
      goal.y = Math.max(goal.y, Land.height(a.x, a.z) + 70);
      const far = gap(goal, a) || 1, push = 0.13;
      a.vx = (a.vx + (goal.x - a.x) / far * push) * 0.975;
      a.vy = (a.vy + (goal.y - a.y) / far * push) * 0.975;
      a.vz = (a.vz + (goal.z - a.z) / far * push) * 0.975;
      for (const other of aliens) { // Keep a little apart
        const close = other !== a && gap(a, other);
        if (close && close < 80) { a.vx += (a.x - other.x) / close * 0.1; a.vz += (a.z - other.z) / close * 0.1; }
      }
      a.x += a.vx; a.y += a.vy; a.z += a.vz;
      const floor = Land.height(a.x, a.z) + 40;
      if (a.y < floor) { a.y = floor; a.vy = Math.max(a.vy, 1); }
      a.hit = Math.max(0, a.hit - 1);

      const look = a.attackMode ? Math.atan2(ship.x - a.x, ship.z - a.z) : Math.atan2(a.vx, a.vz);
      a.face += turnBetween(look, a.face) * 0.08;

      if (!a.attackMode) continue;
      if (--a.reload <= 0 && away < 950) {
        a.reload = between(70, 160);
        const way = aimAt(a, ship, ALIEN_SHOT), miss = 0.045;
        shots.push({
          x: a.x, y: a.y, z: a.z, life: 130, mine: false,
          vx: (way.x + between(-miss, miss)) * ALIEN_SHOT, vy: (way.y + between(-miss, miss)) * ALIEN_SHOT, vz: (way.z + between(-miss, miss)) * ALIEN_SHOT
        });
        sound.play('alienShooting', 0.5, a);
      }
      if (away < ALIEN_RADIUS + SHIP_RADIUS) { hurt(12); a.health = 0; }
    }
    for (const a of aliens) if (a.health <= 0) { blast(a.x, a.y, a.z, 60, [90, 255, 110]); sound.play('alienDestruction', 0.7, a); kills++; }
    aliens = aliens.filter(a => a.health > 0);
  }

  function moveShots() {
    for (const shot of shots) {
      shot.x += shot.vx; shot.y += shot.vy; shot.z += shot.vz;
      shot.life--;
      if (shot.mine) {
        const victim = aliens.find(a => gap(a, shot) < ALIEN_RADIUS + 12) || nests.find(nest => gap(nest, shot) < NEST_RADIUS + 8);
        if (victim) { victim.health--; victim.hit = 6; shot.life = 0; burst(shot.x, shot.y, shot.z, 12, [255, 240, 120]); continue; }
      } else if (state === 'playing' && gap(ship, shot) < SHIP_RADIUS + 6) {
        hurt(7);
        shot.life = 0;
        continue;
      }
      if (shot.y < floorAt(shot.x, shot.y + 12, shot.z)) { shot.life = 0; burst(shot.x, shot.y, shot.z, 10, [150, 190, 255]); }
    }
    shots = shots.filter(shot => shot.life > 0);
    clearNests();
  }

  function clearNests() {
    for (const nest of nests) {
      if (nest.health > 0) continue;
      blast(nest.x, nest.y, nest.z, 190, [120, 255, 120]);
      Land.crater(nest.x, nest.z, 170, 60);
      sound.play('nestDestruction', 1, nest);
      say('NEST DESTROYED', 110);
    }
    nests = nests.filter(nest => nest.health > 0);
  }

  function moveBombs() {
    bombs = bombs.filter(bomb => {
      bomb.vy -= 0.13;
      bomb.x += bomb.vx; bomb.y += bomb.vy; bomb.z += bomb.vz;
      const hit = nests.some(nest => gap(nest, bomb) < NEST_RADIUS + 10) || aliens.some(a => gap(a, bomb) < ALIEN_RADIUS + 10);
      const floor = floorAt(bomb.x, bomb.py, bomb.z);
      if (!hit && bomb.y > floor) return true;
      blast(bomb.x, Math.max(bomb.y, floor), bomb.z, 150);
      if (!overPad(bomb.x, bomb.z)) Land.crater(bomb.x, bomb.z, 150, 55);
      for (const item of [...aliens, ...nests]) if (gap(item, bomb) < 190) { item.health -= 4; item.hit = 10; }
      if (gap(ship, bomb) < 130) hurt(15);
      sound.play('missileImpact', 0.8, bomb);
      return false;
    });
    clearNests();
  }

  function checkWave() {
    if (nests.length || aliens.length) return;
    if (!waveAt) {
      waveAt = frame + 260;
      say('SECTOR CLEAR', 240);
      sound.play('nextLevel', 0.7);
    } else if (frame >= waveAt) {
      waveAt = 0;
      wave++;
      placeNests(2 + wave);
      say('WAVE ' + wave);
    }
  }

  // --- Effects ---
  function smoke(x, y, z, vx, vy, vz, size, life, color) {
    if (puffs.length < 380) puffs.push({ x, y, z, vx, vy, vz, size, life, full: life, color, seed: random() * 9 });
  }

  function burst(x, y, z, size, color) {
    for (let i = 0; i < 6; i++) smoke(x, y, z, between(-2, 2), between(0, 3), between(-2, 2), size * between(0.2, 0.5), 22, color);
  }

  function blast(x, y, z, size, color = [255, 170, 70]) {
    blasts.push({ x, y, z, size, color, life: 34, seed: random() * 9 });
    for (let i = 0; i < 12; i++) {
      const way = forward(random() * 6.3, between(-0.3, 1.4)), speed = between(2, 6) * (0.6 + size / 200);
      shards.push({ x, y, z, vx: way.x * speed, vy: way.y * speed, vz: way.z * speed, size: size * between(0.05, 0.13), life: 50, full: 50, seed: random() * 9, color: i % 2 ? color : [255, 235, 190] });
    }
  }

  function moveEffects() {
    for (const item of [...puffs, ...shards]) {
      item.x += item.vx; item.y += item.vy; item.z += item.vz;
      item.life--;
    }
    for (const puff of puffs) { puff.vx *= 0.94; puff.vy *= 0.94; puff.vz *= 0.94; }
    for (const shard of shards) shard.vy -= 0.13;
    for (const item of blasts) item.life--;
    const alive = item => item.life > 0;
    puffs = puffs.filter(alive); shards = shards.filter(alive); blasts = blasts.filter(alive);
  }

  // --- Camera position ---
  // Follows the heading, not the nose, so the view stays level however the ship tips
  function moveEye() {
    if (state === 'title') eye.yaw += 0.0025;
    else if (state === 'playing') eye.yaw += turnBetween(ship.yaw, eye.yaw) * CAMERA.turn;
    const speed = Math.hypot(ship.vx, ship.vz);
    // With the nose up near the ground it rises and looks down, to show where you are landing
    const height = ship.y - floorAt(ship.x, ship.y, ship.z);
    const landing = state === 'title' || ship.landed ? 0 : smooth(0.8, 1.3, ship.pitch) * smooth(420, 220, height) * smooth(1.5, 0, ship.vy);
    const wantedLift = state === 'title' ? 0.3 : mix(CAMERA.lift + Math.max(0, -ship.pitch) * 0.45, CAMERA.landingLift, landing);
    eye.lift += (wantedLift - eye.lift) * 0.06;
    eye.ahead += ((state === 'title' ? 0 : CAMERA.ahead * (1 - landing)) - eye.ahead) * 0.06;
    const lift = eye.lift;
    const back = (state === 'title' ? 330 : CAMERA.back + speed * 5), way = forward(eye.yaw);
    const spot = { x: ship.x - way.x * back * Math.cos(lift), y: ship.y + back * Math.sin(lift), z: ship.z - way.z * back * Math.cos(lift) };
    eye.x = spot.x; eye.z = spot.z;
    const lowest = Math.max(Land.height(spot.x, spot.z), Land.height((spot.x + ship.x) / 2, (spot.z + ship.z) / 2)) + 32;
    const wanted = Math.max(spot.y, lowest);
    eye.y += (wanted - eye.y) * 0.3;
    eye.y = Math.max(eye.y, Land.height(spot.x, spot.z) + 18);
    if (eye.px === undefined) { eye.px = eye.x; eye.py = eye.y; eye.pz = eye.z; eye.pyaw = eye.yaw; }
  }

  // --- Scene ---
  const SKY = { top: [11, 26, 54], middle: [33, 70, 106], horizon: [99, 151, 161] };
  const paint = rgb => new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  const swayTime = { value: 0 };
  let renderer, scene, camera, sun, sky, moon, shipModel, marker, blastLight, engineLight, swarms;

  // Lit parts sway and give off a little of their own colour, as in the main game's scene3d.js
  function partMaterial(glow) {
    if (glow) return Land.bend(new THREE.MeshBasicMaterial({ vertexColors: true }));
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.05 });
    return Land.bend(material, 'sway', shader => {
      shader.uniforms.swayTime = swayTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 sway;\nattribute float phase;\nuniform float swayTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed += sway.xyz * sin(swayTime * 3.0 + phase + sway.w - length(sway.xyz) * 6.0);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor * 0.14;');
    });
  }

  // Draws many copies of one model. place(object, item) turns and sizes each one
  function makeSwarm(model, capacity, place, tint, shadow = true) {
    const phases = new THREE.InstancedBufferAttribute(Float32Array.from({ length: capacity }, (_, i) => i * 1.7), 1);
    const parts = Models3D[model]().filter(part => !part.when).map(part => { // Nothing is bought here
      part.geometry.setAttribute('phase', phases);
      const mesh = new THREE.InstancedMesh(part.geometry, partMaterial(part.glow), capacity);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
      mesh.castShadow = shadow && !part.glow;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { ...part, mesh };
    });
    const whole = new THREE.Object3D(), piece = new THREE.Object3D(), matrix = new THREE.Matrix4(), color = new THREE.Color();
    return (items, blend) => {
      const count = Math.min(items.length, capacity);
      for (const { mesh } of parts) { mesh.count = count; mesh.visible = count > 0; }
      for (let i = 0; i < count; i++) {
        const item = items[i];
        whole.position.set(mix(item.px, item.x, blend), mix(item.py, item.y, blend), mix(item.pz, item.z, blend));
        whole.rotation.set(0, 0, 0, 'XYZ');
        whole.scale.setScalar(1);
        place(whole, item);
        whole.updateMatrix();
        for (const part of parts) {
          if (part.pose) {
            piece.position.set(0, 0, 0); piece.rotation.set(0, 0, 0); piece.scale.setScalar(1);
            part.pose(piece, item, frame / 60);
            piece.updateMatrix();
            part.mesh.setMatrixAt(i, matrix.multiplyMatrices(whole.matrix, piece.matrix));
          } else part.mesh.setMatrixAt(i, whole.matrix);
          if (item.hit) color.setRGB(1, 1, 1);
          else if (part.color) color.set(part.color(item));
          else if (part.tinted && tint) color.copy(paint(tint(item)));
          else color.setRGB(1, 1, 1);
          part.mesh.setColorAt(i, color);
        }
      }
      for (const { mesh } of parts) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    };
  }

  // The same ship as scene3d.js draws. Its nose points along +x, and its top along +y
  function buildShip() {
    const group = new THREE.Group();
    const coat = (color, glow = 0.2) => Land.bend(new THREE.MeshStandardMaterial({
      color, flatShading: true, roughness: 0.5, metalness: 0.1, emissive: color, emissiveIntensity: glow
    }));
    const add = (geometry, material, x, y, z) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    const white = coat('#e8eefc'), orange = coat('#f0441f', 0.35);
    add(new THREE.ConeGeometry(0.52, 2.7, 6), white, 0.25, 0, 0).rotation.z = -Math.PI / 2;
    for (const side of [-1, 1]) {
      const outline = new THREE.Shape();
      outline.moveTo(0.6, 0); outline.lineTo(-1.1, 1.3); outline.lineTo(-0.85, 0);
      add(new THREE.ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: false }), orange, 0, 0, side * 0.2).rotation.x = side * Math.PI / 2;
    }
    add(new THREE.ConeGeometry(0.32, 1, 3), orange, -0.65, 0.42, 0).scale.z = 0.25;
    add(new THREE.SphereGeometry(0.25, 8, 6), Land.bend(new THREE.MeshBasicMaterial({ color: '#7fe6ff' })), 0.55, 0.26, 0);
    const flame = new THREE.Group();
    flame.position.x = -1.1;
    group.add(flame);
    for (const [radius, length, color, opacity] of [[0.3, 1.5, '#ffc14a', 0.6], [0.17, 0.95, '#fffbe0', 1]]) {
      const geometry = new THREE.ConeGeometry(radius, length, 6);
      geometry.rotateZ(Math.PI / 2);
      geometry.translate(-length / 2, 0, 0);
      flame.add(new THREE.Mesh(geometry, Land.bend(new THREE.MeshBasicMaterial({ color, opacity, transparent: opacity < 1, depthWrite: opacity === 1 }))));
    }
    group.scale.setScalar(SHIP_SCALE);
    group.userData.flame = flame;
    scene.add(group);
    return group;
  }

  // A dome with stars, Neptune's rings and the moon, which travels with the camera
  function buildSky() {
    const group = new THREE.Group();
    const dome = new THREE.SphereGeometry(8000, 24, 24), p = dome.attributes.position, colors = [];
    const top = paint(SKY.top), middle = paint(SKY.middle), horizon = paint(SKY.horizon), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const up = p.getY(i) / 8000;
      c.copy(horizon).lerp(middle, smooth(0, 0.3, up)).lerp(top, smooth(0.25, 0.8, up));
      colors.push(c.r, c.g, c.b);
    }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const flat = options => ({ fog: false, depthWrite: false, ...options });
    const add = (object, order) => { object.renderOrder = order; object.frustumCulled = false; group.add(object); return object; };
    add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial(flat({ vertexColors: true, side: THREE.BackSide }))), -10);

    const stars = [];
    for (let i = 0; i < 700; i++) {
      const up = 0.12 + hash(i, 1) * 0.86, turn = hash(i, 2) * Math.PI * 2, out = Math.sqrt(1 - up * up);
      stars.push(Math.cos(turn) * out * 7800, up * 7800, Math.sin(turn) * out * 7800);
    }
    const points = new THREE.BufferGeometry();
    points.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
    add(new THREE.Points(points, new THREE.PointsMaterial(flat({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.75 }))), -9);

    [[90, 0.2], [40, 0.35], [170, 0.12], [50, 0.26]].forEach(([width, opacity], i) => {
      const band = new THREE.CylinderGeometry(7600, 7600, width, 96, 1, true);
      const mesh = add(new THREE.Mesh(band, new THREE.MeshBasicMaterial(flat({ color: '#cfe4ea', transparent: true, opacity, side: THREE.BackSide }))), -8);
      mesh.rotation.set(0.95, 0, 0.25);
      mesh.translateY(i * 190 - 300);
    });

    moon = new THREE.Mesh(Models3D.moon()[0].geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: '#2c5a80', emissiveIntensity: 0.5 }));
    moon.position.set(5200, 2500, -3600);
    moon.scale.setScalar(620);
    moon.rotation.set(0.1, -0.6, 0.25);
    group.add(moon);
    scene.add(group);
    return group;
  }

  function buildScene() {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.body.prepend(renderer.domElement);
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(paint(SKY.horizon), 900, 4100); // Hides where the land stops being drawn
    camera = new THREE.PerspectiveCamera(CAMERA.lens, 1, 4, 9500);
    scene.add(new THREE.HemisphereLight('#a9c8da', '#1b2a60', 0.62));
    sun = new THREE.DirectionalLight('#dbe6ff', 0.68);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1300, right: 1300, top: 1300, bottom: -1300, near: 10, far: 5000 });
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 3;
    engineLight = new THREE.PointLight('#ff9a4a', 0, 420, 1.6);
    blastLight = new THREE.PointLight('#ffb060', 0, 900, 1.6);
    scene.add(sun, sun.target, engineLight, blastLight);

    Land.build(scene, 7);
    const spot = Land.findSpot([], 0, () => hash(frame++, 77)); // The same place every time
    frame = 0;
    Land.flatten(spot.x, spot.z, 330);
    Land.clearScenery(spot.x, spot.z, 230);
    base = { x: spot.x, z: spot.z, y: Land.height(spot.x, spot.z) + PAD_HEIGHT, health: 1, maxHealth: 1, radarAngle: 0 };

    sky = buildSky();
    shipModel = buildShip();
    // Shows the spot directly below the ship, which makes its height easy to judge
    marker = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 24), Land.bend(new THREE.MeshBasicMaterial({ color: '#ffe35a', transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    scene.add(marker);

    const fade = item => Math.max(0.01, item.size * Math.sqrt(item.life / item.full));
    const colorOf = item => item.color;
    swarms = {
      base: makeSwarm('base', 1, o => o.scale.set(...BASE_SIZE)),
      nest: makeSwarm('nest', 12, (o, nest) => { o.scale.setScalar(NEST_RADIUS * (1 + 0.03 * Math.sin(frame / 20 + nest.face))); o.rotation.y = nest.face; }, () => [60, 200, 90]),
      alien: makeSwarm('alien', 60, (o, a) => { o.scale.setScalar(ALIEN_RADIUS); o.rotation.set(0.12, a.face, 0); }, () => [0, 255, 0]),
      shot: makeSwarm('bullet', 120, (o, shot) => {
        o.rotation.set(0, Math.atan2(-shot.vz, shot.vx), Math.atan2(shot.vy, Math.hypot(shot.vx, shot.vz)), 'YZX');
        if (shot.mine) o.scale.set(13, 2.6, 2.6); else o.scale.set(9, 6, 6);
      }, shot => (shot.mine ? [255, 235, 70] : [120, 255, 90]), false),
      bomb: makeSwarm('bomb', 20, (o, bomb) => { o.scale.setScalar(9); o.rotation.set(0, Math.atan2(-bomb.vz, bomb.vx), Math.atan2(bomb.vy, Math.hypot(bomb.vx, bomb.vz)), 'YZX'); }, () => [255, 220, 40]),
      blast: makeSwarm('fireball', 24, (o, b) => {
        o.scale.setScalar(b.size * 0.75 * Math.sin(Math.PI * Math.pow(1 - b.life / 35, 0.45)) + 0.01);
        o.rotation.set(b.seed, b.seed * 2 + frame * 0.05, 0);
      }, b => b.color.map(v => mix(v, 255, Math.max(0, b.life / 34 * 2 - 1) * 0.8)), false),
      puff: makeSwarm('puff', 380, (o, p) => { o.scale.setScalar(fade(p)); o.rotation.set(p.seed + p.life * 0.1, p.seed, 0); }, colorOf, false),
      shard: makeSwarm('shard', 160, (o, s) => { o.scale.setScalar(fade(s)); o.rotation.set(s.seed + frame * 0.15, s.seed * 2 + frame * 0.11, 0); }, colorOf, false)
    };
  }

  // --- Drawing ---
  const placeOf = (item, blend) => new THREE.Vector3(mix(item.px, item.x, blend), mix(item.py, item.y, blend), mix(item.pz, item.z, blend));
  const facing = new THREE.Vector3(0, 0, 1);

  function render(blend) {
    swayTime.value = frame / 60;
    const at = placeOf(ship, blend), yaw = ship.pyaw + (ship.yaw - ship.pyaw) * blend;
    const pitch = mix(ship.ppitch, ship.pitch, blend), nose = forward(yaw, pitch);

    camera.position.copy(placeOf(eye, blend));
    const ahead = forward(mix(eye.pyaw, eye.yaw, blend)), reach = eye.ahead;
    const shake = ship.hurt * 0.5;
    camera.lookAt(at.x + ahead.x * reach + between(-shake, shake), at.y + 22 + between(-shake, shake), at.z + ahead.z * reach);
    camera.updateMatrixWorld();
    Land.follow(camera.position.x, camera.position.z);
    sky.position.copy(camera.position);

    shipModel.visible = state !== 'over';
    shipModel.position.copy(at);
    shipModel.rotation.set(mix(ship.proll, ship.roll, blend), yaw, pitch, 'YZX');
    shipModel.userData.flame.visible = ship.burning && state === 'playing';
    shipModel.userData.flame.scale.set(between(0.8, 1.2), 1, 1);
    engineLight.intensity = shipModel.userData.flame.visible ? between(1.2, 1.7) : 0;
    engineLight.position.set(at.x - nose.x * 40, at.y - nose.y * 40, at.z - nose.z * 40);

    const floor = floorAt(at.x, at.y, at.z), height = at.y - SHIP_RADIUS - floor;
    marker.visible = state === 'playing' && height > 6;
    marker.position.set(at.x, floor + 3, at.z);
    marker.quaternion.setFromUnitVectors(facing, floor === base.y ? new THREE.Vector3(0, 1, 0) : Land.normal(at.x, at.z));
    marker.scale.setScalar(20 + clamp(height * 0.06, 0, 45));
    marker.material.opacity = mix(0.85, 0.35, clamp(height / 900, 0, 1));

    const x = Math.round(at.x / 40) * 40, z = Math.round(at.z / 40) * 40; // Whole steps stop shadow edges shimmering
    sun.target.position.set(x, 200, z);
    sun.position.set(x + 900, 2400, z - 1000);
    sun.target.updateMatrixWorld();

    const brightest = blasts.reduce((best, b) => (!best || b.life * b.size > best.life * best.size ? b : best), null);
    blastLight.intensity = brightest ? 3 * brightest.life / 34 : 0;
    if (brightest) blastLight.position.set(brightest.x, brightest.y + 30, brightest.z);

    base.radarAngle = frame * 0.02;
    swarms.base([base], blend); swarms.nest(nests, blend); swarms.alien(aliens, blend); swarms.shot(shots, blend);
    swarms.bomb(bombs, blend); swarms.blast(blasts, blend); swarms.puff(puffs, blend); swarms.shard(shards, blend);
    renderer.render(scene, camera);
    drawHud(blend);
  }

  // Where a point appears on screen, allowing for the curve of the land
  function onScreen(point) {
    const up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorldInverse), v = point.clone().applyMatrix4(camera.matrixWorldInverse);
    const rise = v.dot(up);
    v.addScaledVector(up, -(v.lengthSq() - rise * rise) * Land.BEND);
    if (v.z > -1) return null;
    v.applyMatrix4(camera.projectionMatrix);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  }

  const el = id => document.getElementById(id);

  function hint() {
    if (state !== 'playing') return '';
    if (ship.landed && ship.atBase && !ship.flown) return 'HOLD THE UP ARROW TO LIFT OFF';
    if (!ship.landed && ship.pitch > 1.2 && ship.vy > 1 && ship.y - Land.height(ship.x, ship.z) > 110 && kills === 0) return 'HOLD W TO LOWER THE NOSE AND FLY FORWARD';
    if (ship.energy < 35 && !ship.atBase) return 'LOW ENERGY: LAND SLOWLY ON YOUR BASE, NOSE UP, TO RECHARGE';
    return '';
  }

  function drawHud(blend) {
    el('title').hidden = state !== 'title';
    for (const id of ['status', 'radar']) el(id).hidden = state === 'title';
    el('hint').textContent = hint();
    el('message').textContent = state === 'over' ? 'SHIP LOST. PRESS ENTER' : frame < messageUntil ? message : '';
    const spot = target && onScreen(placeOf(target, blend));
    el('reticle').hidden = !spot;
    if (spot) el('reticle').style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    if (state === 'title') return;
    el('energy').style.width = ship.energy + '%';
    el('energy').style.background = ship.energy < 35 ? '#ff6a4a' : '#7fe6ff';
    const height = Math.max(0, Math.round(ship.y - SHIP_RADIUS - floorAt(ship.x, ship.y, ship.z)));
    const speed = Math.round(Math.hypot(ship.vx, ship.vy, ship.vz) * 10);
    el('numbers').innerText = `WAVE: ${wave}\nNESTS: ${nests.length}\nALIENS: ${aliens.length}\nHEIGHT: ${height}\nSPEED: ${speed}`;
    drawRadar();
  }

  // Ahead is up. Nests and the base stay on the rim when they are out of range
  function drawRadar() {
    const c = el('radar').getContext('2d'), middle = 170, rim = 150, range = 2600;
    c.clearRect(0, 0, 340, 340);
    c.fillStyle = 'rgba(10, 16, 48, .5)';
    c.strokeStyle = 'rgba(127, 230, 255, .5)';
    c.lineWidth = 3;
    c.beginPath(); c.arc(middle, middle, rim + 14, 0, 7); c.fill(); c.stroke();
    const way = forward(ship.yaw);
    const dot = (item, color, size, keep) => {
      const dx = item.x - ship.x, dz = item.z - ship.z;
      let up = (dx * way.x + dz * way.z) / range * rim, right = (-dx * way.z + dz * way.x) / range * rim;
      const far = Math.hypot(up, right);
      if (far > rim) {
        if (!keep) return;
        up *= rim / far; right *= rim / far;
      }
      c.fillStyle = color;
      c.beginPath(); c.arc(middle + right, middle - up, size, 0, 7); c.fill();
    };
    dot(base, '#ffffff', 9, true);
    for (const nest of nests) dot(nest, '#ff5ad0', 9, true);
    for (const alien of aliens) dot(alien, '#3dff5a', 5, false);
    c.fillStyle = '#ffe35a';
    c.beginPath(); c.moveTo(middle, middle - 13); c.lineTo(middle + 9, middle + 10); c.lineTo(middle - 9, middle + 10); c.fill();
  }

  // --- Running ---
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }

  let last = 0, owed = 0, running = true;
  function loop(now) {
    if (running) {
      owed = Math.min(owed + now - last, STEP * 5);
      while (owed >= STEP) { owed -= STEP; step(); }
      render(owed / STEP);
    }
    last = now;
    requestAnimationFrame(loop);
  }

  try {
    buildScene();
  } catch (error) {
    console.error(error);
    el('title').textContent = 'THIS PROTOTYPE NEEDS 3D GRAPHICS (WEBGL), WHICH IS NOT AVAILABLE HERE';
    return;
  }
  ship = newShip();
  remember(everything());
  moveEye();
  resize();
  addEventListener('resize', resize);
  requestAnimationFrame(now => { last = now; loop(now); });

  // For trying things out from the browser's console
  window.FreeFlight = {
    FLIGHT, AIM, CAMERA, keys, step, render, start, hurt, renderer,
    pause(on) { running = !on; },
    get ship() { return ship; }, get base() { return base; }, get nests() { return nests; }, get aliens() { return aliens; },
    get shots() { return shots; }, get bombs() { return bombs; }, get eye() { return eye; }, get state() { return state; }, get target() { return target; }, get wave() { return wave; }
  };
})();
