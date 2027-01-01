// Explosions, smoke and exhaust in 3D: soft balls of fire and smoke that you can see through.
//
// Every ball is the same round shape, drawn in one call. Its shader makes it ragged and thin at the edge, and colours it
// by how hot it is: from yellow through red to soot. An explosion in the game lasts half a second. Its smoke hangs in the
// air here for longer, which is for looks only.
//
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Blasts3D = (() => {
  const { clamp, mix, smooth, hash, dull } = Maths3D;
  const TAU = Math.PI * 2;
  const MOST = 2400;      // Balls in one picture
  const LASTS = 84;       // Steps until the last smoke has gone
  const FIRE = 0, SHOCK = 1; // Kinds of ball. A shock is a clear bubble that shows only at its edge

  let mesh = null, seen = [], run = -1;
  const known = new WeakSet();
  const uniforms = { noiseMap: null, air: { value: null }, light: { value: 1 } };

  const VERTEX = `
    attribute vec4 look;  // Heat, how solid it is, its kind, and a number to tell it from the others
    attribute vec3 tone;  // The colour of its smoke
    varying vec3 ball, facing; varying vec4 state; varying vec3 smoke;
    void main() {
      state = look; smoke = tone; ball = position;
      facing = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
    }`;
  const FRAGMENT = `
    precision highp float; precision mediump sampler3D;
    uniform sampler3D noiseMap; uniform vec3 air; uniform float light;
    varying vec3 ball, facing; varying vec4 state; varying vec3 smoke;
    float lump(vec3 p) { return texture(noiseMap, p / 32.0).r; }
    void main() {
      float heat = state.x, solid = state.y, front = clamp(normalize(facing).z, 0.0, 1.0);
      if (state.z > 0.5) {
        float rim = pow(1.0 - front, 3.0) * solid;
        gl_FragColor = vec4(smoke * rim, rim * 0.55);
        return;
      }
      vec3 at = ball * 1.7 + state.w * 7.0;
      float billow = lump(at + heat * 0.8) * 0.62 + lump(at * 2.3 + 11.0) * 0.38;
      float body = smoothstep(0.12, 0.8, front * 0.95 + (billow - 0.5) * 1.1 - 0.12); // Thin and ragged towards its edge
      float burning = clamp(heat * 1.5 - 0.45 + (billow - 0.5) * 1.3 * (1.0 - heat * 0.5), 0.0, 1.0) * step(0.001, heat);
      vec3 fire = mix(vec3(0.42, 0.07, 0.03), vec3(0.95, 0.36, 0.09), smoothstep(0.1, 0.55, burning));
      fire = mix(fire, vec3(1.0, 0.84, 0.52), smoothstep(0.55, 1.0, burning));
      float lit = (0.5 + 0.5 * dot(normalize(facing), normalize(vec3(-0.5, 0.75, 0.45)))) * (0.6 + 0.8 * billow);
      vec3 soot = smoke * mix(vec3(0.5), air, 0.6) * (0.5 + 1.1 * lit) * light;
      float glow = smoothstep(0.02, 0.3, burning);
      float alpha = body * solid;
      gl_FragColor = vec4(mix(soot, fire, glow) * alpha, alpha * (1.0 - 0.45 * glow * heat)); // Fire adds some of its light to what is behind
    }`;

  function build(scene, noiseMap, layer) {
    uniforms.noiseMap = noiseMap;
    uniforms.air.value = new THREE.Color();
    const geometry = new THREE.IcosahedronGeometry(1, 3);
    for (const [name, size] of [['look', 4], ['tone', 3]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size));
    mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
      uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor // The colours are multiplied already
    }), MOST);
    mesh.frustumCulled = false;
    mesh.layers.set(layer); // In that layer only. Drawn twice, it would be twice as solid
    scene.add(mesh);
  }

  // Remembers each explosion for as long as its smoke lasts
  function watch() {
    if (run !== gameRun) seen = [];
    run = gameRun;
    for (const explosion of explosions) {
      if (known.has(explosion)) continue;
      known.add(explosion);
      const { pos, maxSize, outerColor, innerColor } = explosion, tone = color => color.levels.slice(0, 3);
      seen.push({ x: pos.x, y: pos.y, size: maxSize, outer: tone(outerColor), inner: tone(innerColor), born: gameFrame - (30 - explosion.lifetime), seed: Objects3D.seedOf(explosion) });
    }
    seen = seen.filter(({ born }) => gameFrame - born < LASTS && gameFrame >= born);
    return seen;
  }

  // Smoke first, then fire, then the flash, since what comes later covers what came before
  function explosionBalls({ x, y, size, outer, inner, born, seed }, smoke, fire) {
    const age = gameFrame - born, reach = size / 2, random = n => hash(seed * 13.7 + n);
    x = wrapX(x);
    const burst = 1 - (1 - clamp(age / 26, 0, 1)) ** 3; // Fast at first
    const count = clamp(Math.round(6 + size / 11), 7, 22);
    const warm = outer[0] > outer[2] && outer[0] > 120; // Alien blood and water burn in their own colour
    const drained = dull(outer.map((v, i) => mix(v, inner[i], 0.5)), 0.5, 0.8);
    const sooty = drained.map(v => (warm ? mix(v * 0.5, 74, 0.7) : mix(v, 70, 0.3)));
    for (let i = 0; i < count; i++) {
      const angle = (i + random(i) * 0.9) / count * TAU, far = reach * (0.2 + 0.62 * random(i + 30)) * burst;
      const late = clamp((age - random(i + 60) * 10) / (LASTS - 12), 0, 1);
      const rise = reach * 0.5 * late * late + age * 0.1;
      const ball = {
        x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far * 0.85 - rise, z: (random(i + 90) - 0.5) * reach * 0.9,
        size: reach * (0.28 + 0.3 * random(i + 120)) * (0.35 + 0.65 * burst) * (1 + late * 0.7), seed: seed + i * 0.37, turn: age * 0.012 * (random(i + 7) - 0.5), tone: sooty,
        heat: warm ? clamp(1.05 - age / (16 + 18 * random(i + 150)), 0, 1) : 0,
        solid: (0.34 + 0.44 * clamp(1 - age / 24, 0, 1)) * (1 - smooth(0.1, 1, late)) * smooth(-1, 3, age)
      };
      if (!warm) ball.tone = outer.map((_, k) => mix(sooty[k], Math.min(255, dull(outer, 0.6, 1)[k] + 50), clamp(1 - age / 18, 0, 1)));
      (ball.heat > 0.3 ? fire : smoke).push(ball);
    }
    if (age < 9) { // The flash
      const left = 1 - age / 9;
      fire.push({ x, y, z: reach * 0.4, size: reach * (0.35 + 0.45 * burst), seed, turn: 0, tone: warm ? sooty : outer.map(v => mix(v, 255, 0.6)), heat: warm ? 1 : 0, solid: 0.9 * left });
    }
    if (age < 20) { // The air, pushed outwards. It stops where the harm does
      const left = 1 - age / 20;
      fire.push({ x, y, z: 0, size: reach * (0.3 + 0.75 * (1 - left * left)), seed, turn: 0, tone: outer.map(v => mix(v, 255, 0.45)), heat: 0, solid: 0.5 * left, kind: SHOCK });
    }
  }

  // Smoke from the wreck, once the player has been blown up
  function smoulder(smoke) {
    const wreck = RuinedShip.ruinedShips[RuinedShip.ruinedShips.length - 1], PUFFS = 16;
    if (gameState !== 'gameOver' || isWalking || !wreck) return;
    for (let i = 0; i < PUFFS; i++) {
      const clock = (gameFrame - gameOverAt) / 190 - 0.2 - i / PUFFS, age = clock - Math.floor(clock);
      if (clock < 0) continue;
      const n = i * 7 + Math.floor(clock) * 31, drift = wind.x * 9000 * age * age;
      smoke.push({
        x: wreck.pos.x + (hash(n) - 0.5) * 16 * (1 + age * 2) + clamp(drift, -90, 90) * age, y: wreck.pos.y - age * 150, z: -4,
        size: 5 + 20 * age, seed: n % 9, turn: age * 2, tone: [58, 55, 54], heat: age < 0.08 ? 0.7 : 0, solid: 0.55 * (1 - age) * smooth(0, 0.06, age)
      });
    }
  }

  // Exhaust and smoke that the game keeps track of itself
  function particleBall({ pos, size, lifetime, maxLifetime, color }, i) {
    const left = clamp(lifetime / maxLifetime, 0, 1), [r, g, b] = color.levels, burns = r > b * 2 && r > 150;
    return {
      x: pos.x, y: pos.y, z: -6, size: size * (burns ? 0.5 * left + 0.2 : 0.55 + 0.75 * (1 - left)), seed: i * 0.61 % 9, turn: lifetime * 0.02, tone: [r, g, b].map(v => v * 0.85),
      heat: burns ? 0.5 + 0.4 * left : 0, solid: burns ? Math.min(1, left * 2) : 0.5 * left
    };
  }

  // air is the colour of the sky near the ground, which tints the smoke
  function pose(air, light) {
    uniforms.air.value.copy(air).multiplyScalar(1.15);
    uniforms.light.value = light;
    const smoke = [], fire = [], near = x => x > cameraOffset - 250 && x < cameraOffset + width + 250;
    Particle.activeParticles.forEach((particle, i) => { if (particle.active && near(particle.pos.x)) (particle.size > 12 ? smoke : fire).push(particleBall(particle, i)); });
    for (const blast of watch()) if (near(wrapX(blast.x))) explosionBalls(blast, smoke, fire);
    smoulder(smoke);
    const balls = [...smoke, ...fire].filter(({ solid }) => solid > 0.01).slice(0, MOST), { look, tone } = mesh.geometry.attributes, place = new THREE.Object3D();
    balls.forEach((ball, i) => {
      place.position.set(ball.x, VIEW_HEIGHT - ball.y, ball.z);
      place.rotation.set(ball.seed, ball.seed * 2, ball.turn);
      place.scale.setScalar(Math.max(0.01, ball.size));
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      look.setXYZW(i, ball.heat, ball.solid, ball.kind || FIRE, ball.seed % 5);
      tone.setXYZ(i, ball.tone[0] / 255, ball.tone[1] / 255, ball.tone[2] / 255);
    });
    mesh.count = balls.length;
    mesh.visible = balls.length > 0;
    for (const attribute of [mesh.instanceMatrix, look, tone]) {
      attribute.updateRange.count = balls.length * attribute.itemSize;
      attribute.needsUpdate = true;
    }
  }

  return { build, pose, get visible() { return Boolean(mesh) && mesh.visible; } };
})();
