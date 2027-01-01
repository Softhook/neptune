// The big features of the landscape. Every world has a sea and a few of the others, in a different order.
//
// `landmarks` says where they are. It is used when the ground is made, and afterwards for names,
// colours and smoke. The ground itself is only ever moonSurface, which bombs and quakes change as usual.

// Each kind has:
//   reach  how far it stretches to either side
//   nouns  what it is called
//   shape  its height at a place, given how far across it is, from -1 to 1, and the height of the land it lies in.
//          Heights are like everything else in the game: smaller is higher. It should come close to the land
//          towards its edges, so that it grows out of it or is cut into it
const LANDMARKS = {
  // See sea.js for the water
  sea: {
    reach: 700,
    nouns: ['Sea', 'Gulf', 'Ocean'],
    shape: across => {
      const away = Math.abs(across),
        bed = 915 + 10 * Math.sin(across * 11);
      if (away < 0.78) return lerp(bed, SEA_LEVEL + 32, smoothly(constrain((away - 0.42) / 0.36, 0, 1)));
      return lerp(SEA_LEVEL + 32, SEA_SHORE, (away - 0.78) / 0.22);
    }
  },
  // A canyon cut through a swelling of the land, with benches down its walls
  rift: {
    reach: 580,
    nouns: ['Rift', 'Canyon', 'Chasm'],
    shape: (across, land) => {
      const away = Math.abs(across),
        brink = land - 75 * easeOut(away),
        wall = constrain(map(away, 0.1, 0.46, 0, 1), 0, 1) * 3,
        bench = Math.floor(wall);
      return lerp(888, brink, (bench + smoothly(constrain((wall - bench) * 1.7 - 0.35, 0, 1))) / 3);
    }
  },
  // Where something huge came down. The middle sprang back up
  impact: {
    reach: 560,
    nouns: ['Crater', 'Impact Basin'],
    shape: (across, land) => {
      const away = Math.abs(across),
        bowl = 1 - smoothly(constrain((away - 0.22) / 0.34, 0, 1)),
        rim = Math.exp(-(((away - 0.58) / (away < 0.58 ? 0.09 : 0.19)) ** 2));
      return land + Math.min(135, 875 - land) * bowl - 62 * rim - 55 * Math.exp(-((away / 0.09) ** 2));
    }
  },
  // Flat-topped hills, all that is left of a higher plain
  mesas: {
    reach: 640,
    nouns: ['Mesas', 'Tablelands', 'Buttes'],
    shape: (across, land) => {
      const tops = [
        { middle: 0, half: 0.27, high: 235 }, // Big enough to dig caves in
        { middle: 0.56, half: 0.09, high: 100 }
      ];
      return land - tops.reduce((highest, { middle, half, high }) => {
        const out = Math.max(0, Math.abs(across - middle) - half);
        return Math.max(highest, high * (0.55 * (1 - smoothly(Math.min(1, out / 0.1))) + 0.45 * easeOut(Math.min(1, out / 0.36))));
      }, 0);
    }
  },
  // It still smokes
  volcano: {
    reach: 620,
    nouns: ['Caldera', 'Volcano', 'Forge'],
    shape: (across, land) => {
      const away = Math.abs(across),
        cone = land - (land - 460) * Math.exp(-away / 0.3) * easeOut(away) * 1.25;
      return Math.max(cone, 482 + 26 * (1 - smoothly(Math.min(1, away / 0.07))));
    }
  },
  // Blown from the left: a long slope up each dune, and a short one down
  dunes: {
    reach: 560,
    nouns: ['Dunes', 'Sands', 'Drifts'],
    shape: (across, land) => {
      const along = (across + 1) * 2.9 + 0.2 * Math.sin(across * 9),
        part = along % 1,
        size = (26 + 34 * Math.abs(Math.sin(Math.floor(along) * 2.3 + 1))) * easeOut(Math.abs(across) ** 2);
      return land + 12 - size * (part < 0.68 ? smoothly(part / 0.68) : 1 - smoothly((part - 0.68) / 0.32));
    }
  },
  // The ground broke here, and one side went up
  scarp: {
    reach: 640,
    nouns: ['Scarp', 'Cliffs', 'Escarpment'],
    shape: (across, land) => {
      const foot = -0.44, top = -0.3;
      if (across < foot) return land + 45 * smoothly((across + 1) / (foot + 1));
      if (across < top) return lerp(land + 45, land - 200, smoothly((across - foot) / (top - foot)));
      return land - 200 * (1 - smoothly((across - top) / (1 - top)));
    }
  },
  // Low terraces of minerals around vents
  geysers: {
    reach: 400,
    nouns: ['Geysers', 'Springs', 'Vents'],
    shape: (across, land) => {
      const rise = easeOut(Math.abs(across)) * 4, terrace = Math.floor(rise);
      const vents = GEYSER_VENTS.reduce((sum, vent) => sum + 16 * Math.exp(-(((across - vent) / 0.05) ** 2)), 0);
      return land - 13 * (terrace + smoothly(constrain((rise - terrace) * 2 - 0.5, 0, 1))) - vents;
    }
  }
};
const GEYSER_VENTS = [-0.38, 0.05, 0.42]; // How far across they are
const ROUGHNESS = { sea: 0.4, dunes: 0.1, geysers: 0.35, mesas: 0.6, rift: 0.7 }; // Of the rock, compared with elsewhere
const LEVEL = { dunes: 0.6 }; // How much less the ground in front falls away than elsewhere
const CLIFFS = { rift: 1.9, mesas: 1.9, scarp: 1.8 }; // How steep the rock can stand. Elsewhere it is less

