// Caves in 3D.
//
// The inside of a cave is always there, behind the front of its hill. From outside only the first stretch by the way
// in shows. When the player comes close, the front of the hill melts away from there inwards, exactly along the
// outline of the cave in the plane of play, so what you see is what you can hit. It closes again behind them.
//
// Reads game state only, and empties groundChanges.toDraw. Nothing else here may change it, or call p5's random() or noise().
const Caves3D = (() => {
  const { clamp, mix, mixColor, smooth, hash } = Maths3D;
  const ALWAYS_OPEN = 130;   // How far in you can see from outside
  const FULLY_OPEN = 1150;
  const NOTICE = 190;        // How close to a way in the hill begins to open
  const DEEP = 190;          // How far the cave goes back
  const CELL = 5;            // The size of the cells of the map. The same as the distance between points of the ground
  const ROWS_UP = GROUND_BOTTOM / CELL + 1;
  const FARTHEST = 1020;     // The map knows no distance to the sky beyond this
  const AROUND = [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [1, -1, 7], [-1, 1, 7], [-1, -1, 7]];

  const SECTION = 100;       // How many cells of the lap one piece of the walls covers. An even number
  const SIDEWAYS = 20;       // How many cells further than a change the walls can move

  let sections = [], map = null, openTo = ALWAYS_OPEN, lastFrame = -1;
  const uniforms = {
    caveMap: { value: null }, lapWidth: { value: 1 }, openTo: { value: ALWAYS_OPEN }, reveal: { value: 0 },
    lamp: { value: null }, daylight: { value: 1 }
  };

  const WAVES = BEDROCK.waves.map(({ high, laps, turn }) => `${high.toFixed(1)} * sin(x / lapWidth * ${(TWO_PI * laps).toFixed(6)} + ${turn.toFixed(1)})`).join(' + ');
  const LOOKUP = `
    uniform sampler2D caveMap; uniform float lapWidth, openTo, reveal; uniform vec3 lamp;
    varying vec3 place;
    float bedrock(float x) { return ${VIEW_HEIGHT.toFixed(1)} - ${BEDROCK.level.toFixed(1)} - (${WAVES}); }
    // What is at a place in the plane of play, see paintMap:
    //   x  how far inside a cave it is, measured up and down, or less than 0 in rock
    //   y  how far it is from the open sky, through the cave
    //   z  how far the nearest cave is
    //   w  whether it is open sky
    vec4 caveAt(vec2 p) {
      vec4 c = texture2D(caveMap, vec2(p.x / lapWidth, (${VIEW_HEIGHT.toFixed(1)} - p.y) / ${(ROWS_UP * CELL).toFixed(1)}) + vec2(${0.5 * CELL} / lapWidth, ${(0.5 / ROWS_UP).toFixed(6)}));
      return vec4((c.x * 255.0 - 128.0) / 4.0, c.y * ${FARTHEST.toFixed(1)}, c.z * 510.0, c.w);
    }`;
  const addPlace = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 place;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nplace = (modelMatrix * vec4(position, 1.0)).xyz;');
  };

  function extend(material, name, change) {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, ...rest) => {
      before(shader, ...rest);
      Object.assign(shader.uniforms, uniforms);
      addPlace(shader);
      change(shader);
    };
    material.customProgramCacheKey = () => `${key} ${name}`;
  }

  // Lets the front of the hills be seen through where there is a cave behind it
  const openUp = material => extend(material, 'open', shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${LOOKUP}\nvoid main() {
        // Where this point appears to be in the plane of play
        vec3 seen = cameraPosition + (place - cameraPosition) * (cameraPosition.z / (cameraPosition.z - place.z));
        vec4 cave = caveAt(seen.xy);
        // Only the cave that the player is in opens up all the way
        float open = mix(openTo, ${ALWAYS_OPEN}.0, smoothstep(900.0, 1100.0, distance(seen.xy, lamp.xy)));
        float shown = open - cave.y + (lump(vec3(seen.x * 0.07, seen.y * 0.07, 3.0)) - 0.5) * 70.0 * (1.0 - cave.w);
        if (cave.x > 3.0 * cave.w && shown > 0.0) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (cave.z < 400.0) {
          float gone = cave.x > 0.0 ? max(0.0, -shown) : max(0.0, min(-cave.x, cave.z));
          float seenCave = smoothstep(-30.0, 10.0, shown) * smoothstep(40.0, 20.0, cave.z);
          diffuseColor.rgb *= 1.0 - 0.6 * seenCave * smoothstep(22.0, 2.0, gone);                // The broken edge
          diffuseColor.rgb *= 1.0 - 0.55 * reveal * smoothstep(380.0, 20.0, max(gone, cave.z));  // From inside, the hill goes dark
          float above = caveAt(seen.xy + vec2(0.0, 5.0)).x;
          if (cave.x < 0.0 && above > cave.x + 2.0) diffuseColor.rgb += vec3(0.34, 0.36, 0.36) * seenCave * (1.0 - cave.w) * smoothstep(4.5, 1.0, -cave.x); // The floor
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // Bedrock: iron grey and even, with a worn edge along the top. Nothing like the rock that can be dug, or the sea. This
        // comes after the streaks and grit of the other rock, which would look like cracks in it
        float into = bedrock(seen.x) - seen.y, isBedrock = smoothstep(-1.0, 1.0, into);
        if (isBedrock > 0.0) {
          float cloudy = lump(vec3(seen.x * 0.012, seen.y * 0.03, 5.0)), grain = lump(vec3(seen.x * 0.35, seen.y * 0.35, 9.0));
          vec3 stone = mix(vec3(0.17, 0.15, 0.135), vec3(0.225, 0.2, 0.18), smoothstep(0.25, 0.75, cloudy)) * (0.8 + 0.4 * grain);
          stone += vec3(0.17, 0.15, 0.125) * smoothstep(7.0, 1.5, into);
          diffuseColor.rgb = mix(diffuseColor.rgb, stone, isBedrock);
          normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 0.5, 0.87, 0.0)).xyz, 0.9 * isBedrock)); // Lit as one flat slab
          totalEmissiveRadiance += stone * 0.14 * isBedrock;
        }`);
  });

  // Inside it is dark, apart from some daylight by the way in and the light the player carries
  const lightInside = material => extend(material, 'inside', shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 away;\nvarying vec2 inside;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ninside = away;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 inside;\nvarying vec3 place;\nuniform vec3 lamp;\nuniform float reveal, daylight;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // The way in has a worn edge, with the wall further back at the top than at the bottom
        if (inside.x < mix(2.0, 46.0, inside.y) + lump(vec3(place.x * 0.06, place.y * 0.06, 8.0)) * 22.0) discard;
        vec3 bare = diffuseColor.rgb;
        diffuseColor.rgb *= mix(0.2, 0.75, exp(-max(0.0, inside.x) / 75.0) * mix(0.5, 1.0, daylight));`)
      .replace('#include <emissivemap_fragment>', `
        vec3 toLamp = (viewMatrix * vec4(lamp, 1.0)).xyz + vViewPosition;
        float far = length(toLamp), facing = max(0.0, dot(normalize(toLamp), normal));
        totalEmissiveRadiance += bare * vec3(1.0, 0.92, 0.79) * reveal * 2.0 * pow(smoothstep(330.0, 20.0, far), 2.0) * (0.12 + 0.88 * facing);
        totalEmissiveRadiance += bare * 0.045 * reveal;`);
  });

  // --- Its shape ---
  const cells = { bytes: null, count: 0 };
  let inAir = null, toSky = null; // For each cell: the air it is in (0 rock, 1 cave, 2 sky), and how far the sky is

  const MARGIN = 84; // How many cells to either side of a cave the map goes on for
  let paintedTops = null; // How high the ground was where the map has been painted, and NaN elsewhere

  // The rows of the map from the highest to the lowest cave between two points, and some more on both sides
  function rowsOf(from, to, more) {
    let top = Infinity, bottom = -Infinity;
    for (let i = from; i <= to; i++) for (const { roof, floor } of surfacePoint(i).hollows || []) {
      top = Math.min(top, roof);
      bottom = Math.max(bottom, floor);
    }
    return { top: clamp(Math.floor(top / CELL) - more, 0, ROWS_UP - 1), bottom: clamp(Math.ceil(bottom / CELL) + more, 0, ROWS_UP - 1) };
  }

  const wrapCol = i => ((i % cells.count) + cells.count) % cells.count;

  // Kept between one painting and the next, as making them anew each time would be slow
  const sheets = { size: 0 };
  function clearSheets(size) {
    if (sheets.size < size) {
      const numbers = () => new Int16Array(size);
      Object.assign(sheets, { size, air: new Uint8Array(size), depth: new Float32Array(size), sharp: new Float32Array(size), sky: numbers(), least: numbers(), cave: numbers() });
    }
    sheets.air.fill(0, 0, size);
    sheets.depth.fill(-31, 0, size);
    sheets.sky.fill(FARTHEST, 0, size);
    sheets.cave.fill(510, 0, size);
    return sheets;
  }

  // Brings the map up to date around some points, and adds the columns where the walls have changed to moved. Each cell is
  // CELL units across. All of this is done for the whole cave after every blast, so its loops are written out and keep to
  // the rows that matter
  function paintMap({ first, last }, moved) {
    const margin = MARGIN, lap = cells.count, R = ROWS_UP;
    const isHollow = i => isAnyHollow(surfacePoint(i));
    let from = first - margin, to = last + margin;
    while (to - from < lap - 1 && isHollow(from)) from--; // Never stops half way through a cave
    while (to - from < lap - 1 && isHollow(to)) to++;
    to = Math.min(to, from + lap - 1);
    const wide = to - from + 1, size = wide * R;
    const { air, depth, sharp, sky, least, cave } = clearSheets(size); // Column by column, from the top down
    for (let n = 0; n < wide; n++) {
      airsAt(surfacePoint(from + n)).forEach(({ roof, floor }, which) => {
        const end = Math.min(R - 1, Math.floor((floor + 31) / CELL));
        for (let j = Math.max(0, Math.ceil((roof - 31) / CELL)), k = n * R + j; j <= end; j++, k++) {
          const inside = Math.min(j * CELL - roof, floor - j * CELL, 31);
          if (inside > depth[k]) depth[k] = inside;
          if (inside <= 0) continue;
          air[k] = which ? 1 : 2;
          if (which) cave[k] = 0;
          else sky[k] = 0;
        }
      });
    }
    // Spreads out from the sky through the caves, a cell at a time
    const { top, bottom } = rowsOf(from, to, margin);
    let queue = [];
    for (let n = 0; n < wide; n++) for (let j = top, k = n * R + top; j <= bottom; j++, k++) {
      if (air[k] === 1 && ((n && air[k - R] === 2) || (n < wide - 1 && air[k + R] === 2))) { sky[k] = CELL; queue.push(k); }
    }
    while (queue.length) {
      const next = [];
      for (const k of queue) {
        const j = k % R;
        for (const [dn, dj, far] of AROUND) {
          const m = k + dn * R + dj;
          if (m < 0 || m >= size || j + dj < 0 || j + dj >= R || air[m] !== 1 || sky[m] <= sky[k] + far) continue;
          sky[m] = sky[k] + far;
          next.push(m);
        }
      }
      queue = next;
    }
    // Rock takes the distance to the sky from the cave it is next to. Far enough in that the smoothed edge, and not the
    // cells, decides where the rock begins. Each round takes the least of the cells around: up and down first, then across
    for (let round = 0; round < 3; round++) {
      for (let n = 0; n < wide; n++) for (let j = top, k = n * R + top; j <= bottom; j++, k++) {
        let low = sky[k];
        if (j > top && sky[k - 1] < low) low = sky[k - 1];
        if (j < bottom && sky[k + 1] < low) low = sky[k + 1];
        least[k] = low;
      }
      for (let n = 0; n < wide; n++) {
        const left = n ? R : 0, right = n < wide - 1 ? R : 0;
        for (let k = n * R + top, end = n * R + bottom; k <= end; k++) {
          if (!air[k]) sky[k] = Math.min(least[k - left], least[k], least[k + right]);
        }
      }
    }
    // How far the nearest cave is: once forwards and once backwards, 5 for a step along and 7 for one across
    for (const way of [1, -1]) {
      const across = way * R, start = way > 0 ? top : bottom, steps = bottom - top;
      for (let c = 0; c < wide; c++) { // Columns and rows, seen from where it starts
        let k = (way > 0 ? c : wide - 1 - c) * R + start;
        for (let step = 0; step <= steps; step++, k += way) {
          let near = cave[k];
          if (!near) continue;
          if (step && cave[k - way] + 5 < near) near = cave[k - way] + 5;
          if (c) {
            const beside = k - across;
            if (cave[beside] + 5 < near) near = cave[beside] + 5;
            if (step && cave[beside - way] + 7 < near) near = cave[beside - way] + 7;
            if (step < steps && cave[beside + way] + 7 < near) near = cave[beside + way] + 7;
          }
          cave[k] = near;
        }
      }
    }
    const nextToHollow = Array.from({ length: wide }, (_, n) => [-2, -1, 0, 1, 2].some(d => isHollow(from + n + d)));
    // Rounds off the steps that come of dividing the rock into cells. Level edges stay where they are
    for (let round = 0; round < 3; round++) {
      sharp.set(depth.subarray(0, size));
      for (let n = 1; n < wide - 1; n++) {
        if (!nextToHollow[n]) continue;
        for (let k = n * R + Math.max(1, top), end = n * R + Math.min(bottom, R - 1); k < end; k++) {
          // The open ground is drawn as it is. Rounding it off would leave what stands on it in the air
          if (cave[k] < 40) depth[k] = (2 * sharp[k] + sharp[k - R] + sharp[k + R] + 0.5 * (sharp[k - 1] + sharp[k + 1])) / 5;
        }
      }
    }
    for (let n = 0; n < wide; n++) {
      const col = wrapCol(from + n);
      let isNear = false, hasMoved = false;
      for (let k = n * R + top, end = n * R + bottom; k <= end && !isNear; k++) isNear = cave[k] < MARGIN * CELL;
      paintedTops[col] = isNear ? surfacePoint(from + n).y : NaN;
      for (let j = 0, k = n * R, cell = col; j < R; j++, k++, cell += lap) {
        const o = cell * 4, far = isNear ? sky[k] : FARTHEST;
        if (inAir[cell] !== air[k] || toSky[cell] !== far) {
          inAir[cell] = air[k];
          toSky[cell] = far;
          hasMoved = true;
        }
        cells.bytes[o] = isNear ? Math.round(128 + depth[k] * 4) : 0;
        cells.bytes[o + 1] = isNear ? Math.round((far / FARTHEST) * 255) : 255;
        cells.bytes[o + 2] = isNear ? Math.round(cave[k] / 2) : 255;
        cells.bytes[o + 3] = isNear && air[k] === 2 ? 255 : 0;
      }
      if (hasMoved) moved.push(from + n);
    }
  }

  const bump = (x, y, size, seed) => { // Smooth noise from -0.5 to 0.5
    const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), s = smooth(0, 1, u - i), t = smooth(0, 1, v - j);
    const at = (a, b) => hash(a * 1.7 + b * 57.3 + seed);
    return mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t) - 0.5;
  };

  const STONE = [[80, 73, 68], [95, 87, 80], [68, 63, 62], [86, 79, 76]];

  // Sections out of sight are not drawn. An empty one is never in sight
  function placeSection(geometry, hasWalls) {
    geometry.boundingSphere = hasWalls ? null : new THREE.Sphere(new THREE.Vector3(0, -1e6, 0), 0);
    if (hasWalls) geometry.computeBoundingSphere();
  }

  // The back wall of the caves in one section, as a sheet that goes further back the further it is from the rock around it: quickly from the floor,
  // which makes it a floor, and slowly from the roof and sides
  function buildWalls(which) {
    const lap = cells.count, position = [], color = [], away = [], index = [], around = [], places = new Map();
    const isCave = (i, j) => j >= 0 && j < ROWS_UP && inAir[j * lap + wrapCol(i)] === 1;
    const isAir = (i, j) => j >= 0 && j < ROWS_UP && inAir[j * lap + wrapCol(i)] > 0;
    const run = (i, j, di, dj, most) => { let n = 0; while (n < most && isAir(i + di * n, j + dj * n)) n++; return n * CELL; };
    const backs = new Map(), key = (i, j) => i * ROWS_UP + j;
    const back = (i, j) => {
      const k = key(i, j);
      if (!backs.has(k)) {
        let value = null;
        if (isAir(i, j)) {
          const down = run(i, j, 0, 1, 24), up = run(i, j, 0, -1, 24), left = run(i, j, -1, 0, 14), right = run(i, j, 1, 0, 14);
          const deep = Math.min(DEEP, (down + up) * 1.5) * mix(0.15, 1, smooth(0, 120, toSky[j * lap + wrapCol(i)]));
          value = { z: -deep * smooth(0, 17, down) ** 0.45 * smooth(0, 58, up) ** 0.6 * smooth(0, 64, Math.min(left, right)) ** 0.6, down, up };
        }
        backs.set(k, value);
      }
      return backs.get(k);
    };
    const corner = (i, j) => {
      const k = key(i, j);
      if (places.has(k)) return places.get(k);
      const here = back(i, j) || { z: 0, down: 0, up: 99 };
      let z = 0, n = 0;
      for (const [di, dj] of [[0, 0], [0, 0], ...AROUND]) { const near = back(i + di, j + dj); z += near ? near.z : 0; n++; }
      z = Math.min(z / n, here.z * 0.6);
      const x = i * CELL, y = VIEW_HEIGHT - j * CELL, loose = clamp(-z / 90, 0, 1);
      z += (bump(x, y, 70, 11) * 60 + bump(x, y, 26, 23) * 26) * loose;
      const stone = STONE[((Math.floor(y / 24 + bump(x, y, 90, 5) * 2.4) % 4) + 4) % 4];
      position.push(x, y, Math.min(0, z));
      color.push(...mixColor(stone, [158, 154, 146], 0.75 * smooth(26, 10, here.down)).map(v => v / 255));
      const distance = toSky[clamp(j, 0, ROWS_UP - 1) * lap + wrapCol(i)];
      away.push(distance >= FARTHEST ? 1e4 : distance, here.up + here.down ? here.down / (here.up + here.down) : 0);
      places.set(k, position.length / 3 - 1);
      return position.length / 3 - 1;
    };
    // A little of the sections next to it counts for the shading, so that there is no seam
    const first = which * SECTION, last = Math.min(lap, first + SECTION);
    const rows = rowsOf(first - 4, last + 4, 4);
    for (let i = first - 2; i < last + 2; i += 2) {
      if (![-2, 0, 2, 3].some(d => isAnyHollow(surfacePoint(i + d)))) continue;
      for (let j = rows.top - (rows.top % 2); j <= rows.bottom; j += 2) {
        let touches = false;
        for (let di = -1; di <= 3 && !touches; di++) for (let dj = -1; dj <= 3 && !touches; dj++) touches = isCave(i + di, j + dj);
        if (!touches) continue;
        const a = corner(i, j), b = corner(i + 2, j), c = corner(i, j + 2), d = corner(i + 2, j + 2);
        (i >= first && i < last ? index : around).push(a, c, b, b, c, d);
      }
    }
    const { geometry } = sections[which];
    geometry.dispose();
    geometry.setIndex([...index, ...around]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setAttribute('away', new THREE.Float32BufferAttribute(away, 2));
    geometry.deleteAttribute('normal');
    geometry.computeVertexNormals();
    geometry.setIndex(index);
    placeSection(geometry, index.length);
  }

  // Changes that are not drawn yet, as { first, last }. Those on screen are drawn at once, and the others one at a time
  // while nothing else happens: with many caves, a quake would hold up the game
  let waiting = [];

  const isNear = ({ first, last }) => {
    const middle = (first + last) / 2 * CELL, reach = (last - first) / 2 * CELL + width / 2 + (Camera3D.active ? 3000 : 1300);
    return Math.abs(wrapDx(cameraOffset + width / 2 - middle)) < reach;
  };

  function rebuild() {
    const count = Math.round(worldWidth / CELL);
    if (cells.count !== count || !map) {
      Object.assign(cells, { count, bytes: new Uint8Array(count * ROWS_UP * 4) });
      for (let k = 0; k < count * ROWS_UP; k++) cells.bytes.set([0, 255, 255, 0], k * 4);
      inAir = new Uint8Array(count * ROWS_UP);
      toSky = new Float32Array(count * ROWS_UP).fill(FARTHEST);
      paintedTops = new Float32Array(count).fill(NaN);
      if (map) map.dispose();
      map = new THREE.DataTexture(cells.bytes, count, ROWS_UP, THREE.RGBAFormat);
      map.wrapS = THREE.RepeatWrapping;
      map.minFilter = map.magFilter = THREE.LinearFilter;
      uniforms.caveMap.value = map;
      uniforms.lapWidth.value = worldWidth;
      groundChanges.toDraw.push({ first: 0, last: count - 1 });
    }
    // Only where something has been dug, or was before
    const changes = [...waiting, ...groundChanges.toDraw.splice(0)];
    // And wherever else the ground near a cave has moved: under rubble or diamonds, or in a quake
    for (let i = 0; i < count; i++) {
      const top = paintedTops[i];
      if (top === top && top !== Math.fround(moonSurface[i].y)) changes.push({ first: i, last: i }); // NaN is not equal to itself
    }
    const seen = [];
    for (const { first, last } of changes.sort((a, b) => a.first - b.first)) {
      const before = seen[seen.length - 1];
      if (before && first <= before.last + 20) before.last = Math.max(before.last, last);
      else seen.push({ first, last });
    }
    let hasCave = false;
    const near = seen.filter(isNear), now = near.length ? near : seen.slice(0, 1), old = new Set();
    waiting = seen.filter(change => !now.includes(change));
    for (const change of now) {
      let touches = false;
      for (let i = change.first - 2; i <= change.last + 2 && !touches; i++) touches = isAnyHollow(surfacePoint(i)) || hadCave[wrapCol(i)] || !Number.isNaN(paintedTops[wrapCol(i)]);
      if (!touches) continue;
      const moved = [];
      paintMap(change, moved);
      for (const i of moved) for (const d of [-SIDEWAYS, 0, SIDEWAYS]) old.add(Math.floor(wrapCol(i + d) / SECTION));
      hasCave = true;
    }
    if (!hasCave) return;
    hadCave = Uint8Array.from({ length: count }, (_, i) => (isAnyHollow(moonSurface[i]) ? 1 : 0));
    map.needsUpdate = true;
    old.forEach(buildWalls);
  }
  let hadCave = []; // For each point, whether there was one when the map was last painted

  // --- Opening and closing ---
  function followed() {
    if (cameraFollowsMissile && activeMissile && activeMissile.active) return activeMissile.pos;
    if (cameraFollowsDrone && activeDrone && activeDrone.active) return activeDrone.pos;
    return thePlayer().pos;
  }

  function pose(daylight) {
    const pos = followed(), goal = isAtCave(pos, NOTICE) ? FULLY_OPEN : ALWAYS_OPEN, steps = gameFrame - lastFrame;
    lastFrame = gameFrame;
    if (steps < 0 || steps > 60) openTo = goal;
    else openTo += clamp(goal - openTo, -22 * steps, 16 * steps);
    uniforms.openTo.value = openTo;
    uniforms.reveal.value = smooth(ALWAYS_OPEN, 420, openTo);
    uniforms.daylight.value = daylight;
    uniforms.lamp.value.set(pos.x, VIEW_HEIGHT - pos.y + 12, 75);
  }

  return {
    // makeMesh and addLand are those of scene3d.js
    start(makeMesh, addLand) {
      uniforms.lamp.value = uniforms.lamp.value || new THREE.Vector3();
      const { material } = makeMesh(0);
      material.side = THREE.DoubleSide;
      lightInside(material);
      sections = Array.from({ length: Math.ceil(Math.round(worldWidth / CELL) / SECTION) }, () => {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); // No shadows: the hill over it would shade all of it, whether or not it is open
        placeSection(mesh.geometry, false);
        return addLand(mesh, 2000);
      });
      if (map) map.dispose();
      map = null; // Or the new walls would stay empty
    },
    openUp, rebuild, pose,
    // How far the drawn floor of a cave is below the real one at a point, for testing. Less than 0 if it is above it
    floorError(i) {
      const point = surfacePoint(i), col = wrapCol(i), at = j => cells.bytes[(j * cells.count + col) * 4];
      return Math.max(0, ...(point.hollows || []).map(({ roof, floor }) => {
        for (let y = (roof + floor) / 2; y < floor + 60; y++) {
          const j = Math.floor(y / CELL);
          if (mix(at(j), at(j + 1), y / CELL - j) <= 128) return Math.abs(y - floor);
        }
        return 60;
      }));
    },
    // Whether the back wall behind a point would be drawn, for testing
    hasWalls(i) {
      const { index, boundingSphere } = sections[Math.floor(wrapCol(i) / SECTION)].geometry;
      return index.count > 0 && Math.abs(boundingSphere.center.x - wrapCol(i) * CELL) <= boundingSphere.radius;
    },
    // How much solid ground is left out of the picture below the surface at a point, for testing
    hiddenGround(i) {
      const top = surfacePoint(i).y, col = wrapCol(i), at = (j, part) => cells.bytes[(j * cells.count + col) * 4 + part];
      for (let y = top; y < Math.min(top + 200, GROUND_BOTTOM - CELL); y++) {
        const j = Math.floor(y / CELL), t = y / CELL - j, inside = (mix(at(j, 0), at(j + 1, 0), t) - 128) / 4, sky = mix(at(j, 3), at(j + 1, 3), t) / 255;
        if (inside <= 3 * sky || sky < 0.05) return y - top;
      }
      return 200;
    },
    get openTo() { return openTo; },
    get isBehind() { return waiting.length > 0; }
  };
})();
