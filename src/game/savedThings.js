// How each kind of thing in the world is written to a saved game, and made again from it.
//
// make is given the saved details and returns a new one. After that, each of its fields is copied across,
// unless the save has no such field because it is from before the field existed. Vectors are saved as
// { x, y } and colours as [red, green, blue, alpha].
const SAVED_KINDS = {
  ship: {
    make: d => new Ship(d.pos, d.vel, d.size),
    fields: 'angle bulletSpeed isLanded hasParachute parachuteDeployed hasGrabbedPod isThrusting isMainShip isZapped zapTimer'
  },
  astronaut: {
    make: d => new Astronaut(d.pos, d.size),
    fields: 'vel hasGrabbedPod isInShip facing targetAngle isJumping jumpCooldown'
  },
  pod: { make: d => new Pod(d.pos, d.size), fields: 'pickedUpByShip pickedUpByAlien pickedUpByAstronaut' },
  missile: { make: d => new Missile(d.pos, d.size), fields: 'vel active fuel explosionRadius damage' },
  drone: { make: d => new Drone(d.pos, d.vel, d.size), fields: 'active bombTimer burstDefenseCooldown' },
  bomb: {
    make: d => new Bomb(d.pos, d.vel, d.size),
    fields: 'explosionRadius bombDamage craterDepth craterWidth'
  },
  wingman: {
    make: d => new Wingman(d.pos, d.vel, d.size),
    fields: 'angle health maxHealth isActive state attackRange defendRange shootCooldown bombCooldown maxSpeed wingmanIndex'
  },

  moonBase: {
    make: d => {
      if (d.id) MoonBase.lastId = d.id - 1; // Its timers, and the mission to build bases, know it by this
      return new MoonBase(d.width, d.height, d.pos);
    },
    fields: 'id name health maxHealth healRate towerWidth radarDishRadius droneRespawnCooldown',
    save: base => ({
      balloons: saveAll('balloon', base.balloons),
      drone: base.drone && base.drone.active ? saveThing('baseDrone', base.drone) : null
    }),
    load: (base, details, d) => {
      base.balloons = loadAll('balloon', d.balloons);
      base.drone = d.drone ? loadThing('baseDrone', { ...d.drone, homeBase: base }) : null;
    }
  },
  balloon: {
    make: d => new BarrageBalloon(d.pos, d.size),
    fields: `vel anchorX tetherLength maxTetherLength maxHeight windInfluence swayAngle swaySpeed swayAmount riseSpeed isRising
      health explosionRadius`
  },
  baseDrone: {
    make: d => new BaseDrone(d.pos, d.vel, d.size, d.homeBase),
    fields: 'active bombTimer patrolAngle burstDefenseCooldown'
  },
  turret: { make: d => new Turret(d.pos), fields: 'size health angle shootCooldown maxShootCooldown range' },
  shield: { make: d => new Shield(d.pos), fields: 'radius health' },
  drillRig: { make: d => new DrillRig(d.pos), fields: 'size health isInCluster energyGenerated placementTime' },
  walker: {
    make: d => new WalkerRobot(d.pos),
    fields: 'uniqueId vel size health direction legPhase legSpeed shootCooldown rotationAngle burstDefenseCooldown'
  },

  nest: {
    make: d => new Nest(d.pos, d.size, d.color, d.attachedReedId),
    fields: 'health podsCollected isAnchoredToReed'
  },
  fortress: {
    make: d => new AlienFortress(d.pos, d.size / 2, d.color, d.attachedReedId), // Which doubles the size
    fields: 'health podsCollected isAnchoredToReed'
  },
  alien: {
    make: d => new Alien(d.pos, d.vel, d.size, d.shootingRange),
    fields: `health hasGrabbedPod speed color attackMode attackDuration defensiveMode defensiveDuration defensiveOrbitAngle
      defensiveOrbitRadius`,
    save: alien => ({ assignedNestIndex: Nest.nests.indexOf(alien.assignedNest) }),
    load: (alien, d) => (alien.assignedNest = Nest.nests[d.assignedNestIndex] || null)
  },
  hunter: {
    make: d => new Hunter(d.pos, d.vel, d.size),
    fields: 'health circlingRadius circlingSpeed circlingAngle state'
  },
  zapper: { make: d => new Zapper(d.pos, d.vel, d.size), fields: 'health zapCooldown isZapping' },
  destroyer: { make: d => new Destroyer(d.pos, d.vel, d.size), fields: 'health' },
  worm: {
    make: d => new AlienWorm(d.segments[0].pos, d.color, d.direction),
    fields: 'segments health speed'
  },
  plant: {
    make: d => new AlienPlant(d.pos, d.size, d.color, d.attachedReedId),
    fields: 'color maxSize currentSize growthRate health decayRate fullyGrown isDecaying isAnchoredToReed'
  },
  reed: {
    make: d => new WindReed(d.pos, !d.surfaceAttached, d.variant),
    fields: 'id color segments maxSegments segmentLength baseThickness phase'
  },
  queen: {
    make: d => new AlienQueen(d.pos, d.size),
    fields: 'vel health isAlive isLeaving hasDied currentBurstFrame direction',
    save: saveShape,
    load: loadShape
  },
  king: {
    make: d => new AlienKing(d.pos, d.size),
    fields: `vel health isAlive isLeaving hasDied currentBurstFrame direction phase phaseChangeTimer currentColor targetColor
      laserCooldown teleportCooldown`,
    save: saveShape,
    load: loadShape
  },

  meteor: { make: d => new Meteor(d.pos, d.vel, d.size), fields: 'explosionRadius damage' },
  diamond: { make: d => new DiamondRain(d.pos, d.vel, d.size), fields: 'color buildHeight' },
  explosion: {
    make: d => new Explosion(d.pos, d.maxSize, d.outerColor, d.innerColor),
    fields: 'currentSize lifetime'
  },
  ruinedShip: { make: d => new RuinedShip(d.pos, d.size), fields: '' },
  ruinedBase: { make: d => new RuinedBase(d.pos, d.width, d.height), fields: '' },

  strandedAstronaut: {
    make: d => new StrandedAstronaut(d.pos, d.size),
    fields: 'isRescued moveSpeed isInShip health'
  },
  artifact: {
    make: d => new Artifact(d.pos, d.size),
    fields: 'baseColor glowColor shape rotation rotationSpeed pulseSpeed pulseAmount time'
  },
  supply: { make: d => new Supply(d.pos, d.size), fields: 'isCollected' },
  alienArtifact: { make: d => new AlienArtifact(d.pos, d.size), fields: 'health rotation' }
};

