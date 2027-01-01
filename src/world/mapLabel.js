// Names of places, shown at the bottom of the screen
class MapLabel {
  // Static collection of labels
  static labels = [];
  static MAX_TERRAIN_LABELS_PER_TYPE = 3;
  static MAX_CLUSTER_LABELS = 6;
  static MAX_FAUNA_LABELS = 6;
  static DETECTION_RADIUS_X = 300; // for de-duplication and proximity
  static SCAN_INTERVAL_MS = 15000; // periodic scan
  static scanTimerKey = 'mapLabelsScan';
  static cameraShakeY = 0; // Set when the game is drawn, as labels shake with the ground
  static TEXT_SIZE = 14;
  static GAP = 26; // Least space between two names
  static FADE_STEPS = 24; // How long a name takes to appear or go
  static shown = new Map(); // For drawing only: how visible each label is, and whether it hangs above its place
  static drawnAt = 0; // The step they were last drawn at

  constructor(pos, type, name) {
    this.pos = pos.copy();
    this.type = type; // 'base' | 'landmark' | 'peak' | 'valley' | 'cluster' | 'fauna'
    this.name = name || MapLabel.generateName(pos.x, type);
    MapLabel.labels.push(this);
    this.textWidth = null; // Measured when first drawn
  }

  static reset() {
    MapLabel.labels = [];
    MapLabel.shown.clear();
    GameTimer.clearTimer(MapLabel.scanTimerKey);
  }

  static initialize() {
    if (!GameTimer.exists(MapLabel.scanTimerKey)) {
      GameTimer.create(MapLabel.scanTimerKey, () => MapLabel.scanWorld(), MapLabel.SCAN_INTERVAL_MS, true);
    }
    MapLabel.scanWorld();
  }

