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
  Shield.updateShields();
  Alien.updateAliens();
  AlienWorm.updateWorms();
  AlienPlant.update();
  WindReed.updateReeds();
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
    debug.log('Player died');
    GameTimer.clearAllTimers();
  } else if (energy < lowEnergy && !soundManager.isPlaying('warning')) {
    soundManager.play('warning');
  }

  Wingman.updateWingmen();

  if (!MissionControl.currentMission && random() < 0.00005) {
    // Adjust probability as needed
    MissionControl.startRandomMission();
  }

  MissionControl.update();
  magneticStorm.update();

  if (Alien.aliens.length <= 1 && !alienKing.hasDied) {
    startNewLevel(); // If all Aliens are destroyed and its not the end of the game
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

function getTotalAlienCount() {
  return flyingAliens().length;
}

function updateEnergyFactorBasedOnAliens() {
  const percentageRemaining = (Alien.aliens.length / Alien.MAX_ALIENS) * 100;

  const minFactor = 0.5; //
  const maxFactor = 6;
  let energyFactor = minFactor + (percentageRemaining / 100) * (maxFactor - minFactor);

  energyFactor = Math.max(minFactor, Math.min(maxFactor, energyFactor));
  ambientMusic.setEnergyFactor(energyFactor);
}

function startNewLevel() {
  soundManager.stopAll();
  level++;
  soundManager.play('nextLevel');
  ambientMusic.newLevel();

  if (level > 5 && !alienQueen.hasDied) {
    alienQueen.appearOnPlanet(); //from level 6 the queen apears
  }

  if (level > 9 && alienQueen.hasDied && !alienKing.hasDied) {
    alienKing.appearOnPlanet(); //if queen is dead the the King can apear
  }

  // Base number of aliens to spawn
  const totalAliens = 8 + level * 2;

  // Calculate percentages for special aliens
  const destroyerChance = Math.min(3 + level, 10); // Starts at 4%, caps at 10%
  const hunterChance = Math.min(3 + level, 10); // Starts at 4%, caps at 10%
  const zapperChance = Math.min(2 + level, 10); // Starts at 3%, caps at 10%

  // Spawn special aliens
  const destroyersToSpawn = Math.floor(totalAliens * (destroyerChance / 100));
  const huntersToSpawn = Math.floor(totalAliens * (hunterChance / 100));
  const zappersToSpawn = Math.floor(totalAliens * (zapperChance / 100));

  // Spawn regular aliens for the remaining slots
  const regularAliensToSpawn = totalAliens - (destroyersToSpawn + huntersToSpawn + zappersToSpawn);

  // Spawn the aliens
  Alien.createAliens(regularAliensToSpawn);
  for (let i = 0; i < destroyersToSpawn; i++) Destroyer.spawnDestroyer();
  for (let i = 0; i < huntersToSpawn; i++) Hunter.spawnHunter();
  for (let i = 0; i < zappersToSpawn; i++) Zapper.spawnZapper();

  money += 3000; // Bonus for completing a level
  initializeWind(); // Change wind for the new level
  announcer.speak(`Level ${level}. The wind force changed to ${Math.round((wind.mag() / maxWindForce) * 100)}%.`, 0, 2, 3000);

  showLevelTransition = true;
  levelTransitionTimer = 3000; // 3 seconds

  GameTimer.create(
    'levelTransition',
    () => {
      showLevelTransition = false;
      levelTransitionTimer = 0;
    },
    3000
  );
}

// What is left to do once the player has won or lost
function endGame() {
  if (ship.hasGrabbedPod) {
    pod.carrierKilled(ship.pos.copy());
    ship.hasGrabbedPod = false;
  }
  RuinedShip.createFromShip(ship);
  soundManager.stop('shipThrust');
  soundManager.stop('warning');
  announcer.dispose();
  if (gameState === 'gameOver') {
    windSound.stop();
    soundManager.play('gameOver');
  }
}
