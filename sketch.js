/*
Neptune

Christian Nold & Sebastian Nold Boraschi 2024
with Claude 3.5 Sonnet, DeepSeek, Chat GTP 

*/



//let debug = false;

let gameMode = 'singlePlayer'; // 'singlePlayer' or 'twoPlayer'
let alienEnergy = 10000;

let font;
let wingman;

let atEarth = false;

// Global variables
let ship;
let pod;
let moonBase;
let gravity;
let baseEnergy = 10000;
let maxEnergy = 15000;
let energy;
let money;
let gameState;
let moonSurface;
let cameraOffset = 0;
let worldWidth = 6000;
let astronaut;
let isWalking = false;
let astronautSprite;
let level = 1;
let explosions = [];
let wind;
let windAngle;
let windForce = 0;
let maxWindForce = 0.01; // Maximum wind force
let backgroundStars = [];

let shootingStars = [];
let shootingStarFrequency = 0.0001;





let showLevelTransition = false;
let soundManager;
let gameOverSoundPlayed = false;
let windSound;

let viewLeft, viewRight, viewTop, viewBottom;

let loadingProgress = 0;
let totalAssets = 0;
let loadedAssets = 0;

let skyColors;
let dayNightCycle = 0; // 0 to 1, representing the full cycle
const DAWN = [255, 200, 100];
const DAY = [135, 206, 235];
const DUSK = [255, 100, 100];
const NIGHT = [0, 0, 0];
const TWO_PI = Math.PI * 2;
const CYCLE_SPEED = 0.00002;
// Moon surface color constants
const MOON_SURFACE_DAY = [0, 0, 255];   
const MOON_SURFACE_NIGHT = [0, 0, 50];  

// The world is always VIEW_HEIGHT units tall, whatever the window size. The canvas is
// scaled to fit the window; only the visible width varies, with the aspect ratio.
const VIEW_HEIGHT = 960;
const MIN_VIEW_ASPECT = 1.25;
const MAX_VIEW_ASPECT = 2.4;
const RENDER_DENSITY = 1; // Canvas pixels per CSS pixel. Raise towards 2 for sharper Retina output (slower)

// The simulation advances in fixed 60 Hz steps, independent of the display's frame rate.
const STEP_MS = 1000 / 60;
const MAX_STEPS_PER_DRAW = 5; // Below 12 fps the game slows down instead of spiralling
let stepAccumulator = STEP_MS / 2; // Start mid-step so small timing jitter doesn't drop or double steps
let gameFrame = 0; // Simulation steps so far. Use this instead of p5's frameCount
let gameRun = 0;   // Increases on every reset, so delayed callbacks can tell their game has ended

let frameRates = [];
let lastFPSUpdateTime = 0;
const FPS_UPDATE_INTERVAL = 1000; // Update FPS every 1 second
let avgFPS =0;

let activeMissile = null;
let activeDrone = null;
let cameraFollowsMissile = false;
let cameraFollowsDrone = false;
let upgrades, upgradeMenu;
let debug;

let ambientMusic;
let introMusic = true;
let earthquakeManager;
let tectonicShiftManager;
let magneticStorm;
let methaneBlizzard;
let heliumBlizzard;
let rainbowrain;
let storm;
let quantumStorm;
let eclipse;
let lightningStorm;

let alienKing = null;
let featureNames = null; // Loaded from assets/feature_names.json

// Version Manager for GitHub API (date-based version string dd.mm.yyyy)
class VersionManager {
  constructor() {
    this.versionInfo = {
      date: 'Loading...',
      commitMessage: 'Loading...',
      status: 'loading'
    };
    this.fetchVersion();
  }

  formatDate(isoString) {
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return 'Invalid Date';
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      return `${day}.${month}.${year}`;
    } catch {
      return 'Invalid Date';
    }
  }

  async fetchVersion() {
    try {
      const apiUrl = 'https://api.github.com/repos/Softhook/neptune/commits/main';
      const response = await fetch(apiUrl);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();

      // Extract and format date (prefer author date)
      const isoDate = (data.commit && data.commit.author && data.commit.author.date) ||
                      (data.commit && data.commit.committer && data.commit.committer.date) ||
                      new Date().toISOString();
      const formattedDate = this.formatDate(isoDate);
      const firstLineMessage = (data.commit?.message || 'No message').split('\n')[0];

      this.versionInfo = {
        date: formattedDate,
        commitMessage: firstLineMessage,
        status: 'loaded'
      };
      console.log(`Version loaded: ${formattedDate} - ${firstLineMessage}`);
    } catch (error) {
      console.error('Failed to fetch version from GitHub:', error);
      const fallbackDate = this.formatDate(new Date().toISOString());
      this.versionInfo = {
        date: fallbackDate,
        commitMessage: 'Could not fetch version',
        status: 'error'
      };
    }
  }

  getVersionText() {
    if (this.versionInfo.status === 'loading') {
      return 'Version - Loading...';
    } else if (this.versionInfo.status === 'error') {
      return `Version ${this.versionInfo.date} - Unavailable`;
    } else {
      return `Version ${this.versionInfo.date} - ${this.versionInfo.commitMessage}`;
    }
  }
}

let versionManager;

function setup() {
  createCanvas(1200, VIEW_HEIGHT);
  fitCanvasToWindow();
  Scene3D.init();
  windSound = new WindSoundGenerator();
  createBackgroundGraphics();
  debug  = Debug.getInstance();
  versionManager = new VersionManager();
  gameState = 'loading';
  skyColors = [NIGHT, DAWN, DAY, DUSK, NIGHT].map(c => color(...c)); // Precompute color arrays for faster interpolation
  
  upgrades = new Upgrades();
  upgradeMenu = new UpgradeMenu(upgrades);
  earthquakeManager = new EarthquakeManager();
  tectonicShiftManager = new TectonicShiftManager();
  methaneBlizzard = new MethaneBlizzard();
  heliumBlizzard = new HeliumBlizzard();
  rainbowrain = new RainbowRain();
  storm = new Storm();
  quantumStorm = new QuantumStorm();
  eclipse = new Eclipse();
  lightningStorm = new LightningStorm();
  
  
  alienQueen = AlienQueen.create();
  alienKing = AlienKing.create();
  
  announcer = new Announcement();
  
  // Set properties if needed
  //announcer.setVolume(1);
  //announcer.setRate(1);
  //announcer.setPitch(1.0);
  
  ambientMusic = new AmbientMusicGenerator();
  magneticStorm = new MagneticStorm();

  
  generateMoonSurface();
}

function draw() {
  stepAccumulator += Math.min(deltaTime, STEP_MS * MAX_STEPS_PER_DRAW);
  while (stepAccumulator >= STEP_MS) {
    stepAccumulator -= STEP_MS;
    stepSimulation();
  }

  switch(gameState) {
    case 'loading':
      displayLoadingScreen();
      break;
    case 'title':
      displayTitleScreen();
      break;
    case 'start':
      displayStartScreen();
      break;
    case 'playing':
      drawGame();
      break;
    case 'gameOver':
      displayGameOver();
      break;
    case 'victory':
      victory();
      break;
    case 'error':
      displayErrorScreen();
      break;
      
 
  }
  
  //announcer.update(); //every loop update needed for delayed annoucments

}

