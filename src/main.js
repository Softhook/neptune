const MAX_STEPS_PER_DRAW = 5; // Below 12 fps the game slows down instead of spiralling
let stepAccumulator = STEP_MS / 2; // Start mid-step so small timing jitter doesn't drop or double steps

let totalAssets = 0;
let loadedAssets = 0;
let loadingProgress = 0; // 0 to 1

function preload() {
  font = loadFont('assets/Neptune.otf');
  neptuneImage = loadImage('assets/neptune.jpg');
  earthImage = loadImage('assets/earth.png');
  featureNames = loadJSON('assets/feature_names.json'); // Word lists for MapLabel.generateName
  soundManager = new SoundManager();
  totalAssets = soundManager.getTotalAssets();
  soundManager.preloadWithCallback(assetLoaded);
}

function assetLoaded() {
  loadedAssets++;
  loadingProgress = loadedAssets / totalAssets;
}

function setup() {
  createCanvas(1200, VIEW_HEIGHT);
  frameRate(Infinity); // Draw whenever the screen refreshes. Aiming for 60, as p5 does by default, skips every third time at 75 Hz
  fitCanvasToWindow();
  Scene3D.init();
  debug = Debug.getInstance();
  versionManager = new VersionManager();
  announcer = new Announcement();
  windSound = new WindSoundGenerator();
  ambientMusic = new AmbientMusicGenerator();
  upgrades = new Upgrades();
  upgradeMenu = new UpgradeMenu(upgrades);

  generateMoonSurface();
  createWeather();
  alienQueen = AlienQueen.create();
  alienKing = AlienKing.create();
  gameState = Scene3D.isReady ? 'loading' : 'unsupported';
}

// p5 stops drawing for good if draw() throws, so errors are caught here to leave the error screen working
function draw() {
  try {
    advanceAndDraw();
  } catch (error) {
    console.error('The game crashed:', error);
    crash();
  }
}

function advanceAndDraw() {
  stepAccumulator += Math.min(deltaTime, STEP_MS * MAX_STEPS_PER_DRAW);
  while (stepAccumulator >= STEP_MS) {
    stepAccumulator -= STEP_MS;
    stepSimulation();
  }

  switch (gameState) {
    case 'loading':
      displayLoadingScreen();
      break;
    case 'title':
      Menus.title(versionManager.getVersionText());
      break;
    case 'start':
      Menus.start();
      break;
    case 'playing':
      drawGame();
      break;
    case 'gameOver':
      drawGameOver();
      break;
    case 'victory':
      Menus.victory();
      break;
    case 'error':
      Menus.error();
      break;
    case 'unsupported':
      Menus.unsupported();
      break;
  }
  Menus.notice();
}

// Advance the game by exactly one fixed step. All state changes belong here, not in draw code.
function stepSimulation() {
  const wasPlaying = gameState === 'playing';
  gameFrame++;
  GameTimer.update(STEP_MS);
  if (gameState === 'playing') {
    updateGame();
  } else if (gameState === 'gameOver') {
    updateBackground();
    Explosion.updateExplosions();
    Particle.updateParticles();
  }
  if (wasPlaying && gameState !== 'playing') endGame();
}

function displayLoadingScreen() {
  Menus.loading(loadingProgress);
  if (loadingProgress >= 1) {
    gameState = 'title';
  }
}

// Shows the error screen, where any key starts a new game
function crash() {
  gameState = 'error';
  if (soundManager) soundManager.stopAll();
  GameTimer.timers = {}; // One of them may be what went wrong
}

// Errors outside draw(), such as in a key press. The browser reports them in the console itself
window.onerror = () => crash();
