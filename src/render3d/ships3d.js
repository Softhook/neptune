// The player's ship, in several designs to choose from with C. Everything that is bought for it is bolted on where
// it can be seen. Wingmen fly smaller copies of the same design, and wrecks are burnt ones.
//
// The nose points along +x and the top along +y. The ship lands on its tail, so every design stands at x = FOOT.
// Each design has:
//   hull    (kit, paint) => void, which builds the bare ship
//   fittings  where things go, as [x, y, z]. Those marked "pair" are mirrored to the other side
//     nozzles  [x, y, z, radius] of the main engines
//     boosters, vanes  pairs, for better engines      tanks   for energy, one for each level
//     nose, guns       the first gun, then pairs      bombs   for stronger bombs, one for each level
//     pack             the parachute                  missile, masts (one for each wingman)
//     gauge            [x, y, z, step]: a row of lights showing how much energy is left, running back from x
//
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Ships3D = (() => {
  const { clamp, hash } = Maths3D;
  const FOOT = -0.667; // The ground, when landed
  const SCALE = 15;    // Size of one unit in the game
  const CELLS = 8;
  const PLAYER = { shell: '#c9c8be', plate: '#8b8f90', dark: '#3d4247', accent: '#c8502a', metal: '#6b6660' };
  const ESCORT = { shell: '#a3adb3', plate: '#77828a', dark: '#363c42', accent: '#4a78a0', metal: '#5f6468' };
  const STORE = 'neptuneShipDesign';

  // Adds simple shapes to a model. Tubes run along x, from the front radius to the back one
  function kitFor(builder) {
    const turned = (x, y, z, turn = [0, 0, 0]) => o => { o.position.set(x, y, z); o.rotation.set(...turn); };
    const kit = {
      box: (w, h, d, color, x, y, z, turn) => builder.add(new THREE.BoxGeometry(w, h, d), color, turned(x, y, z, turn)),
      tube(front, back, length, color, x, y, z, sides = 8) {
        const shape = new THREE.CylinderGeometry(front, back, length, sides);
        shape.rotateZ(-Math.PI / 2);
        builder.add(shape, color, turned(x, y, z));
      },
      ball: (r, color, x, y, z) => builder.add(new THREE.IcosahedronGeometry(r, 1), color, turned(x, y, z)),
      // A flat plate seen from above, through points of [x, z], with its top at y
      plate(points, thick, color, y) {
        const outline = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
        builder.add(new THREE.ExtrudeGeometry(outline, { depth: thick, bevelEnabled: false }), color, o => { o.position.y = y; o.rotation.x = Math.PI / 2; });
      },
      strut(a, b, thick, color) {
        const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), along = to.clone().sub(from);
        builder.add(new THREE.BoxGeometry(along.length(), thick, thick), color, o => {
          o.position.copy(from).add(to).multiplyScalar(0.5);
          o.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), along.normalize());
        });
      },
      // Flat facets through corners, listed anticlockwise as seen from outside
      facets(corners, faces) {
        for (const [color, ...list] of faces) {
          const shape = new THREE.BufferGeometry();
          shape.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(i => corners[i]), 3));
          builder.add(shape, color);
        }
      },
      both: add => { add(1); add(-1); }
    };
    return kit;
  }

  const DESIGNS = [
    {
      name: 'Gunship', // Two heavy engines on stub wings, with an armoured body slung between them
      hull({ box, tube, plate, both }, { shell, plate: grey, dark, accent, metal }) {
        box(1.25, 0.46, 0.56, shell, 0.35, 0.02, 0);
        box(1.05, 0.14, 0.42, grey, 0.25, 0.3, 0);
        box(0.62, 0.3, 0.46, shell, 1.16, -0.03, 0, [0, 0, -0.16]); // A blunt nose, bent downwards
        box(0.3, 0.16, 0.34, dark, 1.5, -0.12, 0, [0, 0, -0.16]);
        box(0.34, 0.14, 0.36, dark, 0.98, 0.2, 0, [0, 0, -0.5]); // Round the windscreen
        box(0.5, 0.1, 0.6, accent, 0.05, 0.19, 0);
        box(0.5, 0.3, 0.42, metal, -0.38, 0, 0);
        both(side => {
          plate([[0.55, side * 0.25], [0.35, side * 0.95], [-0.25, side * 0.95], [-0.35, side * 0.25]], 0.13, grey, 0.12);
          tube(0.2, 0.28, 0.5, shell, 0.42, 0.04, side * 0.9);
          tube(0.3, 0.27, 0.62, grey, -0.12, 0.04, side * 0.9);
          tube(0.31, 0.31, 0.1, accent, 0.14, 0.04, side * 0.9);
          tube(0.17, 0.12, 0.08, dark, 0.7, 0.04, side * 0.9);
          tube(0.17, 0.26, 0.24, dark, FOOT + 0.12, 0.04, side * 0.9);
          box(0.5, 0.46, 0.07, accent, -0.32, 0.42, side * 0.9, [side * 0.25, 0, 0.35]); // Tail fins
        });
      },
      windows: [[1.1, 0.24, 0, 0.1, 0.05, 0.3], [1.2, 0.05, 0.22, 0.2, 0.05, 0.05], [1.2, 0.05, -0.22, 0.2, 0.05, 0.05]],
      fittings: {
        nozzles: [[FOOT, 0.04, 0.9, 0.22], [FOOT, 0.04, -0.9, 0.22]],
        boosters: [[-0.3, 0.02, 0.42], [-0.16, 0.02, 1.32], [-0.3, 0.32, 1.2]], vanes: [[0.5, 0.05, 1.2], [1.15, -0.05, 0.42]],
        tanks: [[0.12, 0.36, 0.33], [0.12, 0.36, -0.33], [0.1, 0.42, 0.9], [0.1, 0.42, -0.9], [0.85, 0.12, -0.4]],
        nose: [1.6, -0.22, 0], guns: [[0.72, -0.06, 0.62], [0.72, -0.06, 0.62], [0.6, 0.18, 1.18]],
        bombs: [[0.3, 0.2, -0.62], [0.0, 0.2, -0.62], [0.0, 0.2, 0.62], [0.3, 0.2, 0.62], [-0.28, 0.2, -0.62]],
        pack: [-0.42, 0.26, 0], missile: [0.35, 0.42, 0.62], masts: [[0.62, 0.36, 0.12], [0.62, 0.36, -0.12], [0.48, 0.36, 0]], gauge: [0.66, 0.39, 0, 0.13]
      }
    },
    {
      name: 'Hauler', // A working lander: a cabin and tanks on an open frame, on four long legs
      hull({ box, tube, strut, both }, { shell, plate: grey, dark, accent, metal }) {
        tube(0.3, 0.46, 0.34, shell, 1.34, 0, 0, 6); // Cabin
        tube(0.46, 0.46, 0.4, shell, 0.98, 0, 0, 6);
        tube(0.49, 0.49, 0.09, accent, 0.84, 0, 0, 6);
        tube(0.16, 0.2, 0.12, dark, 1.55, 0, 0, 6);
        for (const [y, z] of [[0.24, 0.24], [0.24, -0.24], [-0.24, 0.24], [-0.24, -0.24]]) strut([0.85, y, z], [-0.15, y, z], 0.07, metal);
        for (const x of [0.62, 0.22]) { box(0.07, 0.55, 0.55, metal, x, 0, 0); strut([x, 0.24, 0.24], [x - 0.36, 0.24, -0.24], 0.05, metal); }
        tube(0.2, 0.2, 0.85, dark, 0.4, 0, 0, 7);
        box(0.34, 0.62, 0.74, grey, -0.12, 0, 0); // Engine block
        box(0.14, 0.66, 0.3, accent, -0.12, 0, 0);
        tube(0.16, 0.36, 0.34, dark, -0.44, 0, 0, 9);
        both(side => {
          tube(0.25, 0.25, 0.62, shell, 0.42, 0, side * 0.5, 7);
          tube(0.12, 0.25, 0.1, grey, 0.78, 0, side * 0.5, 7);
          tube(0.26, 0.26, 0.07, accent, 0.5, 0, side * 0.5, 7);
          both(way => { // Legs
            strut([0.05, way * 0.2, side * 0.36], [-0.5, way * 0.42, side * 1.08], 0.085, grey);
            strut([-0.25, way * 0.2, side * 0.36], [-0.5, way * 0.42, side * 1.08], 0.06, metal);
            strut([-0.44, way * 0.4, side * 1.02], [FOOT + 0.05, way * 0.44, side * 1.14], 0.07, metal);
            box(0.06, 0.26, 0.28, dark, FOOT + 0.03, way * 0.44, side * 1.14);
          });
        });
      },
      windows: [[1.33, 0.32, 0, 0.16, 0.05, 0.34], [1.33, 0.12, 0.35, 0.16, 0.13, 0.05], [1.33, 0.12, -0.35, 0.16, 0.13, 0.05]],
      fittings: {
        nozzles: [[-0.6, 0, 0, 0.3]],
        boosters: [[-0.3, 0, 0.5], [-0.3, 0, 0.78], [-0.34, 0.34, 0.24]], vanes: [[0.0, 0.1, 0.62], [1.0, 0, 0.62]],
        tanks: [[0.42, 0.38, 0.4], [0.42, 0.38, -0.4], [0.42, 0, 0.94], [0.42, 0, -0.94], [-0.1, 0.1, -0.86]],
        nose: [1.5, -0.24, 0], guns: [[1.06, 0, 0.5], [1.06, 0, 0.5], [0.9, 0.2, 0.74]],
        bombs: [[0.08, -0.34, 0.46], [0.08, -0.34, -0.46], [0.12, 0.2, 0.66], [0.12, 0.2, -0.66], [0.1, -0.44, 0]],
        pack: [-0.1, 0.38, 0], missile: [0.5, 0.33, 0.68], masts: [[1.02, 0.44, 0.2], [1.02, 0.44, -0.2], [0.92, 0.5, 0]], gauge: [0.74, 0.32, 0, 0.13]
      }
    },
    {
      name: 'Raven', // A flat dark wedge, all sharp edges
      hull({ facets, box, tube, both }, { shell, plate: grey, dark, accent, metal }) {
        both(side => {
          const z = v => v * side, corners = [
            [1.75, 0, 0], [0.55, 0.36, 0], [-0.3, 0.3, 0], [0.35, 0.06, z(0.62)], [-0.45, 0.02, z(1.3)], [FOOT, 0, z(1.22)], [-0.22, 0.02, z(0.62)], [-0.5, 0.06, z(0.3)], [-0.3, 0.06, 0], [0.45, -0.22, 0]
          ];
          const faces = [
            [shell, 0, 3, 1], [grey, 1, 3, 2], [shell, 3, 6, 2], [grey, 2, 6, 7], [dark, 2, 7, 8], [grey, 3, 4, 6], [shell, 4, 5, 6],
            [dark, 0, 9, 3], [metal, 9, 6, 3], [metal, 3, 6, 4], [dark, 4, 6, 5], [dark, 9, 7, 6], [dark, 9, 8, 7]
          ];
          facets(corners, faces.map(([color, a, b, c]) => (side > 0 ? [color, a, b, c] : [color, a, c, b])));
          box(0.5, 0.42, 0.05, accent, -0.36, 0.2, z(1.14), [z(0.4), 0, 0.3]);
          box(0.72, 0.025, 0.06, accent, 0.66, 0.13, z(0.36), [0, z(0.48), -0.05]);
          tube(0.15, 0.19, 0.4, dark, -0.42, 0.05, z(0.3), 5);
          box(0.3, 0.1, 0.2, dark, 0.22, 0.25, z(0.27), [z(0.5), 0, 0.1]); // Intakes
        });
      },
      windows: [[0.86, 0.29, 0.07, 0.34, 0.04, 0.05], [0.86, 0.29, -0.07, 0.34, 0.04, 0.05]],
      fittings: {
        nozzles: [[-0.62, 0.05, 0.3, 0.16], [-0.62, 0.05, -0.3, 0.16]],
        boosters: [[-0.36, 0.08, 0.66], [-0.3, 0.12, 0], [-0.42, 0.06, 0.95]], vanes: [[0.95, 0.03, 0.5], [0.05, 0.03, 1.2]],
        tanks: [[0.12, 0.24, 0.42], [0.12, 0.24, -0.42], [-0.16, 0.14, 0.82], [-0.16, 0.14, -0.82], [0.62, 0.2, -0.28]],
        nose: [1.5, -0.1, 0], guns: [[0.72, 0.02, 0.5], [0.72, 0.02, 0.5], [0.22, 0.02, 1.0]],
        bombs: [[0.26, 0, 0.76], [0.26, 0, -0.76], [0.04, 0, 0.98], [0.04, 0, -0.98], [1.08, 0, 0.32]],
        pack: [-0.34, 0.32, 0], missile: [0.1, 0.24, 0.6], masts: [[0.3, 0.38, 0.1], [0.3, 0.38, -0.1], [0.16, 0.4, 0]], gauge: [0.56, 0.4, 0, 0.11]
      }
    },
    {
      name: 'Salvage', // Lopsided, and put together from other ships: one huge engine, with the cabin out on an arm
      hull({ box, tube, plate, strut, ball }, { shell, plate: grey, dark, accent, metal }) {
        tube(0.3, 0.42, 0.5, shell, 0.86, 0, -0.2, 9); // The engine
        tube(0.42, 0.42, 0.62, grey, 0.3, 0, -0.2, 9);
        tube(0.45, 0.45, 0.1, accent, 0.52, 0, -0.2, 9);
        tube(0.45, 0.45, 0.07, metal, 0.08, 0, -0.2, 9);
        tube(0.4, 0.3, 0.3, metal, -0.15, 0, -0.2, 9);
        tube(0.24, 0.4, 0.34, dark, -0.47, 0, -0.2, 9);
        tube(0.2, 0.28, 0.1, dark, 1.15, 0, -0.2, 9);
        box(0.44, 0.2, 0.62, metal, 0.42, 0.02, 0.42); // The arm, and the cabin on the end of it
        strut([0.1, 0.1, 0.1], [0.7, 0.1, 0.7], 0.07, metal);
        box(0.66, 0.42, 0.42, shell, 0.66, 0.04, 0.86);
        box(0.36, 0.32, 0.36, shell, 1.12, 0, 0.86, [0, 0, -0.12]);
        box(0.3, 0.07, 0.44, accent, 0.5, 0.27, 0.86);
        box(0.2, 0.28, 0.3, dark, 0.26, 0.04, 0.86);
        ball(0.27, grey, 0.28, -0.04, -0.86); // A tank to balance it
        tube(0.28, 0.28, 0.07, accent, 0.28, -0.04, -0.86);
        box(0.2, 0.12, 0.3, metal, 0.28, 0, -0.62);
        box(0.3, 0.05, 0.3, accent, 0.28, 0.41, -0.3, [-0.25, 0.3, 0]); // Patches
        box(0.24, 0.05, 0.26, shell, 0.0, 0.4, -0.05, [0.4, 0, 0]);
        plate([[0.12, -0.5], [-0.35, -1.12], [FOOT, -1.2], [-0.35, -0.5]], 0.08, grey, 0.04); // No two fins are the same
        plate([[0.05, 0.1], [-0.4, 0.74], [FOOT, 0.74], [-0.3, 0.1]], 0.08, accent, 0.04);
        box(0.5, 0.5, 0.07, metal, -0.3, 0.5, -0.2, [0, 0, 0.5]);
      },
      windows: [[1.2, 0.13, 0.86, 0.14, 0.08, 0.28], [0.74, 0.1, 1.08, 0.3, 0.1, 0.03], [0.5, 0.3, 0.0, 0.07, 0.05, 0.07]],
      fittings: {
        nozzles: [[-0.62, 0, -0.2, 0.34]],
        boosters: [[-0.22, 0.0, 0.42], [-0.28, -0.1, 0.72], [-0.2, 0.3, 0.3]], vanes: [[0.1, 0, 1.22], [0.75, 0, 1.2]],
        tanks: [[0.42, 0.24, 0.4], [0.68, -0.06, -0.72], [0.72, 0.28, -0.52], [0.3, 0.32, -0.66], [0.2, -0.3, 0.55]],
        nose: [1.42, -0.1, 0.86], guns: [[0.95, -0.05, 0.56], [0.95, -0.05, 0.56], [0.7, 0.0, 1.16]],
        bombs: [[0.0, -0.1, 0.34], [-0.02, -0.1, 0.56], [0.0, -0.2, -0.72], [-0.2, -0.2, -0.72], [0.1, -0.5, -0.2]],
        pack: [-0.1, 0.46, -0.2], missile: [0.55, 0.42, 0.14], masts: [[0.56, 0.3, 0.94], [0.44, 0.3, 0.8], [0.44, 0.3, 1.02]], gauge: [0.86, 0.45, -0.2, 0.12]
      }
    }
  ];

  let chosen = DESIGNS[0];
  const remembered = () => { try { return localStorage.getItem(STORE); } catch { return null; } }; // Blocked in some browsers
  chosen = DESIGNS.find(({ name }) => name === remembered()) || chosen;

  function next() {
    chosen = DESIGNS[(DESIGNS.indexOf(chosen) + 1) % DESIGNS.length];
    try { localStorage.setItem(STORE, chosen.name); } catch { /* It is only forgotten */ }
    return chosen.name;
  }

  const windowsOf = ({ windows }) => {
    const builder = new Models3D.Builder();
    for (const [x, y, z, w, h, d] of windows) builder.add(new THREE.BoxGeometry(w, h, d), '#ffffff', Models3D.at(x, y, z));
    return builder.build();
  };

  // The bare ship, in the form of a model from models3d.js
  function bare(design, paint, windowColor) {
    const builder = new Models3D.Builder();
    design.hull(kitFor(builder), paint);
    return [{ geometry: builder.build() }, { geometry: windowsOf(design), glow: true, color: windowColor }];
  }

  // --- What has been bought ---
  const levels = () => Object.fromEntries(Object.entries(upgrades.availableUpgrades).map(([name, { level: bought }]) => [name, bought]));

  function bolt(kit, { fittings }, has) {
    const { box, tube, ball, strut, both } = kit, { dark, metal, shell, accent } = PLAYER;
    const pair = ([x, y, z], add) => both(side => add(x, y, z * side, side));

    // Engines: more of them, with fins to steer by in between
    fittings.boosters.forEach((spot, i) => {
      if (has.shipSpeed <= i * 2) return;
      pair(spot, (x, y, z) => {
        tube(0.07, 0.13, 0.22, shell, x + 0.2, y, z, 7);
        tube(0.14, 0.13, 0.26, metal, x, y, z, 7);
        tube(0.145, 0.145, 0.06, accent, x + 0.04, y, z, 7);
        tube(0.09, 0.15, 0.16, dark, x - 0.2, y, z, 7);
      });
    });
    fittings.vanes.forEach((spot, i) => {
      if (has.shipSpeed > i * 2 + 1) pair(spot, (x, y, z, side) => { box(0.34, 0.05, 0.42, accent, x, y, z, [0, side * 0.45, 0]); box(0.1, 0.09, 0.2, metal, x, y, z - side * 0.16); });
    });

    fittings.tanks.slice(0, has.energyCapacity).forEach(([x, y, z]) => {
      tube(0.135, 0.135, 0.44, '#b98a3c', x, y, z, 7);
      tube(0.06, 0.13, 0.07, metal, x + 0.25, y, z, 7);
      tube(0.13, 0.06, 0.07, metal, x - 0.25, y, z, 7);
      for (const along of [-0.13, 0.13]) tube(0.15, 0.15, 0.045, dark, x + along, y, z, 7);
    });

    // Guns: one in the nose, then a pair, longer and heavier barrels, and another pair
    const gun = (x, y, z, long, thick) => {
      box(0.24, thick * 3.2, thick * 3.2, metal, x - 0.06, y, z);
      tube(thick, thick, long, dark, x + long / 2, y, z, 6);
      tube(thick * 1.6, thick * 1.6, 0.1, metal, x + long, y, z, 6);
    };
    const [x, y, z] = fittings.nose, power = has.bulletDamage;
    gun(x - 0.1, y, z, 0.3, 0.035 + power * 0.008);
    if (power > 0) pair(fittings.guns[0], (gx, gy, gz) => gun(gx, gy, gz, power > 1 ? 0.66 : 0.42, power > 1 ? 0.065 : 0.045));
    if (power > 1) pair(fittings.guns[1], (gx, gy, gz) => tube(0.1, 0.1, 0.24, accent, gx + 0.22, gy, gz, 6));
    if (power > 2) pair(fittings.guns[2], (gx, gy, gz) => gun(gx, gy, gz, 0.6, 0.06));

    const [r, g, b] = Bomb.bombColour, shade = `rgb(${[r, g, b].map(v => Math.round(v * 0.9)).join()})`;
    fittings.bombs.slice(0, has.bombDamage).forEach(([bx, by, bz]) => { ball(0.13, shade, bx, by, bz); box(0.14, 0.16, 0.03, dark, bx - 0.15, by, bz); });

    const [px, py, pz] = fittings.pack; // One more bundle for each level
    for (let i = 0; i <= has.parachute; i++) {
      const side = i ? (i % 2 ? 1 : -1) * 0.2 : 0, back = i > 2 ? -0.2 : 0;
      box(0.2, 0.15, 0.17, i % 2 ? '#d9d5c8' : '#d0502e', px + back + (i > 2 ? 0 : i ? 0.02 : 0), py + (i > 2 ? 0.14 : 0), i > 2 ? pz : pz + side);
    }

    fittings.masts.slice(0, has.wingMan).forEach(([mx, my, mz], i) => {
      strut([mx, my - 0.08, mz], [mx - 0.16, my + 0.42 - i * 0.05, mz * 1.5], 0.035, metal);
      ball(0.05, '#6d97b8', mx - 0.16, my + 0.42 - i * 0.05, mz * 1.5);
    });
  }

  // A cruise missile in its clamps, longer and with more stripes for each level. It is gone while another is being loaded
  function missileOf({ fittings }, level) {
    const builder = new Models3D.Builder(), { tube, box } = kitFor(builder), [x, y, z] = fittings.missile, long = 0.5 + level * 0.07, thick = 0.055 + level * 0.009;
    tube(thick, thick, long, '#d4d4cc', x, y, z, 7);
    tube(0.01, thick, 0.16, '#c8452a', x + long / 2 + 0.08, y, z, 7);
    for (let i = 0; i < level; i++) tube(thick * 1.12, thick * 1.12, 0.035, '#c8452a', x + long / 2 - 0.06 - i * 0.075, y, z, 7);
    box(0.13, thick * 4, 0.025, '#5a5d60', x - long / 2 + 0.05, y, z);
    box(0.13, 0.025, thick * 4, '#5a5d60', x - long / 2 + 0.05, y, z);
    return builder.build();
  }

  function gaugeOf({ fittings }) {
    const builder = new Models3D.Builder(), { box } = kitFor(builder), [x, y, z, step] = fittings.gauge;
    for (let i = CELLS - 1; i >= 0; i--) box(step * 0.62, 0.05, 0.1, '#ffffff', x - i * step, y, z); // The front ones go out last
    return builder.build();
  }

  // --- The model itself ---
  let makeMaterial, layer;

  function build(material, shipLayer) {
    makeMaterial = material;
    layer = shipLayer;
  }

  // Makes an empty ship. pose() fills it in, and builds it again whenever something is bought
  function make() {
    const group = new THREE.Group(), empty = new THREE.BufferGeometry(), parts = {};
    for (const [name, glow] of [['hull', false], ['missile', false], ['windows', true], ['gauge', true]]) {
      parts[name] = new THREE.Mesh(empty, makeMaterial(glow, { dirt: 0.6 }));
      parts[name].castShadow = !glow;
      group.add(parts[name]);
    }
    parts.windows.material.color.set('#d9b56a');
    parts.flames = new THREE.Group();
    group.add(parts.flames);
    group.scale.setScalar(SCALE);
    group.userData = { parts, key: '' };
    return group;
  }

  const flameLayers = [[1, 1, '#ff8a2c', 0.34], [0.68, 0.72, '#ffc14a', 0.5], [0.36, 0.45, '#fffbe0', 0.95]];
  function flamesOf({ fittings }, has) {
    const list = fittings.nozzles.map(([x, y, z, r]) => [x, y, z, r, 1.15 + has.shipSpeed * 0.13]);
    fittings.boosters.forEach(([x, y, z], i) => { if (has.shipSpeed > i * 2) for (const side of [1, -1]) list.push([x - 0.26, y, z * side, 0.11, 0.75]); });
    return list.flatMap(([x, y, z, r, length]) => flameLayers.map(([wide, long, color, opacity]) => {
      const shape = new THREE.ConeGeometry(r * wide, length * long, 8);
      shape.rotateZ(Math.PI / 2);
      shape.translate(-length * long / 2, 0, 0);
      const flame = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }));
      flame.position.set(x, y, z);
      return flame;
    }));
  }

  // burning is how hard the engines are working, from 0
  function pose(group, burning) {
    const { parts, key } = group.userData, has = levels(), wanted = chosen.name + Object.values(has).join();
    if (key !== wanted) {
      group.userData.key = wanted;
      const builder = new Models3D.Builder(), kit = kitFor(builder);
      chosen.hull(kit, PLAYER);
      bolt(kit, chosen, has);
      for (const name of ['hull', 'missile', 'windows', 'gauge']) parts[name].geometry.dispose();
      Object.assign(parts.hull, { geometry: builder.build() });
      Object.assign(parts.missile, { geometry: missileOf(chosen, has.cruiseMissile) });
      Object.assign(parts.windows, { geometry: windowsOf(chosen) });
      Object.assign(parts.gauge, { geometry: gaugeOf(chosen) });
      for (const flame of [...parts.flames.children]) { parts.flames.remove(flame); flame.geometry.dispose(); flame.material.dispose(); }
      parts.flames.add(...flamesOf(chosen, has));
      group.traverse(part => { part.frustumCulled = false; if (layer) part.layers.enable(layer); });
    }
    const left = clamp((energy || 0) / maxEnergy, 0, 1), low = energy < lowEnergy;
    const full = parts.gauge.geometry.attributes.position.count, lit = Math.ceil(left * CELLS);
    parts.gauge.geometry.setDrawRange(full / CELLS * (CELLS - lit), full / CELLS * lit);
    parts.gauge.material.color.set(low ? (gameFrame % 30 < 15 ? '#ff3a1c' : '#5a1a10') : '#a8d08a');
    parts.missile.visible = !(activeMissile && activeMissile.active) && GameTimer.now - Missile.lastLaunchTime >= Missile.cooldownTime;
    parts.flames.visible = burning > 0;
    parts.flames.children.forEach((flame, i) => flame.scale.set(burning * (0.85 + 0.3 * hash(gameFrame + Math.floor(i / 3) * 7)), 1, 1));
  }

  // --- Wingmen and wrecks, in the form of the table in objects3d.js ---
  const WRECK = '#4d4a4a';
  const typesFor = design => {
    const only = list => () => (design === chosen ? list() : []);
    const windowColor = e => (e.currentTarget ? '#e0442c' : e.state === 'bomb' ? '#5a82b0' : '#9fc4c0');
    return [
      { parts: () => bare(design, ESCORT, windowColor), list: only(() => Wingman.wingmen.filter(w => w.isActive)), scale: 1.4, place: (o, w) => Objects3D.face(o, w.angle), front: true },
      {
        parts: () => bare(design, PLAYER, windowColor), list: only(() => RuinedShip.ruinedShips), scale: 1.45, paint: (wreck, part) => (part.glow ? '#14110f' : WRECK),
        place: (o, wreck) => { Objects3D.face(o, wreck.angle + 0.35); o.position.y -= 3; } // Nose down, and sunk in a little
      }
    ];
  };

  return {
    build, make, pose, next, SCALE,
    types: DESIGNS.flatMap(typesFor),
    escort: () => bare(chosen, ESCORT, () => '#9fc4c0'),
    get name() { return chosen.name; },
    get names() { return DESIGNS.map(({ name }) => name); }
  };
})();