// Advance the game by exactly one fixed step. All state changes belong here, not in draw code.
function stepSimulation() {
  gameFrame++;
  GameTimer.update(STEP_MS);
  if (gameState === 'playing') {
    updateGame();
  } else if (gameState === 'gameOver') {
    updateBackground();
  }
}

function averageFPS() {
  if (!debug || !debug.isEnabled) return 0; // Return 0 if debug is not enabled
  
  frameRates.push(frameRate());  // Always push the current frame rate
  if (millis() - lastFPSUpdateTime > FPS_UPDATE_INTERVAL) { // Time to update average?
    if (frameRates.length > 0) {
      let sum = frameRates.reduce((a, b) => a + b, 0);
      avgFPS = sum / frameRates.length;
      frameRates = []; // Reset the array for the next interval
    }
    lastFPSUpdateTime = millis();
  }
  return avgFPS;
}

function getTimeOfDay() {
  const cyclePosition = dayNightCycle * 4; // Multiply by 4 because we have 4 phases
  
  if (cyclePosition < 1) {
    return "NIGHT";
  } else if (cyclePosition < 2) {
    return "DAWN";
  } else if (cyclePosition < 3) {
    return "DAY";
  } else {
    return "DUSK";
  }
}

function displayLoadingScreen() {
  background(0);
  fill(255);
  
  
  push();
  imageMode(CENTER);
  translate(1500, 0); // Translate to the top-right corner
  rotate(gameFrame * 0.0005); // Slow rotation
  image(neptuneImage, 0, 0); // Draw the image at the rotation center
  pop();
  
  textAlign(CENTER, CENTER);
  textFont(font);
  textSize(50);
  text('Loading...', width / 2, height / 2 - 50);
  
  // Draw loading bar
  let barWidth = width * 0.6;
  let barHeight = 20;
  noFill();
  stroke(255);
  rect(width / 2 - barWidth / 2, height / 2, barWidth, barHeight);
  fill(255);
  noStroke();
  rect(width / 2 - barWidth / 2, height / 2, barWidth * loadingProgress, barHeight);
  
  if (loadingProgress >= 1) {
    gameState = 'title';
  }
}

function displayErrorScreen() {
  background(0);
  fill(255, 0, 0);
  textAlign(CENTER, CENTER);
  textSize(32);
  text('An error occurred', width / 2, height / 2 - 50);
  textSize(16);
  text('Press any key to restart', width / 2, height / 2 + 50);
}


window.onerror = function(message, source, lineno, colno, error) { // Global error handler
  if (debug) {
    debug.error("Unhandled error:", error);
  } else {
    console.error("Unhandled error:", error);
  }
  gameState = 'error';
  alert("An unexpected error occurred. The game will restart.");
  resetGame();
  return true;
};

function preload() {
  font = loadFont('assets/Neptune.otf');
  neptuneImage = loadImage('assets/neptune.jpg');
  earthImage = loadImage('assets/earth.png');
  // Load naming word pools for MapLabel.generateName()
  try {
    featureNames = loadJSON('assets/feature_names.json');
  } catch (e) {
    featureNames = null;
  }
  soundManager = new SoundManager();
  totalAssets = soundManager.getTotalAssets();
  soundManager.preloadWithCallback(assetLoaded);
}

function assetLoaded() {
  loadedAssets++;
  loadingProgress = loadedAssets / totalAssets;
}

function isInView(pos, size) {
  return pos.x + size > viewLeft && 
         pos.x - size < viewRight &&
         pos.y + size > viewTop && 
         pos.y - size < viewBottom;
}

function updateCamera() {
  let target = isWalking ? astronaut : ship;
  if (cameraFollowsMissile && activeMissile && activeMissile.active) {
    target = activeMissile;
  } else if (cameraFollowsDrone && activeDrone && activeDrone.active) {
    target = activeDrone;
  }
  cameraOffset = constrain(target.pos.x - width / 2, 0, worldWidth - width);
}

function updateViewBoundaries() {
  viewLeft = cameraOffset;
  viewRight = cameraOffset + width;
  viewTop = 0;
  viewBottom = height;
}


function drawSurface(shakeX = 0, shakeY = 0) {
  if (Scene3D.active) {
    Scene3D.drawTerrain(shakeX, shakeY);
    return;
  }

  // Draw moon surface - only draw points within view for performance
  const surfaceColor = getMoonSurfaceColor();
  fill(surfaceColor);
  beginShape();
  vertex(max(0, viewLeft), height); // Clamp to visible area
  
  for (let point of moonSurface) {
    // Only include points within the view boundaries (plus small buffer)
    if (point.x >= viewLeft - 50 && point.x <= viewRight + 50) {
      vertex(point.x, point.y);
    }
  }
  
  vertex(min(worldWidth, viewRight), height); // Clamp to visible area
  endShape();

}

function drawClusterOverlays() {
  noStroke();
  const clusterRadius = 100;
  const alpha = 100; // Constant alpha (map result is always 100 with identical min/max)
  
  // Pre-calculate angle step vertices (shared across all clusters/rings)
  const angleStep = 0.1;
  const numVertices = Math.ceil(TWO_PI / angleStep);
  
  for (let i = 0; i < AlienPlant.clusterCenters.length; i++) {
    const center = AlienPlant.clusterCenters[i];
    
    // Skip clusters outside view (with buffer for partial visibility)
    if (center.x + clusterRadius < viewLeft || center.x - clusterRadius > viewRight) {
      continue;
    }
    
    // Extract color components once
    const r = red(center.color);
    const g = green(center.color);
    const b = blue(center.color);
    
    // Draw gradient rings from outside to inside
    for (let radius = clusterRadius; radius > 0; radius -= 10) {
      const interAlpha = map(radius, 0, clusterRadius, alpha, 0);
      fill(r, g, b, interAlpha);
      
      beginShape();
      // Cache surface lookups for this ring
      for (let a = 0; a < TWO_PI; a += angleStep) {
        const cosA = cos(a);
        const sinA = sin(a);
        const x = center.x + cosA * radius;
        const y = getCachedSurfaceYAtX(x) - sinA * radius * 0.5;
        vertex(x, y);
      }
      endShape(CLOSE);
    }
  }
}


