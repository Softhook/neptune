// Saves the game in the browser, and brings it back

// The lists of things in the world: their name in the save, the kind they are, and where they live.
// Nests come before aliens, and reeds before nests, because the later ones refer to the earlier ones
const SAVED_LISTS = [
  ['windReeds', 'reed', () => WindReed.reeds],
  ['nests', 'nest', () => Nest.nests],
  ['fortresses', 'fortress', () => AlienFortress.fortresses],
  ['moonBases', 'moonBase', () => MoonBase.moonBases],
  ['turrets', 'turret', () => turrets],
  ['shields', 'shield', () => Shield.shields],
  ['drillRigs', 'drillRig', () => DrillRig.rigs],
  ['walkers', 'walker', () => WalkerRobot.walkers],
  ['wingmen', 'wingman', () => Wingman.wingmen],
  ['aliens', 'alien', () => Alien.aliens],
  ['hunters', 'hunter', () => Hunter.hunters],
  ['zappers', 'zapper', () => Zapper.zappers],
  ['destroyers', 'destroyer', () => Destroyer.destroyers],
  ['alienWorms', 'worm', () => AlienWorm.worms],
  ['alienPlants', 'plant', () => AlienPlant.plants],
  ['meteors', 'meteor', () => Meteor.meteors],
  ['diamonds', 'diamond', () => DiamondRain.diamonds],
  ['bombs', 'bomb', () => bombs],
  ['explosions', 'explosion', () => explosions],
  ['ruinedShips', 'ruinedShip', () => RuinedShip.ruinedShips]
];

// Weather that can be picked up again where it left off
const savedWeather = () => ({ methaneBlizzard, heliumBlizzard, rainbowrain, quantumStorm, eclipse, magneticStorm });

class GameStateManager {
  static STORAGE_KEY = 'neptuneGameState';
  static VERSION = '2.5';

  static hasSave() {
    return localStorage.getItem(GameStateManager.STORAGE_KEY) !== null;
  }

  static saveGame() {
    try {
      localStorage.setItem(GameStateManager.STORAGE_KEY, JSON.stringify(GameStateManager.describeGame()));
      return true;
    } catch (error) {
      console.error('Error saving game:', error);
      return false;
    }
  }

  static loadGame() {
    const text = localStorage.getItem(GameStateManager.STORAGE_KEY);
    if (!text) {
      debug.log('No saved game found');
      return false;
    }
    try {
      GameStateManager.restoreGame(JSON.parse(text));
      return true;
    } catch (error) {
      console.error('Error loading game:', error);
      resetGame();
      return false;
    }
  }

  static describeGame() {
    return {
      version: GameStateManager.VERSION,
      gameVariables: {
        energy,
        alienEnergy,
        money,
        level,
        gameMode,
        isWalking,
        windAngle,
        windForce,
        dayNightCycle,
        cameraFollowsMissile,
        cameraFollowsDrone,
        shootingStarFrequency,
        atEarth,
        earthDefenseOver: EarthDefenseMission.hasMissionOccurred,
        currentMission: MissionControl.currentMission
      },
      entities: {
        ...Object.fromEntries(SAVED_LISTS.map(([name, kind, list]) => [name, saveAll(kind, list())])),
        ship: saveThing('ship', ship),
        astronaut: {
          ...saveThing('astronaut', astronaut),
          ridingWalker: astronaut.ridingWalker && astronaut.ridingWalker.uniqueId
        },
        pod: saveThing('pod', pod),
        activeMissile: saveThing('missile', activeMissile),
        activeDrone: saveThing('drone', activeDrone),
        alienQueen: saveThing('queen', alienQueen),
        alienKing: saveThing('king', alienKing),
        mapLabels: MapLabel.labels.map(({ pos, type, name }) => ({ pos: toSaved(pos), type, name }))
      },
      world: {
        moonSurface: toSaved(moonSurface),
        landmarks: toSaved(landmarks),
        hollows: moonSurface.flatMap(({ hollows }, i) => (hollows ? [{ i, hollows }] : [])),
        cutFaces: moonSurface.flatMap(({ isCut }, i) => (isCut ? [i] : [])), // Or they would slide down after loading
        backgroundStars,
        alienPlantClusters: toSaved(AlienPlant.clusterCenters),
        ruinedBases: saveAll('ruinedBase', RuinedBase.ruinedBases),
        weather: Object.fromEntries(
          Object.entries(savedWeather())
            .filter(([, weather]) => weather.isActive)
            .map(([name, { duration }]) => [name, { isActive: true, duration }])
        )
      },
      upgrades: {
        availableUpgrades: Object.fromEntries(
          Object.entries(upgrades.availableUpgrades).map(([name, upgrade]) => [
            name,
            { cost: upgrade.cost, level: upgrade.level }
          ])
        )
      },
      timers: GameTimer.describeAll(),
      mission: MissionControl.describeMission()
    };
  }

