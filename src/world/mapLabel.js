// Names of places, shown at the bottom of the screen
class MapLabel {
  // Static collection of labels
  static labels = [];
  static MAX_TERRAIN_LABELS_PER_TYPE = 3;
  static MAX_CLUSTER_LABELS = 6;
  static MAX_FAUNA_LABELS = 6;
  static MAX_ABOVE_LABELS = 6;
  static DETECTION_RADIUS_X = 300; // for de-duplication and proximity
  static SCAN_INTERVAL_MS = 15000; // periodic scan
  static scanTimerKey = 'mapLabelsScan';
  static cameraShakeY = 0; // Set when the game is drawn, as labels shake with the ground
  static _tmpBottom = [];
  static _tmpAbove = [];
  static _lastTextSize = 14;
  static _labelsVersion = 0;
  static _layoutCache = {
    camOffset: null,
    moved: false,
    width: null,
    height: null,
    labelsVersion: -1,
    textSize: 14,
    placedBottom: [],
    placedAbove: []
  };

  constructor(pos, type, name) {
    this.pos = pos.copy();
    this.type = type; // 'base' | 'peak' | 'valley' | 'cluster' | 'fauna'
    this.name = name || MapLabel.generateName(pos.x, type);
    MapLabel.labels.push(this);
    // Cached metrics for overlay drawing
    this._textWidth = null; // measured at MapLabel._lastTextSize
    this._boxWidth = null; // includes padding
    MapLabel._labelsVersion++;
  }

  static reset() {
    MapLabel.labels = [];
    MapLabel._labelsVersion = 0;
    MapLabel._layoutCache.placedBottom.length = 0;
    MapLabel._layoutCache.placedAbove.length = 0;
    MapLabel._layoutCache.labelsVersion = -1;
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
        template = pick(templates, 3);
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
        MapLabel._labelsVersion++;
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

    // 2) Terrain features (peaks/valleys) - limit per type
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
    let peakCount = MapLabel._countType('peak');
    let valleyCount = MapLabel._countType('valley');
    if (peakCount >= MapLabel.MAX_TERRAIN_LABELS_PER_TYPE && valleyCount >= MapLabel.MAX_TERRAIN_LABELS_PER_TYPE) return;

    const step = 30; // index step across moonSurface (points are ~10px apart)
    const win = 5; // window size left/right
    for (let i = win; i < moonSurface.length - win; i += step) {
      const y = moonSurface[i].y;
      let isPeak = true;
      let isValley = true;
      for (let w = 1; w <= win; w++) {
        // Peak: center y must be less than neighbors (higher elevation visually)
        if (moonSurface[i - w].y <= y || moonSurface[i + w].y <= y) isPeak = false;
        // Valley: center y must be greater than neighbors (lower visually)
        if (moonSurface[i - w].y >= y || moonSurface[i + w].y >= y) isValley = false;
        if (!isPeak && !isValley) break;
      }
      if (isPeak && peakCount < MapLabel.MAX_TERRAIN_LABELS_PER_TYPE) {
        const pos = moonSurface[i].copy();
        if (!MapLabel._hasNearbyOfType(pos, 'peak', 200)) {
          new MapLabel(pos, 'peak');
          peakCount++;
        }
      }
      if (isValley && valleyCount < MapLabel.MAX_TERRAIN_LABELS_PER_TYPE) {
        const pos = moonSurface[i].copy();
        if (!MapLabel._hasNearbyOfType(pos, 'valley', 200)) {
          new MapLabel(pos, 'valley');
          valleyCount++;
        }
      }
    }
  }

  static _countType(type) {
    return MapLabel.labels.reduce((c, l) => c + (l.type === type ? 1 : 0), 0);
  }

  static _wrapDx(ax, bx) {
    return Math.abs(wrapDx(ax - bx));
  }

  // Helper to clamp label bounds within screen with edge padding
  static _clampBounds(x, w, screenWidth, edgePad = 4) {
    let left = Math.round(x - w / 2);
    let right = Math.round(x + w / 2);
    if (left < edgePad) {
      right += edgePad - left;
      left = edgePad;
    }
    if (right > screenWidth - edgePad) {
      left -= right - (screenWidth - edgePad);
      right = screenWidth - edgePad;
    }
    // Ensure left doesn't go negative after double-clamping (when label is too wide)
    if (left < edgePad) left = edgePad;
    return { left, right, center: Math.round((left + right) / 2) };
  }