function drawGame() {
  
  push();
  
  let earthquakeShake = earthquakeManager.getCameraShake();
  let tectonicShake = tectonicShiftManager.getCameraShake();
  let cameraShake = createVector(
    earthquakeShake.x + tectonicShake.x,
    earthquakeShake.y + tectonicShake.y
  );
  // Expose camera shake to screen-space overlays (labels)
  try {
    window.lastCameraShakeX = cameraShake.x;
    window.lastCameraShakeY = cameraShake.y;
  } catch (e) { /* ignore in non-browser env */ }
  translate(-cameraOffset + cameraShake.x, cameraShake.y);
  
  drawBackground();
  
  magneticStorm.draw();
  
  
  drawSurface(cameraShake.x, cameraShake.y);
  noStroke();
  if (!Scene3D.active) drawClusterOverlays();

  
  RuinedBase.drawAll();
  RuinedShip.drawAll();
  MoonBase.drawAll();
  
  for (let turret of turrets) {
    if (isInView(turret.pos, turret.size)) {
      turret.draw();
    }
  }
  
  AlienPlant.drawPlants();
  Nest.drawNests();
  AlienFortress.drawFortresses();
  // Wind reeds (flora) after static terrain + alien plants
  try { if (typeof WindReed !== 'undefined' && WindReed.drawReeds) WindReed.drawReeds(); } catch(e){ if(!window.__reedDrawWarn){ console.warn('WindReed draw issue:', e); window.__reedDrawWarn=true; } }
  
  if (alienQueen) {
    alienQueen.draw();
  }
  
  if (alienKing) {
    alienKing.draw();
  }
  
  // In 3D an eclipse dims the lights, but the bosses are still flat and need covering
  if (Scene3D.active && eclipse.isActive && (alienQueen?.isAlive || alienKing?.isAlive)) {
    fill(0, 0, 0, eclipse.alpha);
    noStroke();
    rect(0, 0, worldWidth, height);
  }
  
  Particle.drawParticles();
  if (Scene3D.active) Scene3D.drawForeground(); // The calls around this then add only their 2D extras
  Alien.drawAliens();
  Zapper.drawZappers();
  Destroyer.drawDestroyers();
  Hunter.drawHunters();
  AlienWorm.drawWorms();
  
  DrillRig.drawRigs();
  Bullet.drawBullets();
  Shield.drawShields(); 

  pod.draw();  
  ship.draw(); 
  astronaut.draw();
  
 Wingman.drawWingmen();
  WalkerRobot.drawWalkers();
  
  Meteor.drawMeteors();
  DiamondRain.drawDiamonds();
  Missile.drawMissile();
  Drone.drawDrone();

  for (let bomb of bombs) {
    if (isInView(bomb.pos, bomb.size)) {
      bomb.draw();
    }
  }
  
  for (let explosion of explosions) {
    if (isInView(explosion.pos, explosion.currentSize)) {
      explosion.draw();
    }
  }
  

  MissionControl.draw();
  methaneBlizzard.draw();
  heliumBlizzard.draw();
  rainbowrain.draw();
  storm.draw();
  quantumStorm.draw();
  eclipse.draw();
  lightningStorm.draw();


  
  pop();
  
  // Draw map labels at the bottom of the screen aligned under their features (screen space)
  try { if (typeof MapLabel !== 'undefined') MapLabel.drawBottomOverlay(); } catch(e) { /* ignore */ }
  
  if (Scene3D.active) { // A hard shadow keeps white text readable against pale skies
    drawingContext.save();
    drawingContext.shadowColor = 'rgba(10, 16, 48, 0.6)';
    drawingContext.shadowOffsetX = drawingContext.shadowOffsetY = 1.5;
    drawHUD();
    drawingContext.restore();
  } else {
    drawHUD();
  }
  drawPodIndicator();
  displayLevelTransition();
  
  upgradeMenu.draw();  
}

function updateGame() {
   
  if (upgradeMenu.isOpen) {    
    return; // If the upgrade menu is open, don't update the game state
  }
  
  Meteor.updateMeteors();
  DiamondRain.updateDiamonds();
  Missile.updateMissile();
  Drone.updateDrone();
  RuinedBase.updatePositions();
  
  windSound.setWindForce(windForce);
  
  if (showLevelTransition) {
      levelTransitionTimer--;
    } else {
    if (levelTransitionTimer <= 0) {
      showLevelTransition = false;
    }
  }
  
  
  
  if (!isWalking) {
    ship.update();
  } else {
    astronaut.update();
  }
  
  
  updateCamera();
  updateViewBoundaries();
  updateBackground();
  
  Zapper.updateZappers();
  Destroyer.updateDestroyers();
  Hunter.updateHunters();
  // moonBase.update() is not needed - MoonBase.updateAll() handles all bases
  Shield.updateShields();
  Alien.updateAliens();
  AlienWorm.updateWorms();
  AlienPlant.update();
  // WindReed update
  try { if (typeof WindReed !== 'undefined' && WindReed.updateReeds) WindReed.updateReeds(); } catch(e){ if(!window.__reedUpdateWarn){ console.warn('WindReed update issue:', e); window.__reedUpdateWarn=true; } }
  
  Nest.updateNests();
  AlienFortress.updateFortresses();
  MoonBase.updateAll();
  Turret.updateTurrets();
  Bullet.updateBullets();
  Bomb.updateBombs();
  Particle.updateParticles();
  RuinedShip.updatePositions();
  WalkerRobot.updateWalkers();
  
  DrillRig.updateRigs();
  
  if (energy <= 0) {
    gameState = 'gameOver';
    debug.log("Player died");
    GameTimer.clearAllTimers();
  }
  
  Wingman.updateWingmen();

    if (!MissionControl.currentMission && random() < 0.00005) { // Adjust probability as needed
    MissionControl.startRandomMission();
  }

  
  MissionControl.update();
  magneticStorm.update();


  
 

  if (Alien.aliens.length <= 1 && !alienKing.hasDied) {
    startNewLevel();   // If all Aliens are destroyed and its not the end of the game
  }
  

  if (alienQueen) {
    alienQueen.update();
  }
  
  if (alienKing) {
    alienKing.update();
  }
  
  earthquakeManager.update();
  tectonicShiftManager.update();
  
  // Throttle some weather effects to every 2nd frame for performance
  if (gameFrame % 2 === 0) {
    methaneBlizzard.update();
    heliumBlizzard.update();
    rainbowrain.update();
    storm.update();
    quantumStorm.update();
    lightningStorm.update();
  }
  
  lightningStorm.updateEffects();
  eclipse.update();
  
  if (gameFrame % 60 === 0) {
    updateEnergyFactorBasedOnAliens();
  }

}

function drawPodIndicator() {
  if (!pod) return;
  
  // Don't show indicator if pod is picked up by ship or astronaut
  if (pod.pickedUpByShip || pod.pickedUpByAstronaut) return;

  let podScreenPos = createVector(pod.pos.x - cameraOffset, pod.pos.y);
  
  // Determine the reference position based on camera mode
  let playerPos;
  if (cameraFollowsMissile && activeMissile && activeMissile.active) {
    playerPos = activeMissile.pos;
  } else if (cameraFollowsDrone && activeDrone && activeDrone.active) {
    playerPos = activeDrone.pos;
  } else {
    playerPos = isWalking ? astronaut.pos : ship.pos;
  }
  
  let playerScreenPos = createVector(playerPos.x - cameraOffset, playerPos.y);

  // Check if pod is off-screen
  if (podScreenPos.x < 0 || podScreenPos.x > width || podScreenPos.y < 0 || podScreenPos.y > height) {
    let angle = atan2(podScreenPos.y - playerScreenPos.y, podScreenPos.x - playerScreenPos.x);
    
    // Calculate indicator position at screen edge
    let indicatorPos = createVector(
      constrain(playerScreenPos.x + cos(angle) * width, 20, width - 20),
      constrain(playerScreenPos.y + sin(angle) * height, 20, height - 20)
    );

    push();
    translate(indicatorPos.x, indicatorPos.y);
    rotate(angle);
    fill(255, 0, 0);
    noStroke();
    triangle(-10, -5, 10, 0, -10, 5);
    pop();
  }
}

function updateEnergyFactorBasedOnAliens() {
    const percentageRemaining = (Alien.aliens.length / Alien.MAX_ALIENS) * 100;
  
    let minFactor = 0.5; //
    let maxFactor = 6;
    let energyFactor = minFactor + (percentageRemaining / 100) * (maxFactor - minFactor);
  
    energyFactor = Math.max(minFactor, Math.min(maxFactor, energyFactor));
  ambientMusic.setEnergyFactor(energyFactor);
}




