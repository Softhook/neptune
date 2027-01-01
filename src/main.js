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
  fitCanvasToWindow();
  Scene3D.init();
  debug = Debug.getInstance();
  versionManager = new VersionManager();
  announcer = new Announcement();
  windSound = new WindSoundGenerator();
  ambientMusic = new AmbientMusicGenerator();
  upgrades = new Upgrades();
  upgradeMenu = new UpgradeMenu(upgrades);

  skyColors = [NIGHT, DAWN, DAY, DUSK, NIGHT].map(c => color(...c));
  generateMoonSurface();
  createWeather();
  alienQueen = AlienQueen.create();
  alienKing = AlienKing.create();
  gameState = 'loading';
}

function draw() {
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
  }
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
  }
  if (wasPlaying && gameState !== 'playing') endGame();
}

function displayLoadingScreen() {
  Menus.loading(loadingProgress);
  if (loadingProgress >= 1) {
    gameState = 'title';
  }
}

window.onerror = function (message, source, lineno, colno, error) {
  // Global error handler
  if (debug) {
    debug.error('Unhandled error:', error);
  } else {
    console.error('Unhandled error:', error);
  }
  gameState = 'error';
  alert('An unexpected error occurred. The game will restart.');
  resetGame();
  return true;
};