  static restoreGame(saved) {
    const { gameVariables: variables, entities, world, missions = {} } = saved;
    if (!variables || !entities || !world) throw new Error('The saved game is incomplete');

    gameRun++; // Nothing still due from the game being left should happen in this one
    GameTimer.clearAllTimers();
    MissionControl.resetAllMissions();
    clearWorld();
    createWeather();
    gameState = 'playing';
    showLevelTransition = false;
    gravity = createVector(0, 0.02);

    GameStateManager.restoreWorld(world);
    GameStateManager.restoreThings(entities);
    upgrades.restore(saved.upgrades);
    upgradeMenu.refresh();
    GameStateManager.restoreVariables(variables);
    GameStateManager.restoreWeather(world);
    MissionControl.restoreMission(variables.currentMission, saved.mission || missions);

    initializeNarrativeSystem();
    MapLabel.initialize();
    GameTimer.restoreAll(saved.timers || {}, {
      ...alienQueen.timerActions(),
      ...alienKing.timerActions(),
      ...MissionControl.timerActions()
    });
    updateCamera();
    updateViewBoundaries();
  }

  static restoreVariables(variables) {
    money = variables.money;
    level = variables.level;
    gameMode = variables.gameMode || gameMode;
    alienEnergy = variables.alienEnergy;
    energy = Math.min(variables.energy, maxEnergy);
    isWalking = variables.isWalking;
    dayNightCycle = variables.dayNightCycle;
    shootingStarFrequency = variables.shootingStarFrequency || shootingStarFrequency;
    atEarth = Boolean(variables.atEarth);
    EarthDefenseMission.hasMissionOccurred = variables.earthDefenseOver ?? atEarth;
    cameraFollowsMissile = Boolean(variables.cameraFollowsMissile && activeMissile);
    cameraFollowsDrone = Boolean(variables.cameraFollowsDrone && activeDrone);
    windAngle = variables.windAngle;
    windForce = variables.windForce;
    wind = p5.Vector.fromAngle(windAngle).mult(windForce);
  }

  static restoreWorld(world) {
    moonSurface = fromSaved(world.moonSurface);
    for (const { i, hollows } of world.hollows || []) moonSurface[i].hollows = hollows.map(hollow => ({ ...hollow }));
    for (const i of world.cutFaces || []) moonSurface[i].isCut = true;
    groundChanges.loose = [];
    groundChanges.toDraw.push({ first: 0, last: moonSurface.length - 2 });
    landmarks = (world.landmarks || []).filter(({ kind }) => LANDMARKS[kind]);
    worldWidth = moonSurface[moonSurface.length - 1].x; // Older saves have a smaller world
    joinSurfaceEnds(); // In older saves the ends don't meet
    if (surfaceStep() > SURFACE_STEP) weatherOldSurface();
    checkAllRoofs(); // Some may have been falling in
    backgroundStars = world.backgroundStars;
    AlienPlant.clusterCenters = fromSaved(world.alienPlantClusters);
    RuinedBase.ruinedBases = loadAll('ruinedBase', world.ruinedBases);
    RuinedShip.ruinedShips = [];
  }

  static restoreThings(entities) {
    for (const [name, kind, list] of SAVED_LISTS) {
      const things = list();
      for (const details of entities[name] || []) {
        const thing = loadThing(kind, details);
        if (!things.includes(thing)) things.push(thing); // Bases add themselves
      }
    }
    ship = loadThing('ship', entities.ship) || ship;
    astronaut = loadThing('astronaut', entities.astronaut) || astronaut;
    pod = loadThing('pod', entities.pod);
    const ground = groundUnder(ship.pos);
    if (ship.pos.y > ground) ship.pos.y = ground - ship.size / 2; // Ground from an older save may have moved
    if (!pod) placePodOnSurface();
    activeMissile = loadThing('missile', entities.activeMissile);
    activeDrone = loadThing('drone', entities.activeDrone);
    alienQueen = loadThing('queen', entities.alienQueen) || alienQueen;
    alienKing = loadThing('king', entities.alienKing) || alienKing;
    for (const { pos, type, name } of entities.mapLabels || []) new MapLabel(fromSaved(pos), type, name);

    const ridden = WalkerRobot.walkers.find(({ uniqueId }) => uniqueId === entities.astronaut.ridingWalker);
    if (ridden) astronaut.mountWalker(ridden);
  }

  static restoreWeather(world) {
    // Older saves only hold two kinds of weather, and not as part of a list
    const saved = world.weather || { methaneBlizzard: world.methaneBlizzard, magneticStorm: world.magneticStorm };
    for (const [name, weather] of Object.entries(savedWeather())) {
      if (!saved[name] || !saved[name].isActive) continue;
      weather.activate();
      weather.duration = saved[name].duration;
    }
  }
}
