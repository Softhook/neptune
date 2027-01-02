// The sea in 3D, in three pieces. The surface runs from the plane of play into the distance. Under it a dark wall
// hides what is behind, and a pane in front tints whatever is in the water. Scene3D draws the pane last of all.
//
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Water3D = (() => {
  const { clamp, mix, mixColor, smooth } = Maths3D;
  const STEP = 10, BEYOND = 620; // The surface carries on behind the land, and fades out there
  const DISTANCES = [0, -14, -32, -56, -86, -124, -170, -226, -292, -370, -460, -560];
  const LEVEL = VIEW_HEIGHT - SEA_LEVEL;

  let scene, layer, group = null, pane, shape = '', materials = null;
  const uniforms = {
    frame: { value: 0 }, noiseMap: null,
    deep: { value: null }, shallow: { value: null }, sky: { value: null }, haze: { value: null }, glow: { value: 1 }
  };

  // The same waves as waveAt() in sea.js, where z is 0
  const VERTEX = `
    attribute vec2 kind; // How much it moves with the waves, and how solid it is
    uniform float frame;
    varying vec3 spot; varying float solid;
    void main() {
      spot = position; solid = kind.y;
      float away = -position.z;
      spot.y += kind.x * (2.4 * sin(frame * 0.035 + position.x * 0.018 + away * 0.05) + 1.3 * sin(frame * 0.021 - position.x * 0.031 + away * 0.09));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0);
    }`;
  const SHARED = `
    precision highp float; precision mediump sampler3D;
    uniform sampler3D noiseMap; uniform float frame, glow; uniform vec3 deep, shallow, sky, haze;
    varying vec3 spot; varying float solid;
    float lump(vec3 p) { return texture(noiseMap, p / 32.0).r; }`;
  const SURFACE = `${SHARED}
    void main() {
      float away = clamp(-spot.z / 560.0, 0.0, 1.0);
      // Long ripples, finer close by
      float ripple = lump(vec3(spot.x * 0.05 + frame * 0.006, spot.z * 0.16 - frame * 0.008, frame * 0.01));
      float chop = lump(vec3(spot.x * 0.16 - frame * 0.012, spot.z * 0.45, frame * 0.018 + 9.0));
      vec3 color = mix(mix(deep, shallow, 0.55), sky, 0.18 + 0.45 * away + 0.5 * (ripple - 0.5));
      color += sky * 0.5 * smoothstep(0.66, 0.86, 0.6 * chop + 0.4 * ripple) * (1.0 - away);
      color = mix(color, sky * 1.1 + 0.05 * glow, 0.5 * smoothstep(-7.0, 0.0, spot.z)); // The water's edge, where things go in
      gl_FragColor = vec4(mix(color, haze, 0.1 + 0.6 * away), solid);
    }`;
  const UNDER = `${SHARED}
    uniform float wall;
    void main() {
      float depth = clamp((${LEVEL.toFixed(1)} - spot.y) / 170.0, 0.0, 1.0);
      float shaft = lump(vec3((spot.x + (${LEVEL.toFixed(1)} - spot.y) * 0.35) * 0.045, 3.0, frame * 0.006)); // Light slants down from above
      vec3 color = mix(shallow, deep, smoothstep(0.0, 0.9, depth));
      color += shallow * 0.35 * smoothstep(0.55, 0.85, shaft) * (1.0 - depth);
      float murk = lump(vec3(spot.x * 0.03 + frame * 0.002, spot.y * 0.05, 7.0));
      color *= 0.85 + 0.3 * murk;
      gl_FragColor = vec4(color * mix(1.0, 0.8, wall), mix(mix(0.22, 0.58, depth), 1.0, wall));
    }`;

  function build(into, noiseMap, paneLayer) {
    scene = into;
    layer = paneLayer;
    uniforms.noiseMap = noiseMap;
    for (const name of ['deep', 'shallow', 'sky', 'haze']) uniforms[name].value = new THREE.Color();
    // Kept for good. The graphics card takes long to prepare a new one, and the meshes change with every crater
    const material = (fragmentShader, wall = 0) => new THREE.ShaderMaterial({
      uniforms: { ...uniforms, wall: { value: wall } }, vertexShader: VERTEX, fragmentShader, transparent: !wall, depthWrite: Boolean(wall), side: THREE.DoubleSide
    });
    materials = { pane: material(UNDER), wall: material(UNDER, 1), surface: material(SURFACE) };
    materials.pane.depthTest = false;
  }

  // points is a grid of [x, y, z, waves, solid]
  function makeMesh(points, material) {
    const cols = points.length, rows = points[0].length, position = [], kind = [], index = [];
    for (const column of points) for (const [x, y, z, waves, solid] of column) { position.push(x, y, z); kind.push(waves, solid); }
    for (let i = 0; i < cols - 1; i++) {
      for (let j = 0; j < rows - 1; j++) {
        const a = i * rows + j, b = a + rows;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  // Positions along x are measured from the middle of the sea
  function rebuild() {
    if (group) {
      scene.remove(group);
      for (const { geometry } of group.children) geometry.dispose();
    }
    group = null;
    if (!sea) return;
    const across = (from, to, make) => Array.from({ length: Math.ceil((to - from) / STEP) + 1 }, (_, i) => make(Math.min(to, from + i * STEP)));
    const { left, right } = sea;
    pane = makeMesh(across(left, right, x => [[x, LEVEL, 0, 1, 1], [x, Math.min(LEVEL, VIEW_HEIGHT - getSurfaceYAtX(sea.x + x)), 0, 0, 1]]), materials.pane);
    pane.layers.set(layer);
    // As far as the seabed hides it. Any lower, and it would stand in the caves below
    const wall = makeMesh(across(left - 90, right + 90, x => [[x, LEVEL, -46, 0, 1], [x, Math.min(LEVEL, VIEW_HEIGHT - getSurfaceYAtX(sea.x + x)) - 70, -46, 0, 1]]), materials.wall);
    const surface = makeMesh(across(left - BEYOND, right + BEYOND, x => DISTANCES.map(z => {
      const outside = Math.max(0, left - x, x - right);
      return [x, LEVEL, z, 1, smooth(BEYOND, BEYOND * 0.35, outside) * smooth(-560, -330, z)];
    })), materials.surface);
    group = new THREE.Group();
    group.add(wall, surface, pane);
    scene.add(group);
  }

  const paint = (uniform, rgb) => uniform.value.setRGB(...rgb.map(v => v / 255));

  function pose([, middle, horizon]) {
    const ground = sea ? `${sea.x},${sea.left},${sea.right}` : '';
    if (shape !== ground) { shape = ground; rebuild(); }
    if (!group) return;
    group.position.x = wrapX(sea.x);
    const light = clamp((horizon[0] * 0.3 + horizon[1] * 0.59 + horizon[2] * 0.11) / 160, 0.06, 1);
    uniforms.frame.value = gameFrame;
    uniforms.glow.value = light;
    paint(uniforms.deep, mixColor([10, 22, 28], middle, 0.06).map(v => v * mix(0.55, 1, light)));
    paint(uniforms.shallow, mixColor([58, 92, 94], middle, 0.25).map(v => v * mix(0.3, 0.95, light)));
    paint(uniforms.sky, mixColor(middle, horizon, 0.45));
    paint(uniforms.haze, horizon);
  }

  return {
    build, pose,
    groundChanged() { shape = ''; },
    // Whether any of it is on screen
    get visible() {
      const middle = cameraOffset + width / 2;
      return Boolean(group) && Math.abs(group.position.x - middle) < width / 2 + sea.right - sea.left + 400;
    }
  };
})();