function getTotalAlienCount() {
  return Alien.aliens.length +
         Hunter.hunters.length +
         Zapper.zappers.length +
         Destroyer.destroyers.length;
}


// Function to log active timers
function logActiveTimers() {
  const activeTimers = GameTimer.getActiveTimers();
  console.log(`Number of Active Timers: ${activeTimers.length}`);
  activeTimers.forEach(timer => {
    console.log(`Timer Key: ${timer.key}, Delay: ${timer.delay}, Time Remaining: ${Math.round(timer.timeRemaining)}`);
  });
}

function resetGame() {
  if (loadingProgress < 1) {
    console.error("Assets not fully loaded");
    gameState = 'loading';
    return;
  }
  
  // Reset announcer
  //announcer.dispose();
  announcer.initialize();
  
  gameRun++;
  GameTimer.clearAllTimers();
  initializeNarrativeSystem();


  

  // Reset game state
  level = 1;
  energy = baseEnergy;
  money = 0;
  gameState = 'playing';
  cameraOffset = 0;
  isWalking = false;
  dayNightCycle = 0;
  alienEnergy = 10000;
  showLevelTransition = false;
  levelTransitionTimer = 0;
  gameOverSoundPlayed = false;
  cameraFollowsMissile = false;
  cameraFollowsDrone = false;

  // Reset entities

  astronaut = new Astronaut(createVector(0, 0), 20);
  ship = new Ship(createVector(width / 2, height / 2), createVector(0, 0), 20);
  ship.isMainShip = true; // Identify this as the player's ship
  
  Wingman.resetWingmen();
  
  gravity = createVector(0, 0.02);
  pod = null;
  Alien.aliens = [];
  Hunter.hunters = [];
  Zapper.zappers = [];
  Destroyer.destroyers = [];
  Nest.nests = [];
  AlienFortress.fortresses = [];
  MoonBase.moonBases = [];
  turrets = [];
  Shield.shields = [];
  DrillRig.rigs = [];
  activeMissile = null;
  activeDrone = null;
  // RuinedShip and RuinedBase are kept on purpose: wrecks from earlier games stay on the terrain
  AlienPlant.plants = [];
  AlienWorm.worms = [];
  Meteor.meteors = [];
  DiamondRain.diamonds = [];
  bombs = [];
  explosions = [];
  alienQueen = AlienQueen.create();
  alienKing = AlienKing.create();
  Ship.enginesLocked = false;
  shootingStars = [];
  shootingStarFrequency = 0.0001;
  atEarth = false;
  EarthDefenseMission.hasMissionOccurred = false;
  
  // Reset WindReeds (flora)
  if (typeof WindReed !== 'undefined') {
    WindReed.reeds = [];
  }
  
  // Reset object pools
  Bullet.pool = [];
  Bullet.activeObjects = [];
  Particle.pool = [];
  Particle.activeParticles = [];
  // Reset map labels
  if (typeof MapLabel !== 'undefined') MapLabel.reset();

  // Reset static properties
  Alien.totalAliens = 0;
  Alien.currentAlienCount = 0;
  Alien.lastAttackAnnouncementTime = 0;
  MoonBase.totalBases = 0;
  MoonBase.resetBases();
  Meteor.meteorShowerActive = false;
  Meteor.meteorShowerDuration = 0;
  Meteor.meteorShowerCooldown = floor(random(7200, 21600));
  DiamondRain.isActive = false;
  DiamondRain.duration = 0;
  DiamondRain.cooldown = floor(random(3600, 7200));
  AlienPlant.clusterCenters = [];
  AlienPlant.lastSpawnTime = 0;
  Bullet.damageMultiplier = 1;
  Bullet.updatePlayerBulletColour();
  Bomb.defaultExplosionRadius = 30;
  Bomb.defaultBombDamage = 3;
  Bomb.updateBombColour();
  Turret.defaultHealth = 4;
  Turret.defaultRange = 200;
  Shield.MAX_SHIELDS = 3;
  Wingman.MAX_WINGMEN = 1;
  MoonBase.maxBalloons = 0;
  Missile.lastLaunchTime = 0;
  Missile.lastAnnouncementTime = 0;
  Missile.defaultExplosionRadius = 100;
  Missile.defaultDamage = 5;

  MissionControl.resetAllMissions();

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

  // Reset upgrades
  upgrades.reset();
  upgradeMenu.refresh();
  


  // Reinitialize game elements
  initializeWind();
  createMoonBase();
  ship.placeOnMoonBase();
  AlienPlant.createNewCluster();
  AlienPlant.spawnNewPlant();
  // Now that at least one cluster exists, schedule reed initialization
  if (typeof WindReed !== 'undefined' && WindReed.spawnInitial) {
    setTimeout(()=>{ try { WindReed.spawnInitial(); } catch(e){ console.warn('WindReed initial spawn failed:', e); } },0);
  }
  placePodOnSurface();
  WalkerRobot.resetWalkers();

  // Reset audio systems
  soundManager.reset();
  windSound.stop();
  windSound.start();
  
  if (introMusic == false){
  ambientMusic.reset();
  ambientMusic.start();
}else{
  introMusic = false;
}

  // Reset background elements
  backgroundStars = [];
  createBackgroundGraphics();

  // Reset performance monitoring
  frameRates = [];
  lastFPSUpdateTime = 0;
  avgFPS = 0;


  // Spawn initial game entities
  if (gameMode === 'twoPlayer') {
    Alien.createAliens(6);
    Nest.createNests(1);
    announcer.speak(`This is two player mode Human versus Alien. One of you is the Alien player and can spawn when they have enough Alien energy.`,0, 2, 2000);
  } else {
    Alien.createAliens(6);
    Nest.createNests(1);
    announcer.speak(`Welcome to ${getTimeOfDay()} on Neptune Commander. Good hunting!`,0, 2, 2000);
  }

  // Force garbage collection if available
  if (window.gc) {
    window.gc();
  }

  NoFlyZoneMission.resetMission();
  //console.log("Game fully reset");
  // Initialize map labels scanning now that world is ready
  if (typeof MapLabel !== 'undefined') MapLabel.initialize();

  updateCamera();
  updateViewBoundaries();
}


function displayTitleScreen() {
  background(0);
  
  // Slowly rotating planet image
  push();
  
  imageMode(CENTER);
  translate(1500, 0); // Translate to the top-right corner
  rotate(gameFrame * 0.0005); // Slow rotation
  image(neptuneImage, 0, 0); // Draw the image at the rotation center
  pop();

  textAlign(CENTER, CENTER);
  textFont(font);
  textSize(180);
  
  // Slowly changing random colors
  let r = sin(gameFrame * 0.02) * 127 + 180;
  let g = sin(gameFrame * 0.03) * 127 + 180;
  let b = sin(gameFrame * 0.01) * 127 + 180;
  fill(r, g, b);
  text("neptune", width / 2, height / 2);
  
  fill(255);
  text("NEPTUNE", width / 2, height / 2);
  
    textSize(25);
  text("CHRISTIAN NOLD + SEBASTIAN NOLD BORASCHI", width / 2, height / 2 + 120);
  textSize(12);
  // Display version from GitHub API
  let versionText = versionManager ? versionManager.getVersionText() : "Version - Loading...";
  text(versionText, width / 2, height / 2 + 160);
  
  let pulseOpacity = sin(gameFrame * 0.05) * 127 + 128; // Value between 1 and 255 
  textSize(20);
  fill(255, pulseOpacity);
  text("PRESS ENTER", width / 2, height / 2 + 220);
}