  // Deterministic name generator (uses featureNames JSON if available)
  static generateName(x, type) {
    // Fallback seed lists if JSON isn't loaded yet
    const fallback = {
      adjectivesHigh: ['Towering', 'Lofty', 'Soaring', 'Elevated', 'Rising', 'Crowned', 'Summit', 'Apex'],
      adjectivesLow: ['Sunken', 'Deep', 'Plunging', 'Hollow', 'Subterranean', 'Abyssal', 'Buried', 'Descending'],
      terrainHigh: ['Peak', 'Ridge', 'Spire', 'Crest', 'Crown', 'Summit', 'Pinnacle', 'Height'],
      terrainLow: ['Basin', 'Hollow', 'Trench', 'Vale', 'Valley', 'Trough', 'Chasm', 'Abyss', 'Depth'],
      adjectivesNeutral: ['Craggy', 'Vast', 'Silent', 'Stormy', 'Frozen', 'Shifting', 'Shattered', 'Blue', 'Hidden', 'Luminous'],
      bio: ['Grove', 'Thicket', 'Bloom', 'Nest', 'Warren'],
      fauna: ['Huntgrounds', 'Feeding Grounds', 'Warren', 'Hatch'],
      base: ['Forward Base', 'Outpost One', 'Pioneer Site', 'Founders Base'],
      templates: ['{adjective} {terrain}']
    };

    // Pull from loaded JSON if available
    const pools = typeof featureNames === 'object' && featureNames ? featureNames : null;
    const h = MapLabel._hash(`${Math.floor(x)}|${type}`);

    // Helper to pick deterministically from array using an offset
    const pick = (arr, off = 0) => {
      if (!arr || !arr.length) return '';
      return arr[Math.abs(h + off) % arr.length];
    };

    // Build context pools per type
    let adjectivePool, terrainPool, bioPool, techPool, anomalyPool, mythicPool, colorMatPool, templates;
    let adjectiveHighPool, adjectiveLowPool, terrainHighPool, terrainLowPool;

    if (pools) {
      // Use explicit high/low word lists from JSON
      adjectiveHighPool = pools.adjectivesHigh || fallback.adjectivesHigh;
      adjectiveLowPool = pools.adjectivesLow || fallback.adjectivesLow;
      terrainHighPool = pools.terrainNounsHigh || fallback.terrainHigh;
      terrainLowPool = pools.terrainNounsLow || fallback.terrainLow;

      adjectivePool = [
        ...(pools.adjectivesEnvironmental || []),
        ...(pools.adjectivesEnergetic || []),
        ...(pools.adjectivesEmotive || [])
      ];
      terrainPool = pools.terrainNouns || [];
      bioPool = pools.bioNouns || [];
      techPool = pools.techNouns || [];
      anomalyPool = pools.anomalyNouns || [];
      mythicPool = pools.mythicSeeds || [];
      colorMatPool = pools.colorsMaterials || [];
      templates = pools.templates || fallback.templates;
    } else {
      adjectiveHighPool = fallback.adjectivesHigh;
      adjectiveLowPool = fallback.adjectivesLow;
      terrainHighPool = fallback.terrainHigh;
      terrainLowPool = fallback.terrainLow;
      adjectivePool = fallback.adjectivesNeutral;
      terrainPool = [...fallback.terrainHigh, ...fallback.terrainLow];
      bioPool = fallback.bio;
      techPool = fallback.base;
      anomalyPool = ['Anomaly', 'Rift', 'Gate'];
      mythicPool = ['Warden', 'Pioneer', 'Sovereign'];
      colorMatPool = ['Cobalt', 'Basalt', 'Obsidian'];
      templates = fallback.templates;
    }

    // Select a template based on type
    let template;
    switch (type) {
      case 'peak':
        template = '{adjectiveHigh} {terrainHigh}';
        break;
      case 'valley':
        template = '{adjectiveLow} {terrainLow}';
        break;
      case 'cluster':
        template = '{bio} {terrain}';
        break;
      case 'fauna':
        template = '{bio} {terrain}';
        break;
      case 'base':
        // Prefer a curated human military name if provided, else narrative + tech fallback
        if (pools && Array.isArray(pools.humanMilitaryNames) && pools.humanMilitaryNames.length) {
          return pick(pools.humanMilitaryNames, 11);
        }
        if (pools) {
          const nar = pick(pools.narrativeNouns || [], 5);
          const tech = pick(techPool, 7);
          return nar ? `${nar} ${tech}` : tech;
        }
        return pick(fallback.base, 7);
      default:
        template = LANDMARKS[type] ? `{mythic} ${pick(LANDMARKS[type].nouns, 9)}` : pick(templates, 3);
    }

    // Populate template deterministically
    const mapping = {
      '{adjective}': pick(adjectivePool, 1),
      '{terrain}': pick(terrainPool, 2),
      '{adjectiveHigh}': pick(adjectiveHighPool, 13),
      '{adjectiveLow}': pick(adjectiveLowPool, 14),
      '{terrainHigh}': pick(terrainHighPool, 15),
      '{terrainLow}': pick(terrainLowPool, 16),
      '{bio}': pick(bioPool, 3),
      '{phenomenon}': pick((pools && pools.weatherNouns) || ['Storm', 'Vortex', 'Gale'], 4),
      '{anomaly}': pick(anomalyPool, 5),
      '{narrative}': pick((pools && pools.narrativeNouns) || ['Pioneer', 'Sentinel', 'Founder'], 6),
      '{mythic}': pick(mythicPool, 7),
      '{colorMaterial}': pick(colorMatPool, 8)
    };

    let result = template;
    for (const key in mapping) {
      result = result.replace(key, mapping[key]);
    }
    return result.trim().replace(/\s+/g, ' ');
  }

