// Weather, disasters and mission items in 3D.
//
//   Weather3D.types    what to draw, in the same form as the table in objects3d.js
//   Weather3D.sky()    recolours the sky. The hills, fog and lights all take their colour from it
//   Weather3D.light()  how much sunlight is left, and how bright any lightning flash is
//
// The original look laid a flat tint over the whole screen. Here each weather changes the light
// instead, so things that glow stay visible.
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Weather3D = (() => {
  const { clamp, mixColor, hash, dull } = Maths3D;
  const { seedOf } = Objects3D;
  const wrap = (v, span) => ((v % span) + span) % span;
  const groundAt = x => topAt(x);

  // Hue in degrees, the others 0 to 1. Returns [r, g, b] from 0 to 255
  function hsl(hue, saturation, lightness) {
    const reach = saturation * Math.min(lightness, 1 - lightness);
    return [0, 8, 4].map(n => {
      const k = (n + wrap(hue, 360) / 30) % 12;
      return 255 * (lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    });
  }

  // --- Light and colour ---
  // Strength of each weather from 0 to 1, following its own fade in and out
  const strength = {
    storm: () => (storm.isActive ? storm.alpha / 255 : 0),
    methane: () => (methaneBlizzard.isActive ? methaneBlizzard.alpha / 255 : 0),
    helium: () => (heliumBlizzard.isActive ? heliumBlizzard.alpha / 200 : 0),
    rainbow: () => (rainbowrain.isActive ? rainbowrain.alpha / 255 : 0),
    quantum: () => (quantumStorm.isActive ? quantumStorm.alpha / 255 : 0),
    magnetic: () => (magneticStorm.isActive ? magneticStorm.alpha / 255 : 0),
    lightning: () => (lightningStorm.isActive ? lightningStorm.alpha / 150 : 0),
    eclipse: () => (eclipse.isActive ? clamp(eclipse.alpha / 255, 0, 1) : 0)
  };

  // Colours from top to horizon, and how far to move towards them
  const tints = [
    { of: 'storm', colors: () => [[58, 34, 38], [122, 66, 50], [196, 128, 84]], amount: 0.75 },
    { of: 'methane', colors: () => [[34, 70, 150], [84, 136, 214], [170, 206, 246]], amount: 0.65 },
    { of: 'helium', colors: () => [[196, 160, 92], [240, 214, 140], [255, 246, 204]], amount: 0.6 },
    { of: 'quantum', colors: () => [[34, 16, 78], [84, 46, 140], [120, 170, 200]], amount: 0.5 },
    { of: 'magnetic', colors: () => [[14, 20, 60], [30, 70, 110], [80, 150, 150]], amount: 0.35 },
    { of: 'lightning', colors: () => [[20, 22, 50], [46, 52, 92], [104, 114, 156]], amount: 0.8 },
    { of: 'rainbow', colors: () => [0, 70, 140].map((turn, i) => hsl(gameFrame * 0.5 + turn, 0.6, 0.4 + i * 0.13)), amount: 0.65 }
  ];

  const flash = () => (lightningStorm.isActive ? clamp(lightningStorm.flashAlpha / 100, 0, 1) : 0);

  function sky(colors) {
    let result = colors;
    for (const tint of tints) {
      const power = strength[tint.of]();
      if (power > 0) {
        const towards = tint.colors().map(c => dull(c, 0.75, 0.8));
        result = result.map((c, i) => mixColor(c, towards[i], power * tint.amount));
      }
    }
    const lit = flash() * 0.35, dark = strength.eclipse();
    if (lit > 0) result = result.map(c => mixColor(c, [214, 224, 255], lit));
    if (dark > 0) result = result.map((c, i) => mixColor(c, [2 + i * 2, 3 + i * 2, 9 + i * 4], dark));
    return result;
  }

  function light() {
    return {
      sun: (1 - 0.45 * strength.storm()) * (1 - 0.6 * strength.lightning()) * (1 - 0.25 * strength.methane()),
      flash: flash(),
      eclipse: strength.eclipse()
    };
  }

  // --- Helpers for lists ---
  // Tiny things are only listed when they are on screen, which keeps the big blizzards cheap
  const onScreen = (x, margin = 60) => x > cameraOffset - margin && x < cameraOffset + width + margin;

  // A thin bar from one point to another
  const bar = (a, b, thick, rgb, z = 0) => ({ pos: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, a, b, thick, rgb, z, seed: 1 });

  function placeBar(object, { a, b, thick, z }) {
    object.position.z = z;
    object.rotation.z = -Math.atan2(b.y - a.y, b.x - a.x);
    object.scale.set(Math.hypot(b.x - a.x, b.y - a.y), thick, thick);
  }

  const rgbOf = item => item.rgb;
  const tumble = (object, seed, time, speed = 1) => object.rotation.set(seed + time * speed, seed * 2.3 + time * speed * 0.7, 0);

  // --- Blizzards ---
  const flakes = (blizzard, every) => () => {
    if (!blizzard().isActive) return [];
    return blizzard().particles.filter((flake, i) => i % every === 0 && onScreen(flake.pos.x));
  };

  const placeFlake = (kind, size, speed) => (object, flake, time) => {
    const seed = seedOf(flake), depth = hash(seed);
    object.position.z = depth * 260 - 130;
    object.scale.setScalar((size + flake.size * size * 0.5) * strength[kind]() + 0.01);
    tumble(object, seed, time, speed);
  };

  // --- Wind storm: dust and grit. The game has no particles for this, so these are for looks only ---
  const dustDrift = { x: 0, y: 0, frame: 0 };
  function dust() {
    const power = strength.storm();
    const steps = clamp(gameFrame - dustDrift.frame, 0, 10);
    dustDrift.frame = gameFrame;
    if (!power) return [];
    const length = Math.hypot(wind.x, wind.y) || 1, dx = wind.x / length, dy = wind.y / length;
    dustDrift.x += dx * steps * 17;
    dustDrift.y += dy * steps * 17;
    const span = width + 300, list = [];
    for (let i = 0; i < 230; i++) {
      const pace = 0.6 + hash(i) * 0.8;
      const x = cameraOffset - 150 + wrap(hash(i + 900) * span * 7 + dustDrift.x * pace - cameraOffset, span);
      const y = wrap(hash(i + 400) * VIEW_HEIGHT * 5 + dustDrift.y * pace + Math.sin(gameFrame * 0.05 + i) * 12, VIEW_HEIGHT);
      const long = (18 + hash(i + 50) * 46) * power, thick = 1.2 + hash(i + 70) * 2;
      const tail = { x: x - dx * long, y: y - dy * long };
      list.push(bar(tail, { x, y }, thick, i % 3 ? [140, 110, 82] : [74, 52, 44], hash(i + 30) * 300 - 130));
    }
    return list;
  }

  // --- Magnetic storm: streaks following the field, coloured by where they are ---
  function fieldLines() {
    const power = strength.magnetic();
    if (!power) return [];
    const list = [];
    for (const particle of magneticStorm.particles) {
      const { pos, vel } = particle;
      if (!onScreen(pos.x)) continue;
      const hue = 180 + 180 * Math.sin(pos.x * 0.006 + gameFrame * 0.02) * Math.cos(pos.y * 0.007 - gameFrame * 0.013) + gameFrame * 0.5;
      const long = 7 * power;
      list.push(bar({ x: pos.x - vel.x * long, y: pos.y - vel.y * long }, pos, 2.4 * power, hsl(hue, 0.35, 0.55), hash(seedOf(particle)) * 90 - 110));
    }
    return list;
  }

  // --- Quantum rift ---
  const RIFT_REACH = 50;  // Anything this close to a shard is teleported
  const rifts = () => (quantumStorm.isActive ? quantumStorm.quantumParticles : []);
  const vortices = () => (quantumStorm.isActive ? quantumStorm.vortexPoints.map((v, i) => ({ pos: v, seed: 500 + i })) : []);

  function riftLinks() {
    const list = [];
    for (const shard of rifts()) {
      if (!onScreen(shard.pos.x, 150)) continue;
      for (const vortex of quantumStorm.vortexPoints) {
        const near = 1 - Math.hypot(vortex.x - shard.pos.x, vortex.y - shard.pos.y) / 150;
        if (near > 0) list.push(bar(shard.pos, vortex, (0.6 + near * 1.6) * strength.quantum(), [124, 92, 158], -8));
      }
    }
    return list;
  }

  // --- Rainbow rain: falling ribbons, twisted into spirals ---
  const CHIP = 13;
  function ribbons() {
    const power = strength.rainbow();
    if (!power) return [];
    const list = [];
    rainbowrain.threads.forEach((thread, n) => {
      if (!onScreen(thread.pos.x, 120)) return;
      const radius = 8 + thread.thickness * 0.22;
      for (let j = 0; j < thread.length; j += CHIP) {
        const y = thread.pos.y + j;
        if (y < -20 || y > VIEW_HEIGHT) continue;
        const turn = j * 0.045 + gameFrame * 0.05 + n;
        list.push({
          pos: { x: thread.pos.x + Math.sin(turn) * radius, y }, z: Math.cos(turn) * radius, turn, seed: n,
          size: power, rgb: hsl(thread.hue + gameFrame * 0.17 + j * 0.5, 0.2 + thread.saturation / 600, 0.46)
        });
      }
    });
    return list;
  }

  // --- Lightning ---
  function bolts() {
    const list = [];
    if (!lightningStorm.isActive) return list;
    const trace = (points, thick, power) => {
      const joints = points.filter((p, i) => i % 3 === 0 || i === points.length - 1); // Fewer, longer pieces look more solid
      for (let i = 1; i < joints.length; i++) {
        const a = joints[i - 1], b = joints[i], taper = power * (1 - 0.45 * i / joints.length);
        list.push(bar(a, b, thick * taper * 3, [104, 140, 255], -8), bar(a, b, thick * taper * 1.2, [244, 248, 255], 2));
      }
    };
    for (const bolt of lightningStorm.lightningBolts) {
      if (!onScreen(bolt.points[0].x, 300)) continue;
      const beat = 0.8 + 0.2 * Math.sin(gameFrame * 0.5 + bolt.pulsePhase);
      trace(bolt.points, bolt.thickness * beat, bolt.life / bolt.maxLife);
      for (const branch of bolt.branches) trace(branch.points, bolt.thickness * 0.55, branch.life / branch.maxLife);
    }
    return list;
  }

  const sparks = () => (lightningStorm.isActive ? lightningStorm.sparks : []);
  const scorches = () => (lightningStorm.isActive
    ? lightningStorm.scorchMarks.map(mark => ({ pos: { x: mark.x, y: mark.y + 2 }, size: mark.size, fade: clamp(mark.alpha / 180, 0, 1), seed: 3 }))
    : []);

  // The strike nearest the middle of the screen, for its light
  function strike() {
    if (!lightningStorm.isActive) return null;
    const middle = cameraOffset + width / 2;
    let best = null;
    for (const bolt of lightningStorm.lightningBolts) {
      const end = bolt.points[bolt.points.length - 1], far = Math.abs(end.x - middle);
      if (far < width && (!best || far < best.far)) best = { x: end.x, y: end.y, far, power: bolt.life / bolt.maxLife };
    }
    return best;
  }

  // --- Falling things ---
  function embers() {
    const list = [];
    for (const meteor of Meteor.meteors) {
      const seed = seedOf(meteor);
      for (let i = 1; i <= 10; i++) {
        const back = i * 1.9, jitter = i * 0.8;
        list.push({
          pos: {
            x: meteor.pos.x - meteor.vel.x * back + (hash(seed + i + gameFrame) - 0.5) * jitter * 2,
            y: meteor.pos.y - meteor.vel.y * back + (hash(seed * 2 + i + gameFrame) - 0.5) * jitter
          },
          size: meteor.size * (1.35 - i * 0.115), seed: seed + i,
          rgb: mixColor([255, 226, 120], [214, 52, 24], (i - 1) / 9), z: -i * 3
        });
      }
    }
    return list;
  }

  // Dust and stones thrown up while the ground shakes, for looks only
  function rubble() {
    const shaking = earthquakeManager.isShaking || tectonicShiftManager.isShaking;
    if (!shaking) return [];
    const list = [], start = Math.floor(cameraOffset / 34), end = Math.ceil((cameraOffset + width) / 34);
    for (let slot = start; slot <= end; slot++) {
      const clock = gameFrame / 46 + hash(slot), round = Math.floor(clock), age = clock - round;
      const seed = slot * 31 + round * 7, x = (slot + hash(seed)) * 34;
      const jump = 30 + hash(seed + 1) * 80, stone = slot % 2 === 0;
      list.push({
        pos: { x: x + (hash(seed + 2) - 0.5) * 70 * age, y: groundAt(x) - (stone ? jump * 4 * age * (1 - age) : jump * 0.6 * age) },
        z: hash(seed + 3) * 90 - 20, seed, size: stone ? 5 + hash(seed + 4) * 9 : (10 + hash(seed + 4) * 26) * Math.sin(Math.PI * age) + 0.5,
        rgb: stone ? [74, 86, 112] : [122, 124, 120]
      });
    }
    return list;
  }

  // --- Smoke and steam ---
  // Where the vents of a kind of landmark are, on the lap nearest the camera
  const vents = (kind, spots) => landmarks.filter(landmark => landmark.kind === kind)
    .flatMap(({ x, reach }) => spots.map(spot => wrapX(x + spot * reach)));

  // Puffs rising from x, spreading as they go. strong is from 0 to 1
  function plume(list, x, { count, high, size, pace, lean, strong = () => 1, colors, seed }) {
    for (let i = 0; i < count; i++) {
      const clock = gameFrame * pace + i / count, age = clock - Math.floor(clock), n = seed + i * 7 + Math.floor(clock) * 3;
      const power = strong(age);
      if (power <= 0.02) continue;
      const wide = size * (0.25 + age) * Math.min(1, (1 - age) * 3, age * 12) * power;
      list.push({
        pos: { x: x + (hash(n) - 0.5) * size * (0.4 + age) + age * age * lean, y: groundAt(x) + 8 - age * high * (0.85 + hash(n + 1) * 0.3) },
        z: -30 - hash(n + 2) * 30, seed: n, size: wide + 0.01, rgb: mixColor(colors[0], colors[1], clamp(age * 1.6, 0, 1))
      });
    }
  }

  function fumes() {
    const list = [], lean = clamp(wind.x * 700, -260, 260);
    for (const x of vents('volcano', [0])) {
      plume(list, x, { count: 60, high: 430, size: 105, pace: 0.0014, lean, colors: [[88, 58, 46], [62, 62, 66]], seed: 5 });
    }
    vents('geysers', GEYSER_VENTS).forEach((x, i) => {
      const turn = wrap(gameFrame / 420 + i * 0.37, 1); // Each blows in turn, and steams a little in between
      const blow = clamp(Math.min(turn * 12, (0.4 - turn) * 6), 0, 1);
      plume(list, x, { count: 26, high: 60 + 210 * blow, size: 22 + 26 * blow, pace: 0.006, lean: lean * 0.4, colors: [[214, 222, 220], [150, 164, 166]], seed: 300 + i * 50 });
    });
    return list;
  }

  // Sparks thrown out of the volcano
  function cinders() {
    return vents('volcano', [0]).flatMap(x => Array.from({ length: 12 }, (_, i) => {
      const clock = gameFrame / 110 + i / 12, age = clock - Math.floor(clock), n = i * 13 + Math.floor(clock) * 5;
      return {
        pos: { x: x + (hash(n) - 0.5) * 170 * age, y: groundAt(x) - (60 + hash(n + 1) * 90) * 4 * age * (1 - age) },
        z: -10, seed: n, size: 3.4 * (1 - age) + 0.01, rgb: mixColor([255, 190, 90], [190, 50, 20], age)
      };
    }));
  }

  // --- Missions ---
  const relics = sides => () => (ArtifactRecoveryMission.isActive
    ? ArtifactRecoveryMission.artifacts.filter(relic => relic.shape === sides) : []);

  const relicTypes = [3, 4, 5, 6].map(sides => ({
    model: 'relic', option: sides, list: relics(sides), scale: 1.6, tint: relic => relic.baseColor.levels, front: true,
    place: (o, relic) => {
      o.rotation.set(0.3, relic.rotation * 2, 0.2);
      o.scale.multiplyScalar(1 + Math.sin(relic.time) * relic.pulseAmount * 0.5);
    }
  }));

  // Arrows dropping towards each spot where a base is wanted, and a ring on the ground
  const baseSpots = () => (BuildBaseMission.isActive
    ? BuildBaseMission.spots().map(wrapX) : []);
  const arrows = () => baseSpots().flatMap(x => {
    const ground = groundAt(x), count = 9;
    return Array.from({ length: count }, (_, i) => {
      const fall = wrap(i / count + gameFrame * 0.0016, 1);
      return { pos: { x, y: fall * (ground - 40) }, size: 22 * Math.min(1, (1 - fall) * 8, fall * 8) + 0.01, seed: i };
    });
  });

  const items = (mission, list) => () => (mission().isActive ? list() : []);

  const types = [
    { model: 'flake', list: flakes(() => methaneBlizzard, 1), place: placeFlake('methane', 2.6, 0.6), tint: flake => (seedOf(flake) % 3 ? [168, 184, 190] : [98, 128, 152]), front: true, shadow: false },
    { model: 'sliver', list: flakes(() => heliumBlizzard, 2), place: placeFlake('helium', 2.3, 2), tint: flake => (seedOf(flake) % 3 ? [172, 142, 78] : [188, 180, 152]), front: true, shadow: false },
    { model: 'bar', list: dust, place: placeBar, tint: rgbOf, front: true, shadow: false },
    { model: 'bar', list: fieldLines, place: placeBar, tint: rgbOf, shadow: false },
    { model: 'bar', list: riftLinks, place: placeBar, tint: rgbOf, front: true, shadow: false },
    { model: 'bar', list: bolts, place: placeBar, tint: rgbOf, front: true, shadow: false },
    {
      model: 'chip', list: ribbons, tint: rgbOf, front: true, shadow: false,
      place: (o, chip) => { o.position.z = chip.z; o.rotation.set(0.35, chip.turn, 0); o.scale.setScalar(chip.size + 0.01); }
    },
    {
      model: 'rift', list: rifts, front: true, shadow: false,
      place: o => o.scale.setScalar(RIFT_REACH * Math.max(0.01, strength.quantum()))
    },
    { model: 'vortex', list: vortices, front: true, shadow: false, place: o => o.scale.setScalar(26 * Math.max(0.01, strength.quantum())) },
    {
      model: 'shard', list: sparks, front: true, shadow: false, tint: spark => hsl(spark.hue, 1, 0.78),
      place: (o, spark) => { o.scale.setScalar(1.5 + 4 * spark.life / spark.maxLife); tumble(o, seedOf(spark), gameFrame * 0.2); }
    },
    {
      model: 'puff', list: scorches, tint: () => [44, 42, 58], shadow: false,
      place: (o, mark) => { o.scale.set(mark.size * 0.55, 5 * mark.fade + 0.01, mark.size * 0.55); }
    },

    { model: 'smoke', list: fumes, tint: rgbOf, shadow: false, place: (o, puff) => { o.position.z = puff.z; tumble(o, puff.seed, gameFrame * 0.006); } },
    { model: 'shard', list: cinders, tint: rgbOf, shadow: false, place: (o, spark) => { o.position.z = spark.z; tumble(o, spark.seed, gameFrame * 0.2); } },
    { model: 'meteor', list: () => Meteor.meteors, scale: 1.1, place: (o, meteor, time) => tumble(o, seedOf(meteor), time, 4), front: true },
    { model: 'shard', list: embers, tint: rgbOf, front: true, shadow: false, place: (o, ember) => { o.position.z = ember.z; tumble(o, ember.seed, gameFrame * 0.2); } },
    { model: 'diamond', list: () => DiamondRain.diamonds, scale: 1.25, place: (o, d, time) => { o.rotation.set(0.25, time * 3, 0.2); }, front: true },
    { model: 'puff', list: rubble, tint: rgbOf, front: true, shadow: false, place: (o, rock) => { o.position.z = rock.z; tumble(o, rock.seed, gameFrame * 0.05); } },

    {
      model: 'shield', list: () => Shield.shields, front: true, shadow: false,
      place: (o, shield, time) => { o.scale.setScalar(shield.radius); o.rotation.y = time * 0.15; },
      tint: shield => mixColor([206, 84, 44], [104, 142, 168], clamp(shield.health / 100, 0, 1))
    },
    {
      model: 'idol', scale: 2.4, front: true,
      list: items(() => AlienArtifactMission, () => [AlienArtifactMission.artifact].filter(idol => idol && !idol.isDestroyed)),
      place: (o, idol) => { o.rotation.set(0.15, idol.rotation * 2, 0); }
    },
    {
      model: 'crate', scale: 1.05, front: true,
      list: items(() => SupplyRunMission, () => SupplyRunMission.supplies.filter(supply => !supply.isCollected)),
      place: (o, crate, time) => { o.rotation.set(0.35, 0.5 + 0.35 * Math.sin(time * 0.8), 0); }
    },
    ...relicTypes,
    { model: 'arrow', list: arrows, front: true, shadow: false, place: o => { o.rotation.y = gameFrame * 0.03; } },
    { model: 'pad', list: () => baseSpots().map((x, i) => ({ pos: { x, y: groundAt(x) - 5 }, seed: i })), shadow: false, place: o => o.scale.setScalar(55 + 5 * Math.sin(gameFrame * 0.08)) }
  ];

  return { types, sky, light, strike, placeBar };
})();