function displayStartScreen() {
  background(0);
  
  push();
  imageMode(CENTER);
  translate(1500, 0); // Translate to the top-right corner
  rotate(gameFrame * 0.0005); // Slow rotation
  image(neptuneImage, 0, 0); // Draw the image at the rotation center
  pop();
  
  textAlign(CENTER, CENTER);
  textFont(font);
  textSize(80);
  
    // Slowly changing random colors
  let r = sin(gameFrame * 0.02) * 127 + 180;
  let g = sin(gameFrame * 0.03) * 127 + 180;
  let b = sin(gameFrame * 0.01) * 127 + 180;
  
  fill(r, g, b);
  text("neptune", width / 2, height / 4- 170);
  fill(255);
  text("NEPTUNE", width / 2, height / 4- 170);
  
  
  //text("NeptuNe", width / 2, height / 3- 150);
  textSize(30);
  let pulseOpacity = sin(gameFrame * 0.005) * 127 + 128; // Value between 1 and 255
  //fill(255,0,0);
  fill(255,pulseOpacity,pulseOpacity);
  text("PRESS 1 FOR SOLO OR 2 FOR HUMAN vs. ALIEN PLAYER", width / 2, height / 4 - 80);
  
  fill(255);
  textSize(16);
  let instructions = [
"Objective:",
"DESTROY THE ALIEN ECOSYSTEM AND BRING RED HYRODOGEN PODS TO YOUR BASE.",
"",
"SHIP CONTROLS:",
"LEFT - RIGHT ARROW KEYS: STEER SHIP",
"UP ARROW: SHIP THRUST",
"SPACE BAR: SHOOT",
"DOWN ARROW: DROP BOMB",
"A: TOGGLE PARACHUTE", 
"",
"ASTRONAUT CONTROLS",
"LEFT - RIGHT ARROW KEYS: WALK",
"UP - DOWN ARROW KEYS: TARGETING",
"SPACE BAR: THROW BOMB - HOLD FOR LONGER THROW",
"Z: JUMP",
"T: PLACE TURRET",
"S: PLACE SHIELD",
"R: PLACE DRILL RIG (IN HYDROGEN ZONES)",
"E: LAUNCH WALKER ROBOT",
"",
"Q: LAUNCH WINGMAN DRONE",
"W: LAUNCH GUIDED MISSILE",
"X: ENTER OR EXIT - SHIP OR WALKER ROBOT",
"D: DEPLOY BASE",
"U: BUY UPGRADES",
"F5: SAVE GAME",
"F6: LOAD GAME",
  ];
  
  for (let i = 0; i < instructions.length; i++) {
    text(instructions[i], width / 2, height / 4 + i * 25);
  }
  textFont(font);
}






function keyPressed() {
  switch (gameState) {
    case 'error':
      resetGame();
      return false;
    case 'title':
      if (keyCode === ENTER) {
        gameState = 'start';
        ambientMusic.start();
      }
      return false;
    case 'start':
      if (key === '1' || key === '2') {
        gameMode = key === '1' ? 'singlePlayer' : 'twoPlayer';
        gameState = 'playing';
        resetGame();
      }
      return false;
    case 'playing':
      handlePlayingState();
      return false;
    case 'gameOver':
      if (keyCode === ENTER) {
        gameState = 'start';
      }
      return false;
    case 'victory':
      if (keyCode === ENTER) {
        resetGame();
        gameState = 'start';
      }
      return false;
  }
  return false;
  
}

function handlePlayingState() {
  
  if (gameMode === 'twoPlayer') {
    handleTwoPlayerKeys();
  }


  if (!cameraFollowsMissile && !cameraFollowsDrone) { // Only handle these keys if missile is not active
    debug.log(`camera following drone? ${cameraFollowsDrone} `);
    if (key === 'x') {
      handleXKeyInteraction();
    } else if (isWalking) {
      handleWalkingKeys();
    } else {
      handleShipKeys();
    }
    
     if (key === 'r') {
      astronaut.placeDrillRig();
    }
    
    if (key === 'q') {
      Wingman.spawnWingman();
    }
  }
  
    if (key === 'u') {
      upgradeMenu.toggle();
      return;
    }

    
  if (upgradeMenu.isOpen) {
    upgradeMenu.handleInput(keyCode);
    return;
  }

    
    // Add save and load functionality here F5 and F6
    if (keyIsDown(116)){
      if (GameStateManager.saveGame()) {
        announcer.speak("Game saved",0, 2);
      } else {
        announcer.speak("Failed to save game",0, 2);
      }
    } else if (keyIsDown(117)){
      if (GameStateManager.loadGame()) {
        announcer.speak("Game loaded",0, 2);
      } else {
        announcer.speak("Failed to load game",0, 2);
      }
    }
    
    
    
    
  

  
  
  
  
  ///// New section
  // Debug controls
  if (keyCode === 219 && debug) { 
    debug.toggle();
    return false;
  }
  if (keyCode === 221 && debug && debug.isEnabled) {
    debug.saveLogsToFile();
    return false;
  }
      
  
  // Switch between the 3D and original 2D look
  if (key === 'v') {
    Scene3D.toggle();
  }

  // Always allow missile launch
  if (key === 'w') {
    Missile.launchMissile();
  }

    // Always allow drone launch
  if (key === 'l') {
    Drone.launchDrone();
  }
}

function handleTwoPlayerKeys() {
  const alienActions = {
    '1': { cost: 200, action: () => Alien.createAliens(1) },
    '2': { cost: 500, action: () => Destroyer.spawnDestroyer() },
    '3': { cost: 1000, action: () => Hunter.spawnHunter() },
    '4': { cost: 1000, action: () => Zapper.spawnZapper() },
    '5': { cost: 1000, action: () => Nest.createNests(1) }
  };

  const actionInfo = alienActions[key];
  if (actionInfo && alienEnergy >= actionInfo.cost) {
      actionInfo.action();
      alienEnergy -= actionInfo.cost;
    }   
}

function handleWalkingKeys() {
  
  switch (key) {
    case 's':
      astronaut.placeShield();
      break;
    case 't':
      astronaut.placeTurret();
      break;
    case 'd':
      astronaut.dropBase();
      break;
    case 'e':
       WalkerRobot.spawnWalker(astronaut.pos);
      break;     
  }

  if (keyIsDown(32)) { // Spacebar
    if (!astronaut.isHoldingBombThrow) {
      astronaut.startBombThrow();
    }
  } else if (astronaut.isHoldingBombThrow) {
    astronaut.releaseBombThrow();
  }
}


function handleShipKeys() {
  
  switch (key) {
    case 'a':
      ship.toggleParachute();
      break;
    case ' ':
      ship.shoot();
      break;
    case 'd':
      ship.dropBase();
      break;
    case 'e':
       WalkerRobot.spawnWalker(ship.pos);
      break;
  }
    
  if (keyCode === DOWN_ARROW && !upgradeMenu.isOpen) {
    ship.shootBomb();
  }
}

