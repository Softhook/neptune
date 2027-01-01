const FPS_UPDATE_INTERVAL = 1000;
let frameRates = [];
let lastFPSUpdateTime = 0;
let avgFPS = 0;

function drawHUD() {
  const leftMargin = 40;
  const topMargin = 20;
  const lineHeight = 20;

  textSize(16);
  textAlign(LEFT);

  // Energy display
  fill(energy < lowEnergy ? 'red' : 'white');
  if (energy < maxEnergy) {
    text(`Energy: ${energy}`, leftMargin, topMargin);
  } else {
    text(`Energy: ${energy} MAX`, leftMargin, topMargin);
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
    `Reeds: ${WindReed.reeds.length}`,
    `Bases: ${MoonBase.moonBases.length}`,
    `Wind: ${Math.round((windForce / maxWindForce) * 100)}%`
  ].forEach((line, index) => {
    text(line, leftMargin, topMargin + (index + 2) * lineHeight);
  });

  // If there is a mission display the info
  if (MissionControl.currentMission) {
    const timeLeft = MissionControl.getTimeRemaining();
    const missionName = MissionControl.currentMission.charAt(0).toUpperCase() + MissionControl.currentMission.slice(1);
    const missionInfoY = topMargin + 16 * lineHeight;

    fill('red');
    if (timeLeft > 0) {
      const minutes = Math.floor(timeLeft / 60000);
      const seconds = Math.floor((timeLeft % 60000) / 1000);
      text(`Mission: ${missionName} ${minutes}:${seconds.toString().padStart(2, '0')}`, leftMargin, missionInfoY);
    } else {
      text(`Mission: ${missionName}`, leftMargin, missionInfoY);
    }
    fill('white');
  }

  // Player-specific instructions
  if (isWalking) {
    if (astronaut.isCloseToShip()) {
      text('Press X to enter ship', leftMargin, topMargin + 11 * lineHeight);
    }
    if (isUnderground(astronaut.pos)) return; // There is no room to build
    text('Press T - turret', leftMargin, topMargin + 12 * lineHeight);
    text('Press S - shield', leftMargin, topMargin + 13 * lineHeight);
    if (!waterDepth(astronaut.pos.x)) text('Press D - base', leftMargin, topMargin + 14 * lineHeight);
    text('Press R - rig', leftMargin, topMargin + 15 * lineHeight);
  } else if (ship.isLanded) {
    text('Press X to exit ship', leftMargin, topMargin + 11 * lineHeight);
    if (!waterDepth(ship.pos.x) && !isUnderground(ship.pos)) text('Press D - base', leftMargin, topMargin + 12 * lineHeight);
  }

  // Two-player mode info
  if (gameMode === 'twoPlayer') {
    const rightMargin = width - 200;
    text(`Alien Energy: ${alienEnergy}`, rightMargin, topMargin);
    ['1: Alien (200)', '2: Destroyer (500)', '3: Hunter (1000)', '4: Zapper (1000)', '5: Nest (1000)'].forEach((line, index) => {
      text(line, rightMargin, topMargin + (index + 2) * lineHeight);
    });
  }

  if (debug.isEnabled) {
    text(`FPS: ${averageFPS().toFixed(2)}`, 10, height - 10);
  }
}

function drawPodIndicator() {
  if (!pod) return;

  // Don't show indicator if pod is picked up by ship or astronaut
  if (pod.pickedUpByShip || pod.pickedUpByAstronaut) return;

  const podScreenPos = screenSpot(pod.pos);

  // Determine the reference position based on camera mode
  let playerPos;
  if (cameraFollowsMissile && activeMissile && activeMissile.active) {
    playerPos = activeMissile.pos;
  } else if (cameraFollowsDrone && activeDrone && activeDrone.active) {
    playerPos = activeDrone.pos;
  } else {
    playerPos = thePlayer().pos;
  }

  const playerScreenPos = screenSpot(playerPos);

  // Check if pod is off-screen
  if (podScreenPos.x < 0 || podScreenPos.x > width || podScreenPos.y < 0 || podScreenPos.y > height) {
    const angle = atan2(podScreenPos.y - playerScreenPos.y, podScreenPos.x - playerScreenPos.x);

    // Calculate indicator position at screen edge
    const indicatorPos = createVector(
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

function averageFPS() {
  frameRates.push(frameRate()); // Always push the current frame rate
  if (millis() - lastFPSUpdateTime > FPS_UPDATE_INTERVAL) {
    // Time to update average?
    if (frameRates.length > 0) {
      const sum = frameRates.reduce((a, b) => a + b, 0);
      avgFPS = sum / frameRates.length;
      frameRates = []; // Reset the array for the next interval
    }
    lastFPSUpdateTime = millis();
  }
  return avgFPS;
}