// What the kinds above need in order to be made, on top of their fields
const SAVED_ALWAYS =
  'pos vel size width height maxSize color outerColor innerColor direction shootingRange attachedReedId surfaceAttached variant';

function saveThing(kind, thing) {
  if (!thing) return null;
  const { fields, save } = SAVED_KINDS[kind];
  const saved = {};
  for (const name of `${SAVED_ALWAYS} ${fields}`.split(/\s+/)) {
    if (name && thing[name] !== undefined) saved[name] = toSaved(thing[name]);
  }
  return save ? Object.assign(saved, save(thing)) : saved;
}

function loadThing(kind, saved) {
  if (!saved) return null;
  const { make, fields, load } = SAVED_KINDS[kind];
  const { homeBase, ...plain } = saved;
  const details = { ...fromSaved(plain), homeBase };
  const thing = make(details);
  for (const name of fields.split(/\s+/)) {
    if (name && details[name] !== undefined && details[name] !== null) thing[name] = details[name];
  }
  if (load) load(thing, details, saved);
  return thing;
}

const saveAll = (kind, things) => things.map(thing => saveThing(kind, thing));
const loadAll = (kind, saved) => (saved || []).map(details => loadThing(kind, details));

function toSaved(value) {
  if (value instanceof p5.Vector) return { x: value.x, y: value.y };
  if (value instanceof p5.Color) return [...value.levels];
  if (Array.isArray(value)) return value.map(toSaved);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toSaved(item)]));
  return value;
}

function fromSaved(value, name = '') {
  if (/color$/i.test(name) && value) return loadColor(value);
  if (Array.isArray(value)) return value.map(item => fromSaved(item));
  if (!value || typeof value !== 'object') return value;
  if (typeof value.x === 'number' && typeof value.y === 'number' && Object.keys(value).length === 2)
    return createVector(value.x, value.y);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fromSaved(item, key)]));
}

// Older saves also hold colours as text, or as { r, g, b }
function loadColor(saved) {
  if (Array.isArray(saved)) return color(...saved);
  return typeof saved === 'string' ? color(saved) : color(saved.r, saved.g, saved.b);
}

// The outline of a boss. Older saves hold only the positions of the queen's corners
function saveShape(boss) {
  return { corners: boss.corners.map(({ pos, vel }) => toSaved({ pos, vel })) };
}

function loadShape(boss, { corners }) {
  if (!corners || corners.length !== boss.corners.length) return;
  boss.corners.forEach((corner, i) => {
    corner.pos = corners[i].pos || corners[i];
    if (corners[i].vel) corner.vel = corners[i].vel;
  });
}
