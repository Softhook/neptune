let introMusic = true; // The title music carries on into the first game

function resetGame() {
  if (loadingProgress < 1) {
    console.error('Assets not fully loaded');
    gameState = 'loading';
    return;
  }

  announcer.dispose(); // What the last game still had to say
  announcer.initialize();
  gameRun++;
  GameTimer.clearAllTimers();
  initializeNarrativeSystem();

  level = 1;
  energy = baseEnergy;
  alienEnergy = 10000;
  money = 0;
  gameState = 'playing';
  showLevelTransition = false;
  levelTransitionTimer = 0;
  dayNightCycle = 0;
  atEarth = false;
  gravity = createVector(0, 0.02);

  clearWorld();
  MissionControl.resetAllMissions();
  createWeather();
  upgrades.reset();
  upgradeMenu.refresh();
  startSounds();
  populateWorld();

  MapLabel.initialize();
  updateCamera();
  updateViewBoundaries();
}

// Takes away everything left from the last game. The exceptions are RuinedShip and RuinedBase: wrecks
// from earlier games stay on the ground on purpose
function clearWorld() {
  astronaut = new Astronaut(createVector(0, 0), 20);
  ship = new Ship(createVector(width / 2, height / 2), createVector(0, 0), 20);
  ship.isMainShip = true; // Identify this as the player's ship
  Ship.enginesLocked = false;
  isWalking = false;
  pod = null;
  activeMissile = null;
  activeDrone = null;
  cameraFollowsMissile = false;
  cameraFollowsDrone = false;
  cameraOffset = 0;
  Missile.lastLaunchTime = 0;

  turrets = [];
  bombs = [];
  explosions = [];
  MoonBase.moonBases = [];
  MoonBase.lastId = 0;
  Shield.shields = [];
  DrillRig.rigs = [];
  Bullet.pool = [];
  Bullet.activeObjects = [];
  Particle.pool = [];
  Particle.activeParticles = [];
  WalkerRobot.resetWalkers();
  Wingman.resetWingmen();

  Alien.aliens = [];
  Alien.totalAliens = 0;
  Alien.lastAttackAnnouncementTime = 0;
  Hunter.hunters = [];
  Zapper.zappers = [];
  Destroyer.destroyers = [];
  Nest.nests = [];
  AlienFortress.fortresses = [];
  AlienWorm.worms = [];
  AlienPlant.plants = [];
  AlienPlant.clusterCenters = [];
  AlienPlant.lastSpawnTime = 0;
  WindReed.reeds = [];
  alienQueen = AlienQueen.create();
  alienKing = AlienKing.create();

  Meteor.meteors = [];
  Meteor.meteorShowerActive = false;
  Meteor.meteorShowerDuration = 0;
  Meteor.meteorShowerCooldown = floor(random(7200, 21600));
  DiamondRain.diamonds = [];
  DiamondRain.isActive = false;
  DiamondRain.duration = 0;
  DiamondRain.cooldown = floor(random(3600, 7200));

  shootingStars = [];
  shootingStarFrequency = 0.0001;
  EarthDefenseMission.hasMissionOccurred = false;
  MapLabel.reset();
}

function createWeather() {
  earthquakeManager = new EarthquakeManager();
  tectonicShiftManager = new TectonicShiftManager();
  methaneBlizzard = new MethaneBlizzard();
  heliumBlizzard = new HeliumBlizzard();
  rainbowrain = new RainbowRain();
  storm = new Storm();
  quantumStorm = new QuantumStorm();
  eclipse = new Eclipse();
  magneticStorm = new MagneticStorm();
  lightningStorm = new LightningStorm();
}

function populateWorld() {
  initializeWind();
  new MoonBase(MoonBase.BASE_WIDTH, MoonBase.BASE_HEIGHT);
  ship.placeOnMoonBase();
  AlienPlant.createNewCluster();
  AlienPlant.spawnNewPlant();
  placePodOnSurface();
  createBackgroundStars();
  Alien.createAliens(6);
  Nest.createNests(1);
  WindReed.spawnInitial();
}

function startSounds() {
  soundManager.stopAll();
  windSound.stop();
  windSound.start();
  if (introMusic) {
    introMusic = false;
  } else {
    ambientMusic.reset();
    ambientMusic.start();
  }

  const welcome =
    gameMode === 'twoPlayer'
      ? `This is two player mode Human versus Alien. One of you is the Alien player and can spawn when they have enough Alien energy.`
      : `Welcome to ${getTimeOfDay()} on Neptune Commander. Good hunting!`;
  announcer.speak(welcome, 0, 2, 2000);
}

function placePodOnSurface() {
  const minDistanceFromPlayer = 800; // Minimum distance from player
  let playerX;

  // Determine player position based on whether they're walking or in the ship
  if (isWalking && !astronaut.isInShip) {
    playerX = astronaut.pos.x;
  } else {
    playerX = ship.pos.x;
  }

  let podX, podY;
  let attempts = 0;
  const maxAttempts = 100;

  do {
    podX = random(worldWidth);
    podY = Math.max(15, getCachedSurfaceYAtX(podX) - 15);
    attempts++;
  } while (abs(wrapDx(podX - playerX)) < minDistanceFromPlayer && attempts < maxAttempts);

  if (attempts >= maxAttempts) {
    debug.warn("Couldn't find a suitable position for the pod after maximum attempts.");
    // Fallback to a random position
    podX = random(worldWidth);
    podY = Math.max(15, getCachedSurfaceYAtX(podX) - 15);
  }

  if (!pod) {
    pod = new Pod(createVector(podX, podY), 30);
  } else {
    pod.podDropOff(createVector(podX, podY));
  }
}