  // Check if bounds overlap with any placed labels
  static _checkOverlap(left, right, placedLabels, gap = 6) {
    for (let i = 0; i < placedLabels.length; i++) {
      const p = placedLabels[i];
      if (!(right + gap < p.left || left - gap > p.right)) return true;
    }
    return false;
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

  // Draw labels projected to the bottom of the screen, centered under their feature X
  static drawBottomOverlay() {
    if (!MapLabel.labels.length) return;
    // Ensure cached layout exists and is current
    MapLabel._ensureLayout();

    push();
    textAlign(CENTER, BOTTOM);
    textSize(MapLabel._lastTextSize);
    fill(255);

    const baselineY = height - 18;
    // Draw bottom labels
    const placedBottom = MapLabel._layoutCache.placedBottom;
    for (let i = 0; i < placedBottom.length; i++) {
      const p = placedBottom[i];
      text(p.text, p.center, baselineY);
    }

    // Draw above-feature labels, adding current camera shake Y to cached baseY
    const placedAbove = MapLabel._layoutCache.placedAbove;
    const cameraShakeY = MapLabel.cameraShakeY;
    for (let i = 0; i < placedAbove.length; i++) {
      const p = placedAbove[i];
      text(p.text, p.center, p.baseY + cameraShakeY);
    }

    pop();
  }

  static _ensureLayout() {
    const cam = cameraOffset | 0; // integer snap for stability
    const w = width | 0,
      h = height | 0;
    const moved = Scene3D.active && Camera3D.active; // The 3D camera has moved in, and may still be moving
    const needRecalc =
      moved ||
      MapLabel._layoutCache.moved ||
      MapLabel._layoutCache.camOffset !== cam ||
      MapLabel._layoutCache.width !== w ||
      MapLabel._layoutCache.height !== h ||
      MapLabel._layoutCache.labelsVersion !== MapLabel._labelsVersion ||
      MapLabel._layoutCache.textSize !== MapLabel._lastTextSize;
    if (!needRecalc) return;
    MapLabel._layoutCache.moved = moved;
    MapLabel._layoutCache.camOffset = cam;
    MapLabel._layoutCache.width = w;
    MapLabel._layoutCache.height = h;
    MapLabel._layoutCache.labelsVersion = MapLabel._labelsVersion;

    // Recompute placement (this will invalidate per-label widths if text size changed)
    MapLabel._computeLayout();
    MapLabel._layoutCache.textSize = MapLabel._lastTextSize;
  }

  static _computeLayout() {
    // Reuse scratch arrays
    const bottomCandidates = MapLabel._tmpBottom;
    bottomCandidates.length = 0;
    const aboveCandidates = MapLabel._tmpAbove;
    aboveCandidates.length = 0;
    const padX = 10;
    const bottomThreshold = 50; // if feature is within this many px of bottom, draw above feature

    // Text settings and width cache invalidation if size changed
    const textSz = MapLabel._lastTextSize;
    const prevTextSize = MapLabel._layoutCache.textSize;
    textSize(textSz);
    if (prevTextSize !== textSz) {
      for (let i = 0; i < MapLabel.labels.length; i++) {
        MapLabel.labels[i]._textWidth = null;
        MapLabel.labels[i]._boxWidth = null;
      }
    }

    // Collect candidates (classify using surface Y without shake to avoid jitter)
    for (let i = 0; i < MapLabel.labels.length; i++) {
      const l = MapLabel.labels[i];
      const { x: screenX, y: surfY } = screenSpot({ x: l.pos.x, y: getCachedSurfaceYAtX(l.pos.x) });
      if (screenX < 0 || screenX > width) continue;

      if (l._textWidth == null) {
        l._textWidth = Math.max(1, textWidth(l.name));
        l._boxWidth = Math.max(40, l._textWidth + padX * 2);
      }
      const w = l._boxWidth;
      const data = { x: screenX, w, text: l.name, type: l.type, surfY };
      // Base labels must always be at the bottom overlay (never above-feature)
      if (l.type === 'base') {
        bottomCandidates.push(data);
      } else if (surfY > height - bottomThreshold) {
        aboveCandidates.push(data);
      } else {
        bottomCandidates.push(data);
      }
    }

    // Sort left-to-right. We'll place base labels first to give them priority.
    bottomCandidates.sort((a, b) => a.x - b.x);
    aboveCandidates.sort((a, b) => a.x - b.x);

    // Bottom row placement - partition bases vs non-bases in single pass
    const placedBottom = MapLabel._layoutCache.placedBottom;
    placedBottom.length = 0;
    const gap = 6;
    const maxBottom = 10;
    // Single-pass partition: bases first, then others
    const orderedBottom = [];
    for (let i = 0; i < bottomCandidates.length; i++) {
      if (bottomCandidates[i].type === 'base') orderedBottom.push(bottomCandidates[i]);
    }
    for (let i = 0; i < bottomCandidates.length; i++) {
      if (bottomCandidates[i].type !== 'base') orderedBottom.push(bottomCandidates[i]);
    }
    for (let i = 0; i < orderedBottom.length; i++) {
      if (placedBottom.length >= maxBottom) break;
      const c = orderedBottom[i];
      const bounds = MapLabel._clampBounds(c.x, c.w, width);
      if (MapLabel._checkOverlap(bounds.left, bounds.right, placedBottom, gap)) continue;
      placedBottom.push({ left: bounds.left, right: bounds.right, center: bounds.center, text: c.text });
    }

    // Above-feature placement (cap count). Avoid overlap with already placed bottom labels and enforce vertical separation.
    const placedAbove = MapLabel._layoutCache.placedAbove;
    placedAbove.length = 0;
    const baselineY = height - 18;
    const minVerticalSeparation = 28; // px above bottom baseline to avoid near-overlap
    for (let i = 0; i < aboveCandidates.length; i++) {
      if (placedAbove.length >= MapLabel.MAX_ABOVE_LABELS) break;
      const c = aboveCandidates[i];
      const tw = Math.max(1, c.w - padX * 2);
      const bounds = MapLabel._clampBounds(c.x, tw, width);
      // Check overlap with both above and bottom labels
      if (
        MapLabel._checkOverlap(bounds.left, bounds.right, placedAbove, gap) ||
        MapLabel._checkOverlap(bounds.left, bounds.right, placedBottom, gap)
      ) {
        continue;
      }
      // Clamp Y so it sits clearly above the bottom baseline
      const unclampedY = Math.round(c.surfY - 22);
      const baseY = Math.max(16, Math.min(unclampedY, baselineY - minVerticalSeparation));
      placedAbove.push({ left: bounds.left, right: bounds.right, center: bounds.center, text: c.text, baseY });
    }
  }
}