function toggleWalkingState() {
  if (!isWalking && ship.isLanded) {
    // Exit ship
    isWalking = true;
    astronaut.isInShip = false;
    astronaut.pos = ship.pos.copy();
  astronaut.pos.y = getCachedSurfaceYAtX(astronaut.pos.x) - astronaut.size / 2;
  } else if (isWalking && astronaut.isCloseToShip()) {
    // Enter ship only if close enough
    isWalking = false;
    astronaut.isInShip = true;
    
    // Transfer pod from astronaut to ship if astronaut is carrying it
    if (astronaut.hasGrabbedPod) {
      astronaut.hasGrabbedPod = false;
      ship.hasGrabbedPod = true;
      pod.updatePickupState('ship');
    }
    
    ship.pos.x = astronaut.pos.x;
  ship.pos.y = getCachedSurfaceYAtX(ship.pos.x) - ship.size / 2;
    ship.vel.set(0, 0);
    ship.angle = -PI / 2;
    ship.isLanded = true;
  }
}

function handleXKeyInteraction() {
  if (isWalking) {
    if (astronaut.isCloseToShip()) {
      toggleWalkingState(); // Enter ship
    } else {
      astronaut.checkWalkerInteraction();
    }
  } else {
    toggleWalkingState(); // Exit ship
  }
}


function mousePressed() {
  if (mouseX > 0 && mouseX < width && mouseY > 0 && mouseY < height) {
    let fs = fullscreen();
    fullscreen(!fs);
  }
}

// Scale the fixed-height view to fill the window, letterboxing extreme aspect ratios
function fitCanvasToWindow() {
  const aspect = constrain(windowWidth / windowHeight, MIN_VIEW_ASPECT, MAX_VIEW_ASPECT);
  const viewWidth = Math.round(VIEW_HEIGHT * aspect);
  const cssWidth = Math.min(windowWidth, Math.round(windowHeight * aspect));
  const cssHeight = Math.min(windowHeight, Math.round(windowWidth / aspect));

  resizeCanvas(viewWidth, VIEW_HEIGHT, true);
  pixelDensity(Math.max(0.25, cssHeight / VIEW_HEIGHT * RENDER_DENSITY));
  drawingContext.canvas.style.width = `${cssWidth}px`;
  drawingContext.canvas.style.height = `${cssHeight}px`;
}

function windowResized() {
  fitCanvasToWindow();

  if (gameState === 'playing') {
    updateCamera();
    updateViewBoundaries();
  }

  if (upgradeMenu) {
    upgradeMenu.updateDimensions();
  }
}

function initializeWind() {
  windAngle = random(TWO_PI);
  windForce = random(0, maxWindForce);
  wind = p5.Vector.fromAngle(windAngle).mult(windForce);
}

function generateMoonSurface() {
  moonSurface = [];
  // Terrain regenerated: clear cached height lookups
  if (typeof clearTerrainCache === 'function') clearTerrainCache();
  let x = 0;
  let smoothness = 0;
  const minHeight = height; // Minimum height for the surface

  while (x < worldWidth) {
    if (x % 800 === 0) {
      smoothness = random(0.4, 1.7);
    }
    
    let y;
    if (Math.random() < smoothness) {
      y = noise(x * 0.005) * (height / 2) + height / 2;
    } else {
      y = random(height / 2, minHeight);
    }
    
    // Ensure y is not below minHeight
    y = min(y, minHeight);
    
    moonSurface.push(createVector(x, y));
    // Halve the step size to double the number of points
    x += 10;
  }
  moonSurface.push(createVector(worldWidth, min(random(height / 2, height - 50), minHeight)));
}

function createMoonBase() {
  moonBase = new MoonBase(100, 20); // width: 100, height: 20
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
  } while (abs(podX - playerX) < minDistanceFromPlayer && attempts < maxAttempts);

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

function drawHUD() {
  const leftMargin = 40;
  const topMargin = 20;
  const lineHeight = 20;

  textSize(16);
  textAlign(LEFT);

  // Energy display
  fill(energy < 1500 ? 'red' : 'white');
        if (energy < maxEnergy){
  text(`Energy: ${energy}`, leftMargin, topMargin);
        }else{
  text(`Energy: ${energy} MAX`, leftMargin, topMargin);        
        }
   
  if (energy < 1500 && !soundManager.isPlaying('warning')) {
    soundManager.play('warning');
  }

  // General game info
  fill('white');
  [
    `Money: ${money}`,
    ``,
    `Level: ${level}`,
    `Aliens: ${getTotalAlienCount()}`,
    `Nests: ${Nest.nests.length}`,
    `Plants: ${AlienPlant.plants.length}`,
  `Reeds: ${ (typeof WindReed !== 'undefined' && WindReed.reeds) ? WindReed.reeds.length : 0 }`,
    `Bases: ${MoonBase.moonBases.length}`,
    `Wind: ${Math.round((windForce / maxWindForce) * 100)}%`,

  ].forEach((line, index) => {
    text(line, leftMargin, topMargin + (index + 2) * lineHeight);
  });
  
   // If there is a mission display the info
  if (MissionControl.currentMission) {  
    const timeLeft = MissionControl.getTimeRemaining();
    const missionName = MissionControl.currentMission.charAt(0).toUpperCase() + MissionControl.currentMission.slice(1);
    const missionInfoY = topMargin + 16 * lineHeight;
    
    fill('red');
    if (timeLeft > 0){
    const minutes = Math.floor(timeLeft / 60000);
    const seconds = Math.floor((timeLeft % 60000) / 1000);
    text(`Mission: ${missionName} ${minutes}:${seconds.toString().padStart(2, '0')}`, leftMargin, missionInfoY);
    }else{
        text(`Mission: ${missionName}`, leftMargin, missionInfoY);
    }
    fill('white');
  }

  // Player-specific instructions
if (isWalking) {
  if (astronaut.isCloseToShip()) {
    text('Press X to enter ship', leftMargin, topMargin + 11 * lineHeight);
  }
  text('Press T - turret', leftMargin, topMargin + 12 * lineHeight);
  text('Press S - shield', leftMargin, topMargin + 13 * lineHeight);
  text('Press D - base', leftMargin, topMargin + 14 * lineHeight);
  text('Press R - rig', leftMargin, topMargin + 15 * lineHeight);
} else if (ship.isLanded) {
  text('Press X to exit ship', leftMargin, topMargin + 11 * lineHeight);
  text('Press D - base', leftMargin, topMargin + 12 * lineHeight);
}

  // Two-player mode info
  if (gameMode === 'twoPlayer') {
    const rightMargin = width - 200;
    text(`Alien Energy: ${alienEnergy}`, rightMargin, topMargin);
    [
      "1: Alien (200)",
      "2: Destroyer (500)",
      "3: Hunter (1000)",
      "4: Zapper (1000)",
      "5: Nest (1000)"
    ].forEach((line, index) => {
      text(line, rightMargin, topMargin + (index + 2) * lineHeight);
    });
  }

  if (debug && debug.isEnabled) {
    text(`FPS: ${averageFPS().toFixed(2)}`, 10, height - 10);
  }

}

function createBackgroundGraphics() {
  // Create stars
  for (let i = 0; i < 200; i++) {
    backgroundStars.push({
      x: random(worldWidth),
      y: random(height),
      size: random(1, 3)
    });
  }
  

}

