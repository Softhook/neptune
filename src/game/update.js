function updateGame() {
  if (upgradeMenu.isOpen) {
    return; // If the upgrade menu is open, don't update the game state
  }

  updateSea();
  updateFallingRock();
  Meteor.updateMeteors();
  DiamondRain.updateDiamonds();
  Missile.updateMissile();
  Drone.updateDrone();
  RuinedBase.updatePositions();

  windSound.setWindForce(windForce);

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
  keepAliensOutOfRock();
  AlienWorm.updateWorms();
  AlienPlant.update();
  WindReed.updateReeds();
  Nest.updateNests();
  AlienFortress.updateFortresses();
  MoonBase.updateAll();
  Turret.updateTurrets();
  Bullet.updateBullets();
  Bomb.updateBombs();
  Explosion.updateExplosions();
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

  followGround();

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
  GameTimer.create(
    'levelTransition',
    () => (showLevelTransition = false),
    3000
  );
}

// The hole a ship makes when it is destroyed on the ground, deeper the faster it came down. A base takes the blow itself
function digImpactCrater() {
  const ground = groundUnder(ship.pos);
  if (isWalking || ship.findBaseUnder() || ship.pos.y + ship.size / 2 < ground - 4) return;
  if (isUnderground(ship.pos)) {
    digRock(ship.pos, 32);
    return;
  }
  const speed = Math.min(ship.vel.mag(), 10), soft = submersion(ship) ? 0.5 : 1; // Water breaks the fall
  digCrater(ship.pos.x, 140 + speed * 12, (62 + speed * 7) * soft);
  settleOnSurface();
  for (let i = 0; i < 46 * soft; i++) { // Earth thrown out of it
    const vel = p5.Vector.fromAngle(-HALF_PI + random(-0.95, 0.95), random(1, 4.2));
    Particle.create(createVector(ship.pos.x + random(-25, 25), ground - 4), vel, random(6, 22), random(35, 95), color(random(52, 92)));
  }
}

// For looks only: everything else has stopped by now, so nothing can be hurt
function blowUpPlayer() {
  gameOverAt = gameFrame;
  cameraFollowsMissile = cameraFollowsDrone = false; // Look at the player, wherever the camera was
  updateCamera();
  updateViewBoundaries();

  const { pos } = thePlayer();
  explosions.push(new Explosion(pos, 190, color(225, 96, 34), color(240, 180, 96)));
  for (let i = 1; i <= 4; i++) {
    const near = createVector(pos.x + random(-45, 45), pos.y + random(-45, 20));
    GameTimer.after(i * 170, () => explosions.push(new Explosion(near, random(60, 110), color(220, 80, 30), color(90, 80, 75))));
  }
  for (let i = 0; i < 70; i++) {
    const smoke = i % 3 > 0, vel = p5.Vector.fromAngle(random(TWO_PI), smoke ? random(0.2, 1.3) : random(1.5, 4.5));
    if (smoke) vel.y -= 0.35; // It rises
    Particle.create(pos, vel, smoke ? random(16, 38) : random(4, 9), random(60, 150), smoke ? color(random(28, 62)) : color(214, 104, 38));
  }
  soundManager.play('missileImpact');
}

// What is left to do once the player has won or lost
function endGame() {
  if (ship.hasGrabbedPod) {
    pod.carrierKilled(ship.pos.copy());
    ship.hasGrabbedPod = false;
  }
  if (gameState === 'gameOver') {
    blowUpPlayer();
    digImpactCrater(); // The wreck then falls into it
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
