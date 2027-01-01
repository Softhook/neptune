// The scene behind the title, start and victory screens, and the solid lettering on all of them.
//
// One unit is one pixel at z = 0, with (0, 0) in the middle of the screen and y pointing up.
// Scene3D owns the renderer; this file only builds the scene and poses it each frame.
const Stage3D = (() => {
  const { hash } = Maths3D;
  const TAU = Math.PI * 2;
  const LENS = 1570;
  const LETTER_SIZE = 180;

  let scene, camera, makeMaterial, flyers;
  const planets = {}; // Built when first shown
  const words = new Map(); // Lettering is kept once built, by its text

  const mesh = (geometry, material) => {
    const object = new THREE.Mesh(geometry, material);
    object.frustumCulled = false;
    return object;
  };

  // --- Planets ---
  // The photographs show one whole side of each planet, so they are wrapped over the near half of a
  // globe. The far side mirrors it, which allows the globe to swing a little without showing an edge.
  // x, y, radius: where the planet sits on screen. middle, reach: where it sits in its photograph.
  const PLANETS = {
    neptune: {
      photo: () => neptuneImage, middle: [0.504, 0.498], reach: 0.482,
      x: () => width / 2, y: 470, radius: 940, sun: [-0.88, 0.02, 0.36], air: '#4a6a8c'
    },
    earth: {
      photo: () => earthImage, middle: [0.498, 0.501], reach: 0.482,
      x: () => 0, y: -20, radius: 455, sun: [-0.74, 0.5, 0.34], air: '#7d98b0'
    }
  };
  const PLANET_Z = -900, AWAY = (LENS - PLANET_Z) / LENS; // Drawn this much bigger to make up for the distance

  function buildPlanet({ photo, middle, reach, sun, air }) {
    const texture = new THREE.CanvasTexture(photo().canvas);
    texture.anisotropy = 4;
    return mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({
      uniforms: {
        photo: { value: texture },
        middle: { value: new THREE.Vector2(...middle) },
        reach: { value: reach },
        turn: { value: new THREE.Matrix3() },
        sun: { value: new THREE.Vector3(...sun).normalize() },
        air: { value: new THREE.Color(air) }
      },
      vertexShader: `
        varying vec3 spot;
        void main() {
          spot = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D photo;
        uniform vec2 middle;
        uniform float reach;
        uniform mat3 turn;
        uniform vec3 sun, air;
        varying vec3 spot;
        void main() {
          vec3 n = normalize(spot);
          vec3 color = texture2D(photo, middle + (turn * n).xy * reach).rgb;
          color = mix(vec3(dot(color, vec3(0.3, 0.59, 0.11))), color, 0.72) * vec3(0.9, 0.92, 0.9); // Drained, like the game
          float day = smoothstep(-0.05, 1.05, dot(n, sun));
          float edge = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
          gl_FragColor = vec4(color * (0.025 + 1.15 * day) + air * edge * day * 0.55, 1.0);
        }`
    }));
  }

  function posePlanet(name, time) {
    const { x, y, radius } = PLANETS[name];
    if (!planets[name]) scene.add(planets[name] = buildPlanet(PLANETS[name]));
    const planet = planets[name];
    planet.visible = true;
    planet.position.set(x() * AWAY, y * AWAY, PLANET_Z);
    planet.scale.set(radius * AWAY, radius * AWAY, 200); // Flattened, to keep it behind everything else
    // Neptune turns slowly all the way round. Earth only sways, so that it stays the right way up
    const roll = name === 'earth' ? 0.2 * Math.sin(time * 0.06) : time * 0.015;
    const spin = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.08 * Math.sin(time * 0.07), 0.2 * Math.sin(time * 0.05), roll));
    planet.material.uniforms.turn.value.setFromMatrix4(spin);
  }

  // --- The ship and whoever is with it ---
  function buildModel(name, tint) {
    const group = new THREE.Group();
    group.userData.parts = Models3D[name]().map(part => {
      const object = new THREE.InstancedMesh(part.geometry, makeMaterial(part.glow), 1);
      object.setMatrixAt(0, new THREE.Matrix4());
      object.setColorAt(0, new THREE.Color(part.tinted ? tint : part.color ? part.color({ attackMode: true }) : '#ffffff'));
      object.frustumCulled = false;
      group.add(object);
      return object;
    });
    return group;
  }

  const ALIENS = ['#7fe070', '#70cc62', '#62b856'];

  function circle(angle, wide, lift) { // A tilted loop around the lettering, nearer parts higher up
    return new THREE.Vector3(Math.cos(angle) * wide, lift + Math.sin(angle) * 185, Math.sin(angle) * 420);
  }

  function poseFlyers(mode, time, wide) {
    const chase = mode === 'chase';
    const nose = time * 0.45, turn = angle => circle(angle, wide, chase ? 70 : 0);
    flyers.ship.position.copy(turn(nose));
    const ahead = turn(nose + 0.02).sub(flyers.ship.position);
    flyers.ship.rotation.set(0.5, Math.atan2(-ahead.z, ahead.x), Math.atan2(ahead.y, Math.hypot(ahead.x, ahead.z)), 'YZX');
    flyers.ship.userData.flame.visible = true;
    flyers.ship.userData.flame.scale.x = 0.9 + 0.3 * hash(gameFrame);
    flyers.aliens.forEach((alien, i) => {
      alien.visible = chase;
      const spot = turn(nose - 0.42 - i * 0.24);
      alien.position.copy(spot).add(new THREE.Vector3(0, 16 * Math.sin(time * 3 + i * 2), 0));
      alien.rotation.set(0.1, 0.3 * Math.sin(time + i), 0.15 * Math.sin(time * 2 + i));
      alien.scale.setScalar(19 - i * 2);
    });
    flyers.wingmen.forEach((wingman, i) => {
      wingman.visible = !chase;
      wingman.position.copy(turn(nose - 0.3 - i * 0.2));
      const next = turn(nose - 0.28 - i * 0.2).sub(wingman.position);
      wingman.rotation.set(0.5, Math.atan2(-next.z, next.x), Math.atan2(next.y, Math.hypot(next.x, next.z)), 'YZX');
      wingman.scale.setScalar(15);
    });
  }

  // --- Lettering, cut from the outlines of the game's own font ---
  function letterShapes(character) {
    const path = new THREE.ShapePath(), k = LETTER_SIZE;
    for (const c of font.font.getPath(character, 0, 0, k).commands) {
      if (c.type === 'M') path.moveTo(c.x, -c.y);
      else if (c.type === 'L') path.lineTo(c.x, -c.y);
      else if (c.type === 'Q') path.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
      else if (c.type === 'C') path.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
    }
    // Outlines may run either way round in a font file. The largest one is always the outside
    const size = sub => Math.abs(THREE.ShapeUtils.area(sub.getPoints()));
    const outside = path.subPaths.reduce((a, b) => (size(a) >= size(b) ? a : b), path.subPaths[0]);
    return outside ? path.toShapes(!THREE.ShapeUtils.isClockWise(outside.getPoints())) : [];
  }

  function buildWords(text) {
    const group = new THREE.Group(), face = new THREE.MeshStandardMaterial({ color: '#b9b6a8', roughness: 0.7, flatShading: true });
    face.emissive.set('#34342f');
    const edge = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, flatShading: true });
    const accent = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, flatShading: true });
    const advance = part => font.font.getAdvanceWidth(part, LETTER_SIZE);
    const total = advance(text), letters = [];
    [...text].forEach((character, i) => {
      const left = advance(text.slice(0, i)), wide = advance(character);
      const letter = new THREE.Group();
      letter.position.x = left + wide / 2 - total / 2;
      const add = (glyph, depth, z, materials) => {
        const shapes = letterShapes(glyph);
        if (!shapes.length) return;
        const geometry = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 4, bevelSegments: 1, curveSegments: 5 });
        geometry.translate(-font.font.getAdvanceWidth(glyph, LETTER_SIZE) / 2, -LETTER_SIZE * 0.35, z);
        letter.add(mesh(geometry, materials));
      };
      add(character, 34, 0, [face, edge]);
      // The font's small letters are decorated versions of its capitals. They show through from behind.
      // The two share some outlines, so they must not overlap in depth, or those walls flicker.
      // With its bevels the capital starts at z = -4, and this ends just short of that
      if (character.toLowerCase() !== character) add(character.toLowerCase(), 14, -22.5, [accent, accent]);
      group.add(letter);
      letters.push(letter);
    });
    group.userData = { letters, edge, accent, total };
    scene.add(group);
    return group;
  }

  function poseWords(text, { y = 0, size = LETTER_SIZE, color }, time) {
    if (!words.has(text)) words.set(text, buildWords(text));
    const group = words.get(text), { letters, edge, accent, total } = group.userData;
    const scale = Math.min(size / LETTER_SIZE, width * 0.86 / total);
    group.visible = true;
    group.position.set(0, y, 0);
    group.scale.setScalar(scale);
    group.rotation.set(-0.06, 0.16 * Math.sin(time * 0.5), 0);
    letters.forEach((letter, i) => {
      letter.position.y = 5 * Math.sin(time * 1.4 + i * 0.7);
      letter.rotation.y = 0.07 * Math.sin(time * 1.1 + i * 0.5);
    });
    const glow = new THREE.Color(color || `hsl(${Math.round(time * 14 + 190) % 360}, 45%, 52%)`);
    accent.color.copy(glow);
    accent.emissive.copy(glow).multiplyScalar(0.35);
    edge.color.copy(glow).lerp(new THREE.Color('#1c2024'), 0.6);
  }

  // The sky: almost black, with faint stars and a thin glow of air on the sunlit side of the planet
  function drawSky(ctx, name) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
    ctx.fillStyle = '#020308';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 150; i++) {
      const shine = 0.12 + 0.4 * hash(i + 7) ** 2 + 0.07 * Math.sin(gameFrame * 0.02 + i);
      ctx.fillStyle = `rgba(214,226,255,${Math.max(0.04, shine).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(hash(i) * width, hash(i + 500) * height, 0.5 + hash(i + 900) * 0.9, 0, TAU);
      ctx.fill();
    }
    const { x, y, radius, sun, air } = PLANETS[name];
    const cx = width / 2 + x() + sun[0] * radius * 0.1, cy = height / 2 - y - sun[1] * radius * 0.1;
    const glow = ctx.createRadialGradient(cx, cy, radius * 0.9, cx, cy, radius * 1.09), tone = new THREE.Color(air);
    const shade = alpha => `rgba(${[tone.r, tone.g, tone.b].map(v => Math.round(v * 255)).join()},${alpha})`;
    glow.addColorStop(0, shade(0.3));
    glow.addColorStop(0.35, shade(0.09));
    glow.addColorStop(1, shade(0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  return {
    build(material, ship) {
      makeMaterial = material;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(2 * Math.atan(VIEW_HEIGHT / 2 / LENS) * 180 / Math.PI, 1, 100, 6000);
      camera.position.z = LENS;
      const sun = new THREE.DirectionalLight('#fff2dc', 1.1);
      sun.position.set(-900, 600, 700);
      scene.add(sun, new THREE.HemisphereLight('#8a9aa4', '#121214', 0.45));
      flyers = {
        ship,
        aliens: ALIENS.map(color => buildModel('alien', color)),
        wingmen: [0, 1, 2].map(() => buildModel('wingman'))
      };
      scene.add(ship, ...flyers.aliens, ...flyers.wingmen);
    },

    // Poses the scene and returns what to render.
    //   planet   'neptune', 'earth' or nothing. Without one, only the lettering is drawn
    //   flyers   'chase' (aliens after the ship) or 'escort' (wingmen with it)
    //   lettering  list of { text, y, size, color }
    pose({ planet, flyers: mode, lettering = [] }) {
      const time = gameFrame / 60;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      for (const object of Object.values(planets)) object.visible = false;
      if (planet) posePlanet(planet, time);
      for (const flyer of [flyers.ship, ...flyers.aliens, ...flyers.wingmen]) flyer.visible = false;
      if (mode) {
        flyers.ship.visible = true;
        flyers.ship.scale.setScalar(20);
        poseFlyers(mode, time, Math.min(width * 0.42, 720));
      }
      for (const group of words.values()) group.visible = false;
      for (const line of lettering) poseWords(line.text, line, time);
      return { scene, camera };
    },

    drawSky
  };
})();
