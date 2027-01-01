// Connects game objects to their 3D models: what to draw, where, and at what size.
//
// Each entry has:
//   model   a name from models3d.js
//   list    () => the items to draw. An item needs pos and size; it is usually the game object itself
//   scale   model size relative to the item's radius (default 1)
//   place   optional (object3D, item, time) => void, to turn, shift or resize the model
//   tint    optional (item) => [r, g, b], for the model's tinted parts
//   paint   optional (item, part) => '#rrggbb', overriding every part's colour
//   front   true to draw in front of the hills and bosses, rather than among them
//   shadow  false for things too small or bright to cast one
//   withShip  true to draw again together with the ship, for things wrapped around it
//   wet     true for a slimy shine
//   fog     false for things in the sky that haze must not hide
// Reads game state only. Nothing here may change it.
const Objects3D = (() => {
  const { clamp, hash, dull, mixColor } = Maths3D;
  const LEAN = 0.5; // Tilts flying things towards the camera so their wings are visible
  const seeds = new WeakMap();
  const leaning = new WeakMap(); // Smoothed tilt of hovering things, for looks only
  let nextSeed = 1;

  // A steady number for each object, so that identical models don't move in step
  function seedOf(item) {
    if (item.seed !== undefined) return item.seed;
    if (!seeds.has(item)) seeds.set(item, nextSeed++);
    return seeds.get(item);
  }

  const colorOf = item => item.color.levels;
  const fleshOf = item => mixColor(item.color.levels.slice(0, 3), [150, 128, 104], 0.28); // Gone off
  const inSight = (x, margin) => x > cameraOffset - margin && x < cameraOffset + width + margin;

  // Rolls with the heading, so the top of a craft always faces up or towards the camera
  const rollFor = angle => LEAN + (Math.PI - 2 * LEAN) * (1 - Math.cos(angle)) / 2;

  function face(object, angle, sway = 0) {
    object.rotation.set(rollFor(angle) + sway, 0, -angle, 'ZYX');
  }

  // Drifts upright, leaning into its movement
  function hover(object, item) {
    const before = leaning.get(item) || 0;
    const lean = before + (clamp(item.vel.x * 0.09, -0.45, 0.45) - before) * 0.1;
    leaning.set(item, lean);
    object.rotation.set(0.12, lean * 1.6, -lean);
  }

  // Points at whatever it is hunting
  function hunt(object, item, time) {
    const target = (item.target || ship).pos;
    face(object, Math.atan2(target.y - item.pos.y, target.x - item.pos.x), 0.18 * Math.sin(time * 1.7));
    object.scale.multiplyScalar(1 + 0.07 * Math.sin(item.pulsePhase));
  }

  // Turned a little towards the player, and leaning with the ground
  const walkerYaw = walker => (walker.direction > 0 ? -0.45 : Math.PI + 0.45);
  const turnWalker = (object, walker) => object.rotation.set(0, walkerYaw(walker), -walker.rotationAngle, 'ZYX');

  const along = item => Math.atan2(item.vel.y, item.vel.x);
  const lowerBy = distance => object => { object.position.y -= distance; };

  // --- Lists that need some assembly ---
  const plantsOfKind = kind => () => AlienPlant.plants.filter(plant => seedOf(plant) % 3 === kind);

  function growPlant(object, plant, time) {
    object.scale.setScalar(Math.max(1, plant.currentSize * 0.72));
    object.rotation.set(0, seedOf(plant) * 2.4, 0.05 * Math.sin(time * 1.3));
  }

  function reedJoints() {
    const joints = [];
    for (const reed of WindReed.reeds) {
      if (!inSight(reed.pos.x, 300)) continue;
      reed.buildGeometry(); // Cached: does nothing if the simulation already built this step
      const points = reed.cached, count = points.length - 1;
      for (let i = 0; i < count; i++) {
        const a = points[i], b = points[i + 1];
        const taper = 1 + (WindReed.TAPER_FACTOR - 1) * (i / count);
        joints.push({
          pos: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, size: 2, seed: i, color: reed.color,
          angle: Math.atan2(b.y - a.y, b.x - a.x), length: Math.hypot(b.x - a.x, b.y - a.y), radius: reed.baseThickness * taper * 0.75
        });
      }
    }
    return joints;
  }

  function placeJoint(object, joint) {
    object.rotation.z = -joint.angle - Math.PI / 2;
    object.scale.set(joint.radius, joint.length, joint.radius);
  }

  const wormParts = wantHead => () => {
    const parts = [];
    for (const worm of AlienWorm.worms) {
      worm.segments.forEach((segment, i) => {
        if ((i === 0) !== wantHead) return;
        parts.push({
          pos: segment.pos, size: segment.size, angle: segment.angle, direction: worm.direction,
          color: worm.color, isFrozen: worm.isFrozen, seed: seedOf(worm) * 7 + i
        });
      });
    }
    return parts;
  };

  // The rescue pod, riding on whoever is carrying it
  function pods() {
    if (!pod) return [];
    let carrier = null;
    if (pod.pickedUpByAlien) carrier = Alien.aliens.find(alien => alien.hasGrabbedPod);
    else if (pod.pickedUpByAstronaut) carrier = astronaut;
    if (!carrier) return pod.pickedUpByAlien || pod.pickedUpByAstronaut ? [] : [pod];
    return [{ pos: { x: carrier.pos.x, y: carrier.pos.y - carrier.size * 0.85 }, size: pod.size * 0.55, seed: 1 }];
  }

  function people() {
    const list = [];
    if (!astronaut.isInShip && gameState !== 'gameOver') list.push(astronaut); // By then they have been blown up
    const stranded = RescueMission.strandedAstronaut;
    if (stranded) list.push(stranded);
    return list;
  }

  const SUIT_COLORS = { 2: [255, 255, 255], 3: [255, 255, 200], 4: [255, 200, 200] }; // By walking speed
  const suitColor = person => (person === astronaut ? SUIT_COLORS[person.walkSpeed] || [150, 255, 150] : [255, 90, 80]);

  const balloons = () => MoonBase.moonBases.flatMap(base => base.balloons);
  const drones = () => [activeDrone, ...MoonBase.moonBases.map(base => base.drone)].filter(drone => drone && drone.active);

  // Chunks thrown out by an explosion
  const SHARDS = 11;
  function shards() {
    const list = [];
    for (const explosion of explosions) {
      const life = clamp(explosion.lifetime / 30, 0, 1), reach = explosion.currentSize / 2, seed = seedOf(explosion);
      const heat = Math.max(0, life * 2 - 1);
      const warm = c => c.map(v => v + (255 - v) * heat * 0.7);
      for (let i = 0; i < SHARDS; i++) {
        const angle = (i + hash(seed + i) * 0.8) / SHARDS * Math.PI * 2, far = reach * (0.45 + hash(seed * 3 + i) * 0.65);
        list.push({
          pos: { x: explosion.pos.x + Math.cos(angle) * far, y: explosion.pos.y + Math.sin(angle) * far },
          size: explosion.maxSize * (0.18 + hash(seed + i * 5) * 0.2) * life + 1, seed: seed + i,
          rgb: warm(dull((i % 2 ? explosion.outerColor : explosion.innerColor).levels.slice(0, 3), 0.55, 0.6))
        });
      }
    }
    return list;
  }

  const fireballs = () => explosions.map(explosion => {
    const life = clamp(explosion.lifetime / 30, 0, 1), heat = Math.max(0, life * 2 - 0.9);
    return {
      pos: explosion.pos, seed: seedOf(explosion),
      size: explosion.maxSize * 1.1 * Math.sin(Math.PI * Math.sqrt(Math.sqrt(1 - life))) + 1,
      rgb: mixColor(dull(explosion.outerColor.levels.slice(0, 3), 0.55, 0.75), [255, 214, 150], heat * 0.8)
    };
  });

  const smoke = () => Particle.activeParticles.filter(particle => particle.active);

  const WRECK = '#4d5068';

  const types = [
    // Scenery, lit and hidden by the hills like the rest of the landscape
    { model: 'base', list: () => MoonBase.moonBases, place: (o, base) => o.scale.set(base.width / 100, 1, 1) },
    {
      model: 'base', list: () => RuinedBase.ruinedBases, paint: (base, part) => (part.glow ? '#23253a' : WRECK),
      place: (o, base) => {
        o.scale.set(base.width / 100, 0.8, 1);
        o.position.y += 6;
        o.rotation.z = (hash(seedOf(base)) - 0.5) * 0.35;
      }
    },
    {
      model: 'wingman', list: () => RuinedShip.ruinedShips, scale: 1.4, paint: (wreck, part) => (part.glow ? '#23253a' : WRECK),
      place: (o, wreck) => face(o, wreck.angle)
    },
    { model: 'turret', list: () => turrets },
    { model: 'nest', list: () => Nest.nests, wet: true, tint: fleshOf, place: lowerBy(6) },
    { model: 'fortress', list: () => AlienFortress.fortresses, wet: true, scale: 0.95, tint: colorOf, place: lowerBy(8) },
    { model: 'bulbPlant', list: plantsOfKind(0), tint: colorOf, place: growPlant },
    { model: 'leafPlant', list: plantsOfKind(1), tint: colorOf, place: growPlant },
    { model: 'capPlant', list: plantsOfKind(2), tint: colorOf, place: growPlant },
    { model: 'reed', list: reedJoints, tint: colorOf, place: placeJoint },
    { model: 'rig', list: () => DrillRig.rigs },

    // Creatures
    { model: 'alien', list: () => Alien.aliens, wet: true, scale: 1.05, place: hover, tint: fleshOf, front: true },
    { model: 'hunter', list: () => Hunter.hunters, wet: true, scale: 0.9, place: hunt, front: true },
    { model: 'zapper', list: () => Zapper.zappers, wet: true, scale: 1.15, place: hover, front: true },
    { model: 'destroyer', list: () => Destroyer.destroyers, scale: 1.05, place: hover, front: true },
    {
      model: 'wormHead', list: wormParts(true), tint: fleshOf, wet: true, front: true,
      place: (o, head, time) => o.rotation.set(0, head.direction > 0 ? -0.35 : Math.PI + 0.35, 0.08 * Math.sin(time * 3))
    },
    {
      model: 'wormBody', list: wormParts(false), scale: 1.08, tint: fleshOf, wet: true, front: true,
      place: (o, segment, time) => {
        o.rotation.z = -segment.angle;
        o.scale.y *= (Math.cos(segment.angle) < 0 ? -1 : 1) * (1 + 0.08 * Math.sin(time * 5));
      }
    },

    // People and machines
    { model: 'pod', list: pods, front: true },
    {
      model: 'astronaut', list: people, tint: suitColor, front: true,
      place: (o, person) => {
        if (person.ridingWalker) turnWalker(o, person.ridingWalker);
        else o.rotation.y = (person.facing || 1) > 0 ? -0.5 : Math.PI + 0.5;
      }
    },
    { model: 'walker', list: () => WalkerRobot.walkers, front: true, place: turnWalker },
    { model: 'wingman', list: () => Wingman.wingmen.filter(w => w.isActive), scale: 1.4, place: (o, w) => face(o, w.angle), front: true },
    { model: 'missile', list: () => (activeMissile && activeMissile.active ? [activeMissile] : []), scale: 1.9, place: (o, m) => face(o, along(m)), front: true },
    { model: 'drone', list: drones, scale: 2.2, place: hover, tint: d => (d === activeDrone ? [255, 255, 255] : [140, 170, 255]), front: true },
    { model: 'balloon', list: balloons, front: true },

    // Shots and effects
    { model: 'bomb', list: () => bombs, scale: 1.2, place: (o, b) => { o.rotation.z = -along(b); }, tint: () => Bomb.bombColour, front: true },
    {
      model: 'bullet', list: () => Bullet.activeObjects, front: true, shadow: false,
      tint: b => (b.isPlayerBullet ? Bullet.playerBulletColour : [176, 214, 92]),
      place: (o, b) => {
        o.rotation.z = -along(b);
        o.scale.set(b.size * 1.5, b.size * 0.6, b.size * 0.6);
      }
    },
    {
      model: 'puff', list: smoke, front: true, shadow: false, tint: p => p.color.levels.map(v => v * 0.8),
      place: (o, p) => {
        o.scale.setScalar(Math.max(0.01, p.size * 0.6 * Math.sqrt(clamp(p.lifetime / p.maxLifetime, 0, 1))));
        o.rotation.set(p.lifetime * 0.1, p.lifetime * 0.07, 0);
        o.position.z = -10;
      }
    },
    {
      model: 'fireball', list: fireballs, front: true, shadow: false, tint: ball => ball.rgb,
      place: (o, ball) => { o.rotation.set(ball.seed, ball.seed * 2 + gameFrame * 0.05, 0); }
    },
    {
      model: 'shard', list: shards, front: true, shadow: false, tint: chunk => chunk.rgb,
      place: (o, chunk) => { o.rotation.set(chunk.seed + gameFrame * 0.15, chunk.seed * 2 + gameFrame * 0.11, 0); }
    }
  ];

  return { types, seedOf, rollFor, walkerYaw, turnWalker };
})();
