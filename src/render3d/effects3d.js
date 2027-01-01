// Cords, forces and things in the sky, in 3D: the parachute, the zapped ship's cage, shock rings, balloon
// tethers, the astronaut's aim and shooting stars.
//
// Effects3D.types has the same form as the table in objects3d.js.
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Effects3D = (() => {
  const { clamp, smooth, hash, dull } = Maths3D;
  const TAU = Math.PI * 2;
  let along; // The x axis. Made on first use, so that this file loads without Three.js

  // A straight piece between two points. x and y are as in the game, and z points towards the player
  const rod = (a, b, thick, rgb) => ({ pos: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, a, b, thick, rgb, seed: 1 });

  function placeRod(object, { a, b, thick }) {
    along = along || new THREE.Vector3(1, 0, 0);
    const reach = new THREE.Vector3(b.x - a.x, a.y - b.y, b.z - a.z), length = reach.length() || 0.01;
    object.position.z = (a.z + b.z) / 2;
    object.quaternion.setFromUnitVectors(along, reach.divideScalar(length));
    object.scale.set(length, thick, thick);
  }

  // --- Parachute ---
  const OPENING = 20; // Steps it takes to fill with air, and to fold up again
  const chute = { open: 0, frame: -10, lean: 0 }; // open goes from 0 to 1, and back the same way

  function chutes() {
    const passed = gameFrame - chute.frame, { parachuteDeployed } = ship;
    if (passed < 0 || passed > 10) Object.assign(chute, { open: parachuteDeployed ? 1 : 0, lean: 0 }); // Not watched until now
    else chute.open = clamp(chute.open + (parachuteDeployed ? passed : -passed) / OPENING, 0, 1);
    if (!chute.open || gameState === 'gameOver') {
      Object.assign(chute, { frame: gameFrame, lean: 0 });
      return [];
    }
    chute.lean += (clamp(ship.vel.x * 0.12, -0.5, 0.5) - chute.lean) * 0.08 * Math.min(gameFrame - chute.frame, 5);
    chute.frame = gameFrame;
    return [ship];
  }

  // --- Shock rings ---
  // One ring in the plane of play, showing exactly how far the force reaches, and one around it for depth
  function ring(list, { x, y }, radius, thick, colors, jag = 0) {
    const count = clamp(Math.round(radius * 0.32), 12, 44), beat = Math.floor(gameFrame / 3);
    const flat = i => {
      const angle = i / count * TAU, r = radius * (1 + jag * (hash(Math.round(i * 2) % (count * 2) + beat * 7) - 0.5));
      return { x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r, z: 4 };
    };
    const around = i => {
      const angle = i / count * TAU;
      return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius * 0.26, z: Math.sin(angle) * radius * 0.9 };
    };
    for (let i = 0; i < count; i++) {
      list.push(rod(flat(i), flat(i + (jag ? 1 : 0.7)), thick, colors[i % colors.length]));
      list.push(rod(around(i), around(i + 0.6), thick * 0.6, colors[0]));
    }
  }

  const FREEZE = [[96, 122, 168], [170, 186, 200]], REPEL = [[184, 66, 46], [206, 142, 104]], ZAP = [[92, 168, 184], [206, 224, 222]];

  function rings() {
    const list = [];
    const burst = (source, colors, thick) => {
      if (!(source.currentBurstFrame > 0)) return;
      const left = source.currentBurstFrame / source.burstDefenseAnimationFrames;
      ring(list, source.pos, source.burstDefenseRadius * (1 - left) + 1, thick * left + 0.5, colors);
    };
    const drones = [activeDrone, ...MoonBase.moonBases.map(base => base.drone)].filter(drone => drone && drone.active);
    for (const source of [...turrets, ...WalkerRobot.walkers, ...drones]) burst(source, FREEZE, 6);
    for (const nest of Nest.nests) burst(nest, REPEL, 6);
    for (const fortress of AlienFortress.fortresses) burst(fortress, REPEL, 9);
    for (const zapper of Zapper.zappers) {
      if (!(zapper.zapExplosionTimer > 0)) continue;
      const left = zapper.zapExplosionTimer / zapper.zapExplosionDuration;
      ring(list, zapper.pos, zapper.zapRadius * (1 - left) + 1, 5 * left + 0.5, ZAP, 0.09);
    }
    for (const explosion of explosions) { // A skirt of hot gas, flying out past the fireball
      const left = clamp(explosion.lifetime / 30, 0, 1), radius = explosion.maxSize * 0.85 * Math.sqrt(1 - left);
      const rgb = dull(explosion.outerColor.levels.slice(0, 3), 0.5, 0.8).map(v => v + (255 - v) * left * 0.35);
      const count = clamp(Math.round(explosion.maxSize * 0.35), 10, 26);
      const spot = i => {
        const angle = i / count * TAU;
        return { x: explosion.pos.x + Math.cos(angle) * radius, y: explosion.pos.y + Math.sin(angle) * radius * 0.3, z: Math.sin(angle) * radius * 0.9 };
      };
      for (let i = 0; i < count; i++) list.push(rod(spot(i), spot(i + 0.65), 4 * left + 0.4, rgb));
    }
    return list;
  }

  // --- Water thrown up by things falling into the sea ---
  const spray = () => Splash.all.flatMap(splash => Splash.drops({ ...splash, x: wrapX(splash.x) })
    .map((drop, i) => ({ pos: drop, size: drop.size, z: (hash(splash.seed + i * 5) - 0.5) * 50, rgb: i % 3 ? [150, 172, 174] : [206, 218, 216], seed: i })));

  // --- Cords and aim ---
  function tethers() {
    const list = [], pieces = 7;
    for (const balloon of MoonBase.moonBases.flatMap(base => base.balloons)) {
      const foot = { x: balloon.anchorX, y: getCachedSurfaceYAtX(balloon.anchorX) }, top = { x: balloon.pos.x, y: balloon.pos.y + balloon.size * 0.6 };
      const sag = 5 + Math.abs(top.x - foot.x) * 0.1;
      const spot = i => {
        const t = i / pieces;
        return { x: foot.x + (top.x - foot.x) * t, y: foot.y + (top.y - foot.y) * t + sag * 4 * t * (1 - t), z: 0 };
      };
      for (let i = 0; i < pieces; i++) list.push(rod(spot(i), spot(i + 1), 1.5, [92, 84, 104]));
    }
    return list;
  }

  const aims = () => (astronaut.isInShip || gameState === 'gameOver' ? [] : [astronaut]);

  function placeAim(object, person) {
    const far = person.targetLineOffset + person.targetLineLength / 2;
    object.position.x += person.facing * far * Math.cos(person.targetAngle);
    object.position.y -= far * Math.sin(person.targetAngle);
    object.position.z = 6;
    object.rotation.set(0, 0, -Math.atan2(Math.sin(person.targetAngle), person.facing * Math.cos(person.targetAngle)));
    object.scale.setScalar(person.targetLineLength / 2);
  }

  // --- In the distance ---
  function shooting() {
    const list = [], pieces = 6;
    for (const star of shootingStars) {
      const back = far => ({ x: star.x - Math.cos(star.angle) * far, y: star.y - Math.sin(star.angle) * far, z: 0 });
      for (let i = 0; i < pieces; i++) {
        list.push(rod(back(star.length * i / pieces), back(star.length * (i + 1) / pieces), 3.4 * (1 - i / pieces), i ? [255, 226, 176] : [255, 255, 255]));
      }
    }
    return list;
  }

  const rgbOf = item => item.rgb;

  const types = [
    {
      model: 'parachute', list: chutes, front: true, withShip: true,
      place: (o, craft, time) => {
        o.scale.setScalar(1);
        o.rotation.set(0.3, 0.25 * Math.sin(time * 0.9), chute.lean + 0.05 * Math.sin(time * 1.7));
      }
    },
    {
      model: 'cage', list: () => (ship.isZapped && gameState !== 'gameOver' ? [ship] : []), front: true, withShip: true, shadow: false,
      place: (o, craft) => o.scale.setScalar(craft.size * (1.75 + 0.18 * hash(Math.floor(gameFrame / 3))))
    },
    { model: 'bar', list: rings, place: placeRod, tint: rgbOf, front: true, shadow: false },
    { model: 'shard', list: spray, tint: rgbOf, front: true, shadow: false, place: (o, drop) => { o.position.z = drop.z; o.scale.setScalar(drop.size + 0.01); } },
    { model: 'smoke', list: () => Bubble.all.map(({ pos, size }, i) => ({ pos: { x: wrapX(pos.x), y: pos.y }, size: size * 2, rgb: [214, 232, 232], seed: i })), tint: rgbOf, front: true, shadow: false },
    { model: 'cord', list: tethers, place: placeRod, tint: rgbOf, front: true },
    { model: 'pointer', list: aims, place: placeAim, front: true, shadow: false },
    {
      model: 'bar', list: shooting, tint: rgbOf, shadow: false, fog: false,
      place: (o, piece) => { placeRod(o, piece); Scene3D.sendBack(o, -2900); }
    }
  ];

  // How full the parachute is, with a little overshoot as it snaps open, and how far it is out of the ship, from 0 to 1
  function parachute() {
    const t = chute.open;
    return { full: 0.15 + 0.85 * t + 0.16 * Math.sin(Math.PI * t) * t, out: 0.05 + 0.95 * smooth(0, 0.35, t) };
  }

  return { types, parachute };
})();