  static _hash(str) {
    let h = 2166136261 >>> 0; // FNV-1a 32-bit
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // Primary world scan: bases, terrain features, plant clusters, fauna clusters
  static scanWorld() {
    // Cleanup: remove labels for bases that no longer exist
    const baseNames = new Set(MoonBase.moonBases.map(b => b.name));
    MapLabel.labels = MapLabel.labels.filter(l => {
      if (l.type === 'base' && !baseNames.has(l.name)) {
        return false; // remove this label
      }
      return true; // keep this label
    });

    // 1) Bases: ensure each base has a label with its unique name
    if (MoonBase.moonBases.length > 0) {
      for (const base of MoonBase.moonBases) {
        const p = createVector(base.pos.x, getCachedSurfaceYAtX(base.pos.x) - 10);
        if (!MapLabel._hasNearbyOfType(p, 'base', 80)) {
          new MapLabel(p, 'base', base.name || MoonBase.generateNameForBase(base.pos.x, base.id || 1));
        }
      }
    }

    // 2) Landmarks, then other peaks and valleys - limit per type
    for (const { x, kind } of landmarks) {
      const p = createVector(x, topAt(x));
      if (!MapLabel._hasNearbyOfType(p, 'landmark', 100)) new MapLabel(p, 'landmark', MapLabel.generateName(x, kind));
    }
    MapLabel._scanTerrainFeatures();

    // 3) Alien plant clusters -> label at cluster center (cap total)
    let clusterCount = MapLabel._countType('cluster');
    for (const c of AlienPlant.clusterCenters) {
      if (clusterCount >= MapLabel.MAX_CLUSTER_LABELS) break;
      const p = createVector(c.x, getCachedSurfaceYAtX(c.x) - 10);
      if (!MapLabel._hasNearbyOfType(p, 'cluster', 120)) {
        new MapLabel(p, 'cluster');
        clusterCount++;
      }
    }

    // 4) Alien fauna clusters (aliens grouped by x bins) - cap total
    if (Alien.aliens.length >= 6) {
      const binSize = 200;
      const bins = new Map();
      for (const a of Alien.aliens) {
        const key = Math.floor(a.pos.x / binSize) * binSize;
        const arr = bins.get(key) || [];
        arr.push(a);
        bins.set(key, arr);
      }
      let faunaCount = MapLabel._countType('fauna');
      for (const arr of bins.values()) {
        if (faunaCount >= MapLabel.MAX_FAUNA_LABELS) break;
        if (arr.length >= 6) {
          const avgX = arr.reduce((s, a) => s + a.pos.x, 0) / arr.length;
          const avgY = arr.reduce((s, a) => s + a.pos.y, 0) / arr.length;
          const pos = createVector(avgX, Math.min(avgY, getCachedSurfaceYAtX(avgX) - 10));
          if (!MapLabel._hasNearbyOfType(pos, 'fauna', 150)) {
            new MapLabel(pos, 'fauna');
            faunaCount++;
          }
        }
      }
    }
  }

  static _scanTerrainFeatures() {
    const peakCount = MapLabel._countType('peak'),
      valleyCount = MapLabel._countType('valley');
    if (peakCount >= MapLabel.MAX_TERRAIN_LABELS_PER_TYPE && valleyCount >= MapLabel.MAX_TERRAIN_LABELS_PER_TYPE) return;

    const reach = Math.round(250 / surfaceStep()),
      far = Math.round(reach / 2);
    for (let i = 0; i < moonSurface.length - 1; i++) {
      const { x, y } = moonSurface[i],
        before = surfacePoint(i - far).y,
        after = surfacePoint(i + far).y;
      const way = Math.min(before, after) > y + 30 ? 1 : Math.max(before, after) < y - 30 ? -1 : 0; // 1 for a peak, -1 for a valley
      if (!way || landmarkAt(x)) continue;
      let furthest = true; // Nothing nearby is higher, or lower
      for (let k = -reach; k <= reach && furthest; k++) furthest = (surfacePoint(i + k).y - y) * way >= 0;
      if (!furthest) continue;

      const type = way > 0 ? 'peak' : 'valley',
        pos = createVector(x, y);
      if (MapLabel._countType(type) >= MapLabel.MAX_TERRAIN_LABELS_PER_TYPE || MapLabel._hasNearbyOfType(pos, type, 200)) continue;
      new MapLabel(pos, type);
    }
  }

  static _countType(type) {
    return MapLabel.labels.reduce((c, l) => c + (l.type === type ? 1 : 0), 0);
  }

  static _wrapDx(ax, bx) {
    return Math.abs(wrapDx(ax - bx));
  }

  static _hasNearbyOfType(pos, type, radiusX) {
    const r = radiusX || MapLabel.DETECTION_RADIUS_X;
    for (const l of MapLabel.labels) {
      if (l.type !== type) continue;
      const dx = MapLabel._wrapDx(l.pos.x, pos.x);
      if (dx < r) return true;
    }
    return false;
  }

  // Draws the names along the bottom of the screen, each under its place. They move exactly as the ground does, never
  // rounded to whole pixels or held back at the edge of the screen, and fade in and out. Anything else makes them jitter
  static drawBottomOverlay() {
    const { shown } = MapLabel, steps = gameFrame - MapLabel.drawnAt;
    const fade = steps < 0 || steps > 60 ? 1 : steps / MapLabel.FADE_STEPS; // All at once if they have not been drawn lately
    MapLabel.drawnAt = gameFrame;

    push();
    textAlign(CENTER, BOTTOM);
    textSize(MapLabel.TEXT_SIZE);
    const chosen = new Set(MapLabel.choose());
    for (const label of shown.keys()) if (!MapLabel.labels.includes(label)) shown.delete(label);
    for (const label of MapLabel.labels) {
      const look = shown.get(label) || { alpha: 0, lift: null };
      look.alpha = constrain(look.alpha + (chosen.has(label) ? fade : -fade), 0, 1);
      if (!look.alpha) {
        shown.delete(label);
        continue;
      }
      shown.set(label, look);
      const spot = MapLabel.spotOf(label), lift = spot.above ? 1 : 0;
      look.lift = look.lift === null ? lift : constrain(look.lift + Math.sign(lift - look.lift) * fade, 0, 1);
      fill(255, 255 * look.alpha);
      text(label.name, spot.x, lerp(height - 18, spot.aboveY, smoothly(look.lift)));
    }
    pop();
  }

  // Where a label belongs on screen. Where the ground is too low to write on, the name goes above it, except for bases
  static spotOf(label) {
    const { x, y } = screenSpot({ x: label.pos.x, y: topAt(label.pos.x) }), look = MapLabel.shown.get(label);
    const room = look && look.lift > 0 ? 70 : 50; // Once above, it stays there until there is plenty of room
    return { x, above: label.type !== 'base' && y > height - room, aboveY: constrain(y - 22, 16, height - 46) + MapLabel.cameraShakeY };
  }

  // The labels to show: bases first, then landmarks, then the rest, leaving out any that would overlap one chosen before.
  // Those already on screen go before others of their kind, so that two names never take turns
  static choose() {
    const rank = label => ['base', 'landmark'].indexOf(label.type) + 1 || 3;
    const near = [];
    for (const label of MapLabel.labels) {
      const { x } = MapLabel.spotOf(label);
      label.textWidth = label.textWidth || textWidth(label.name);
      if (Math.abs(x - width / 2) < (width + label.textWidth) / 2) near.push({ label, x, half: label.textWidth / 2, rank: rank(label) + (MapLabel.shown.has(label) ? 0 : 0.5) });
    }
    near.sort((a, b) => a.rank - b.rank || a.label.pos.x - b.label.pos.x);
    const placed = [];
    for (const one of near) {
      if (placed.every(other => Math.abs(one.x - other.x) > one.half + other.half + MapLabel.GAP)) placed.push(one);
    }
    return placed.map(({ label }) => label);
  }
}
