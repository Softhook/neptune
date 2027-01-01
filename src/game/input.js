function keyPressed() {
  wakeAudio();
  if (handleSavingKeys()) return false;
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

// F5 saves and F6 loads. Macs keep those keys for themselves unless Fn is held, so Shift (16) with S or L does the same.
// A game can be loaded from any screen, but only saved while playing. Returns whether the key was one of these
function handleSavingKeys() {
  const saves = keyCode === 116 || (key === 'S' && keyIsDown(16)), loads = keyCode === 117 || (key === 'L' && keyIsDown(16));
  if (!(saves || loads) || gameState === 'loading' || gameState === 'error') return false;
  if (saves && gameState === 'playing') {
    announce(GameStateManager.saveGame() ? 'Game saved' : 'Failed to save game');
  } else if (loads) {
    const before = gameState;
    if (!GameStateManager.hasSave()) {
      announce('There is no saved game');
    } else if (GameStateManager.loadGame()) {
      if (before !== 'playing') {
        introMusic = false;
        soundManager.stopAll();
        windSound.start();
        ambientMusic.start();
      }
      announce('Game loaded');
    } else {
      gameState = before;
      announce('Failed to load game');
    }
  }
  return true;
}

// Says something, and shows it for two seconds
function announce(words) {
  notice = { words, until: gameFrame + 120 };
  announcer.speak(words, 0, 2);
}

function handlePlayingState() {
  if (key === 'u') {
    upgradeMenu.toggle();
    return;
  }

  if (upgradeMenu.isOpen) {
    upgradeMenu.handleInput(keyCode);
    return;
  }

  if (gameMode === 'twoPlayer') {
    handleTwoPlayerKeys();
  }

  if (!cameraFollowsMissile && !cameraFollowsDrone) {
    // Only handle these keys if missile is not active
    debug.log(`camera following drone? ${cameraFollowsDrone} `);
    if (key === 'x') {
      handleXKeyInteraction();
    } else if (isUnderground(thePlayer().pos) && 'strde'.includes(key)) {
      announce('There is no room to build in here');
    } else if (isWalking) {
      handleWalkingKeys();
    } else {
      handleShipKeys();
    }

    if (key === 'q') {
      Wingman.spawnWingman();
    }
  }

  // Debug controls
  if (keyCode === 219) {
    debug.toggle();
    return false;
  }
  if (keyCode === 221 && debug.isEnabled) {
    debug.saveLogsToFile();
    return false;
  }

  // Switch between the 3D and original 2D look
  if (key === 'v') {
    Scene3D.toggle();
  }

  // Another design for the ship, which only the 3D look shows
  if (key === 'c' && Scene3D.active) {
    announce(`Ship: ${Ships3D.next()}`);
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
    1: { cost: 200, action: () => Alien.createAliens(1) },
    2: { cost: 500, action: () => Destroyer.spawnDestroyer() },
    3: { cost: 1000, action: () => Hunter.spawnHunter() },
    4: { cost: 1000, action: () => Zapper.spawnZapper() },
    5: { cost: 1000, action: () => Nest.createNests(1) }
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
    case 'r':
      astronaut.placeDrillRig();
      break;
    case 'd':
      astronaut.dropBase();
      break;
    case 'e':
      WalkerRobot.spawnWalker(astronaut.pos);
      break;
  }

  if (keyIsDown(32)) {
    // Spacebar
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

  if (keyCode === DOWN_ARROW) {
    ship.shootBomb();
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

function toggleWalkingState() {
  if (!isWalking && ship.isLanded) {
    // Exit ship
    isWalking = true;
    astronaut.isInShip = false;
    astronaut.pos = ship.pos.copy();
    astronaut.pos.y = groundUnder(ship.pos) - astronaut.size / 2;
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
    ship.pos.y = groundUnder(astronaut.pos) - ship.size / 2;
    ship.vel.set(0, 0);
    ship.angle = -PI / 2;
    ship.isLanded = true;
  }
}

function mousePressed() {
  if (mouseX > 0 && mouseX < width && mouseY > 0 && mouseY < height) {
    const fs = fullscreen();
    fullscreen(!fs);
  }
}