function getMoonSurfaceColor() {
  const cycleEffect = (sin(dayNightCycle * TWO_PI) + 1) / 2; // Range 0 to 1
  return color(
    lerp(MOON_SURFACE_NIGHT[0], MOON_SURFACE_DAY[0], cycleEffect),
    lerp(MOON_SURFACE_NIGHT[1], MOON_SURFACE_DAY[1], cycleEffect),
    lerp(MOON_SURFACE_NIGHT[2], MOON_SURFACE_DAY[2], cycleEffect)
  );
}

function getSkyColor(t) {
  const index = Math.floor(t * 4);
  const fraction = (t * 4) % 1;
  return lerpColor(skyColors[index], skyColors[index + 1], fraction);
}

function updateBackground() {
  dayNightCycle = (dayNightCycle + CYCLE_SPEED) % 1;

  if (random() < shootingStarFrequency) {
    createShootingStar();
  }
  updateShootingStars();
}

function drawBackground() {
  // Draw sky
  if (Scene3D.active) {
    Scene3D.drawSky();
  } else {
    drawFlatSky();
  }

  // Draw the rotating planet image if atEarth is true
  if (atEarth && !Scene3D.active) {
    drawRotatingEarth();
  }

  drawShootingStars();


  drawWindLinesOptimized();

}

// The original single-colour sky, used when 3D graphics are off
function drawFlatSky() {
  background(getSkyColor(dayNightCycle));

  // Calculate cycle-based effects
  const cycleEffect = (sin(dayNightCycle * TWO_PI) + 1) / 2; // Range 0 to 1
  const starBrightness = map(cycleEffect, 0, 1, 255, 0);

  // Draw stars
  if (starBrightness > 10) { // Small threshold to avoid drawing very faint stars
    noStroke();
    fill(255, starBrightness);
    for (const star of backgroundStars) {
      // Only draw stars within view bounds for performance
      if (star.x >= viewLeft && star.x <= viewRight) {
        ellipse(star.x, star.y, star.size);
      }
    }
  }
}

function drawRotatingEarth() {
  push();
  imageMode(CENTER);
  translate(worldWidth / 2, 600); // Translate to the top-right corner
  rotate(gameFrame * 0.0005); // Slow rotation
  image(earthImage, 0, 0); // Draw the image at the rotation center
  pop();
}


function createShootingStar() {
  let startX, startY, angle;
  const direction = random() > 0.5 ? 1 : -1; // Randomly choose direction

  if (direction > 0) {
    // Top-left to bottom-right
    startX = random(viewLeft, viewLeft + (viewRight - viewLeft) / 3);
    startY = random(viewTop, viewTop + (viewBottom - viewTop) / 3);
    angle = radians(random(10, 80));  // Changed to 10-80 degrees
  } else {
    // Top-right to bottom-left
    startX = random(viewRight - (viewRight - viewLeft) / 3, viewRight);
    startY = random(viewTop, viewTop + (viewBottom - viewTop) / 3);
    angle = radians(random(125, 180));  // Changed to 125-180 degrees
  }

  const speed = random(10, 15);
  const length = random(50, 200);
  shootingStars.push({ x: startX, y: startY, speed: speed, angle: angle, length: length });
}

function updateShootingStars() {
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const star = shootingStars[i];
    star.x += cos(star.angle) * star.speed;
    star.y += sin(star.angle) * star.speed;
    star.length = max(0, star.length - star.speed * 0.1);

    if (star.length <= 0 || !isInView({ x: star.x, y: star.y }, 2)) {
      shootingStars.splice(i, 1);
    }
  }
}

function drawShootingStars() {
  for (const star of shootingStars) {
    const cosAngle = cos(star.angle);
    const sinAngle = sin(star.angle);

    if (isInView({ x: star.x, y: star.y }, 2)) {
      push();
      // Pre-calculate values outside loop
      const segmentLength = star.length / 6;
      const cosSegment = cosAngle * segmentLength;
      const sinSegment = sinAngle * segmentLength;
      
      // Draw the fading trail with batched graphics state
      for (let j = 0; j < 6; j++) {
        const alpha = 255 - (j * 28.33); // Optimized: avoid map() call
        const segmentStartX = star.x - cosSegment * j;
        const segmentStartY = star.y - sinSegment * j;
        const segmentEndX = star.x - cosSegment * (j + 1);
        const segmentEndY = star.y - sinSegment * (j + 1);
        
        stroke(200, alpha);
        strokeWeight(2 - j * 0.2);
        line(segmentStartX, segmentStartY, segmentEndX, segmentEndY);
      }
      pop();
    }
  }
}

function drawWindLinesOptimized() {
  push();
  
  const windMagnitude = windForce / maxWindForce; // Normalize to 0-1 range
  const invertedWindAngle = windAngle + PI; // Invert the angle
  const windDirX = cos(invertedWindAngle);
  const windDirY = sin(invertedWindAngle);
  
  noFill();
  stroke(255, 100 * windMagnitude); // Set stroke once for all bands
  
  const amplitude = 100 * windMagnitude; // Pre-calculate amplitude
  const phaseIncrement = 0.02; // Phase increment

  // Define step sizes - scale with screen width for performance
  const stepY = 30;
  const stepX = max(10, width / 120); // Adaptive step: larger screens use bigger steps

  // Define buffer to extend beyond the view boundaries horizontally
  const buffer = amplitude; // Adjust buffer as needed

  // Calculate extended horizontal view boundaries - already accounts for view
  const extendedLeft = viewLeft - buffer;
  const extendedRight = viewRight + buffer;

  // Draw swirling gas bands
  for (let y = -30; y <= height; y += stepY) {
    beginShape();

    // No need for isInView check - we already constrain x to visible range
    for (let x = extendedLeft; x <= extendedRight; x += stepX) {
      // Project the point onto the inverted wind direction
      const proj = x * windDirX + y * windDirY;

      // Calculate phase based on projection and frame count
      const phase = proj * 0.01 + gameFrame * phaseIncrement;

      // Calculate offset in inverted wind direction
      const offset = sin(phase) * amplitude;
      const xOffset = offset * windDirX;
      const yOffset = offset * windDirY;

      vertex(x + xOffset, y + yOffset);
    }

    endShape();
  }
  
  pop();
}



function displayGameOver() {
  if (ship.hasGrabbedPod) {
    pod.carrierKilled(ship.pos.copy());
    ship.hasGrabbedPod = false;
    debug.log("Released pod");
  }
  
  
  if (!gameOverSoundPlayed) {
    RuinedShip.createFromShip(ship);   
    windSound.stop();
    soundManager.stop('shipThrust');
    soundManager.stop('warning');
    announcer.dispose();
    soundManager.play('gameOver');
    gameOverSoundPlayed = true;
    
    cameraOffset = 0; // Center the camera
    updateViewBoundaries(); // Recalculate viewLeft, viewRight, etc. 
  }
  
  drawBackground();
  fill(255);
  textSize(80);
  textAlign(CENTER, CENTER);
  text('Game over', width / 2, height / 2-100);
  textSize(40);
  text(`Level: ${level}`, width / 2, height / 2+40);
  textSize(16);
  text('Press ENTER', width / 2, height / 2 + 80);
  
}