// From 1 in the middle to 0 at the edge, where it arrives level
const easeOut = away => 1 - smoothly(constrain(away, 0, 1));

// Places the sea and as many of the others as fit, with a random stretch of ordinary country after each
function placeLandmarks() {
  landmarks = [];
  const others = Object.keys(LANDMARKS).filter(kind => kind !== 'sea');
  const shuffle = list => {
    for (let i = list.length - 1; i > 0; i--) {
      const k = floor(random(i + 1));
      [list[i], list[k]] = [list[k], list[i]];
    }
    return list;
  };
  let room = worldWidth * 0.78;
  const chosen = shuffle(['sea', 'mesas', ...shuffle(others.filter(kind => kind !== 'mesas'))].filter(kind => {
    const fits = room >= LANDMARKS[kind].reach * 2;
    if (fits) room -= LANDMARKS[kind].reach * 2;
    return fits;
  }));
  const spare = worldWidth - chosen.reduce((sum, kind) => sum + LANDMARKS[kind].reach * 2, 0),
    shares = chosen.map(() => random(0.5, 1.5)),
    total = shares.reduce((sum, share) => sum + share, 0);
  let x = random(worldWidth);
  chosen.forEach((kind, i) => {
    const { reach } = LANDMARKS[kind];
    landmarks.push({ kind, x: longitude(x + reach), reach });
    x += reach * 2 + (spare * shares[i]) / total;
  });
}

// The landmark that x is in and how far across it is, from -1 to 1, or null in ordinary country
function landmarkAt(x) {
  for (const landmark of landmarks) {
    const across = wrapDx(x - landmark.x) / landmark.reach;
    if (Math.abs(across) < 1) return { ...landmark, across };
  }
  return null;
}

// How much of a landmark there is at a place, fading to nothing at its edges
const landmarkStrength = across => smoothly(constrain((1 - Math.abs(across)) / 0.3, 0, 1));

// From 0 to 1 near a landmark. The country around one is calmer, so that they don't crowd each other
const calmness = x => landmarks.reduce((most, { x: middle, reach }) => Math.max(most, smoothly(constrain((reach + 260 - Math.abs(wrapDx(x - middle))) / 300, 0, 1))), 0);

// The same for the sea alone, whose shores are low
const nearSea = x => landmarks.reduce((most, { kind, x: middle, reach }) => (kind === 'sea' ? Math.max(most, smoothly(constrain((reach + 350 - Math.abs(wrapDx(x - middle))) / 350, 0, 1))) : most), 0);