function victory() {
  
  if (ship.hasGrabbedPod) {
    pod.carrierKilled(ship.pos.copy());
    ship.hasGrabbedPod = false;
    debug.log("Released pod");
  }
  
  
  if (!gameOverSoundPlayed) {
    RuinedShip.createFromShip(ship);   
    soundManager.stop('shipThrust');
    soundManager.stop('warning');
    //announcer.stop();
    announcer.dispose();
    gameOverSoundPlayed = true;
  }
  
  background(0);
  
    // Slowly rotating planet image
  push();
    translate(width/2, height/2); // Translate to the top-right corner
  imageMode(CENTER);
  rotate(gameFrame * 0.0005); // Slow rotation
  image(earthImage, 0, 0); // Draw the image at the rotation center
  pop();
  
  textSize(80);
  textAlign(CENTER, CENTER);
  text('Congratulations Commander', width / 2, height / 2-100);
  text('You have saved Earth!', width / 2, height / 2);
  textSize(40);
  text(`Level: ${level}`, width / 2, height / 2+80);
  textSize(16);
  text('Press ENTER', width / 2, height / 2 + 120);
}

function startNewLevel() {
  soundManager.reset();
  level++;
  soundManager.play('nextLevel');
    ambientMusic.newLevel();
  

  if (level > 5 && !alienQueen.hasDied){ 
    alienQueen.appearOnPlanet();   //from level 6 the queen apears
  }

  if (level > 9 && alienQueen.hasDied && !alienKing.hasDied){ 
    alienKing.appearOnPlanet();   //if queen is dead the the King can apear
  }

  
  // Base number of aliens to spawn
  let totalAliens = 8 + level * 2;
  
  // Calculate percentages for special aliens
  let destroyerChance = Math.min(3 + level, 10); // Starts at 4%, caps at 10%
  let hunterChance = Math.min(3 + level, 10); // Starts at 4%, caps at 10%
  let zapperChance = Math.min(2+ level, 10); // Starts at 3%, caps at 10%
  
  // Spawn special aliens
  let destroyersToSpawn = Math.floor(totalAliens * (destroyerChance / 100));
  let huntersToSpawn = Math.floor(totalAliens * (hunterChance / 100));
  let zappersToSpawn = Math.floor(totalAliens * (zapperChance / 100));
  
  // Spawn regular aliens for the remaining slots
  let regularAliensToSpawn = totalAliens - (destroyersToSpawn + huntersToSpawn + zappersToSpawn);
  
  // Spawn the aliens
  Alien.createAliens(regularAliensToSpawn);
  for (let i = 0; i < destroyersToSpawn; i++) Destroyer.spawnDestroyer();
  for (let i = 0; i < huntersToSpawn; i++) Hunter.spawnHunter();
  for (let i = 0; i < zappersToSpawn; i++) Zapper.spawnZapper();

  money += 3000; // Bonus for completing a level
  initializeWind(); // Change wind for the new level
  announcer.speak(`Level ${level}. The wind force changed to ${Math.round((wind.mag() / maxWindForce) * 100)}%.`,0, 2, 3000);
  
  showLevelTransition = true;
  levelTransitionTimer = 3000; // 3 seconds

  GameTimer.create('levelTransition', () => {
    showLevelTransition = false;
    levelTransitionTimer = 0;
  }, 3000);
  
  
}

function displayLevelTransition() {
  if (showLevelTransition) {
    fill(0, 0, 0, 50); // Semi-transparent black background
    rect(0, 0, width, height);
    
    fill(255);
    textAlign(CENTER, CENTER);
    textSize(60);
    text(`Level ${level}`, width / 2, height / 2 - 60);
  }
}

//helper functions

function distToSegment(p, v, w) {
  let l2 = p5.Vector.sub(w, v).magSq();
  if (l2 == 0) return p5.Vector.dist(p, v);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = constrain(t, 0, 1);
  let proj = p5.Vector.add(v, p5.Vector.sub(w, v).mult(t));
  return p5.Vector.dist(p, proj);
}

// Optimized version that returns squared distance (avoids sqrt)
// Use when comparing distance to threshold: distToSegmentSq(p,v,w) < threshold*threshold
function distToSegmentSq(p, v, w) {
  const dx = w.x - v.x;
  const dy = w.y - v.y;
  const l2 = dx * dx + dy * dy;
  
  if (l2 === 0) {
    const pdx = p.x - v.x;
    const pdy = p.y - v.y;
    return pdx * pdx + pdy * pdy;
  }
  
  let t = ((p.x - v.x) * dx + (p.y - v.y) * dy) / l2;
  t = constrain(t, 0, 1);
  
  const projX = v.x + dx * t;
  const projY = v.y + dy * t;
  const distX = p.x - projX;
  const distY = p.y - projY;
  
  return distX * distX + distY * distY;
}

function getSurfaceYAtX(x) {
  // Ensure x is within world bounds
  x = ((x % worldWidth) + worldWidth) % worldWidth;
  
  for (let i = 0; i < moonSurface.length - 1; i++) {
    let start = moonSurface[i];
    let end = moonSurface[i + 1];
    if (x >= start.x && x < end.x) {
      let t = (x - start.x) / (end.x - start.x);
      return lerp(start.y, end.y, t);
    }
  }
  return height; 
}

// --- Terrain height caching layer ---
// We frequently query getSurfaceYAtX(x) for many entities each frame. Most
// queries hit nearby / identical x positions (entities move slowly). We add a
// small-resolution cache so repeated lookups are O(1) instead of looping the
// moonSurface array every time.
const TERRAIN_CACHE_RESOLUTION = 10; // pixels per bucket
const terrainCache = new Map();

function getCachedSurfaceYAtX(x) {
  if (x == null || isNaN(x)) return height;
  
  // Ensure x is within world bounds
  x = ((x % worldWidth) + worldWidth) % worldWidth;
  
  // Identify surrounding cache buckets for interpolation
  const baseBucket = Math.floor(x / TERRAIN_CACHE_RESOLUTION) * TERRAIN_CACHE_RESOLUTION;
  let nextBucket = baseBucket + TERRAIN_CACHE_RESOLUTION;
  
  // Handle world wrapping for nextBucket to ensure cache keys are always in bounds
  if (nextBucket >= worldWidth) {
    nextBucket = nextBucket % worldWidth;
  }

  // Fetch (or compute & cache) both bucket heights
  let y1 = terrainCache.get(baseBucket);
  if (y1 === undefined) {
    y1 = getSurfaceYAtX(baseBucket);
    terrainCache.set(baseBucket, y1);
  }
  
  let y2 = terrainCache.get(nextBucket);
  if (y2 === undefined) {
    y2 = getSurfaceYAtX(nextBucket);
    terrainCache.set(nextBucket, y2);
  }

  // Interpolate smoothly between cached buckets
  const t = (x - baseBucket) / TERRAIN_CACHE_RESOLUTION;
  return lerp(y1, y2, constrain(t, 0, 1));
}

function clearTerrainCache() {
  Scene3D.terrainChanged();
  terrainCache.clear();
}

// Optional maintenance if desired in future (kept minimal now):
// function maintainTerrainCache(maxSize = 1500) {
//   if (terrainCache.size > maxSize) terrainCache.clear();
// }

function isOutOfBounds(pos) {
  return pos.x < 0 || pos.x > worldWidth || pos.y < 0 || pos.y > height;
}
