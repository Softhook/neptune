function isInView(pos, size) {
  return pos.x + size > viewLeft && pos.x - size < viewRight && pos.y + size > viewTop && pos.y - size < viewBottom;
}

function updateCamera() {
  let target = isWalking ? astronaut : ship;
  if (cameraFollowsMissile && activeMissile && activeMissile.active) {
    target = activeMissile;
  } else if (cameraFollowsDrone && activeDrone && activeDrone.active) {
    target = activeDrone;
  }
  cameraOffset = target.pos.x - width / 2;
  wrapWorld();
}

function updateViewBoundaries() {
  viewLeft = cameraOffset;
  viewRight = cameraOffset + width;
  viewTop = 0;
  viewBottom = height;
}

// Scale the fixed-height view to fill the window, letterboxing extreme aspect ratios
function fitCanvasToWindow() {
  const aspect = constrain(windowWidth / windowHeight, MIN_VIEW_ASPECT, MAX_VIEW_ASPECT);
  const viewWidth = Math.round(VIEW_HEIGHT * aspect);
  const cssWidth = Math.min(windowWidth, Math.round(windowHeight * aspect));
  const cssHeight = Math.min(windowHeight, Math.round(windowWidth / aspect));

  resizeCanvas(viewWidth, VIEW_HEIGHT, true);
  pixelDensity(Math.max(0.25, (cssHeight / VIEW_HEIGHT) * RENDER_DENSITY));
  drawingContext.canvas.style.width = `${cssWidth}px`;
  drawingContext.canvas.style.height = `${cssHeight}px`;
}

function windowResized() {
  fitCanvasToWindow();

  if (gameState === 'playing') {
    updateCamera();
    updateViewBoundaries();
  }
}

function drawGame() {
  push();

  const cameraShake = p5.Vector.add(earthquakeManager.cameraShake, tectonicShiftManager.cameraShake);
  MapLabel.cameraShakeY = cameraShake.y;
  translate(-cameraOffset + cameraShake.x, cameraShake.y);

  drawBackground();

  magneticStorm.draw();

  drawSurface(cameraShake.x, cameraShake.y);
  noStroke();
  if (!Scene3D.active) drawClusterOverlays();

  RuinedBase.drawAll();
  RuinedShip.drawAll();
  MoonBase.drawAll();

  for (const turret of turrets) {
    if (isInView(turret.pos, turret.size)) {
      turret.draw();
    }
  }

  AlienPlant.drawPlants();
  Nest.drawNests();
  AlienFortress.drawFortresses();
  WindReed.drawReeds();

  if (alienQueen) alienQueen.draw();
  if (alienKing) alienKing.draw();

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

  for (const bomb of bombs) {
    if (isInView(bomb.pos, bomb.size)) {
      bomb.draw();
    }
  }

  for (const explosion of explosions) {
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

  MapLabel.drawBottomOverlay();

  if (Scene3D.active) {
    // A hard shadow keeps white text readable against pale skies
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

// The world stays behind the message, where the ship went down
function drawGameOver() {
  push();
  translate(-cameraOffset, 0);
  drawBackground();
  drawSurface();
  if (Scene3D.active) Scene3D.drawForeground();
  pop();
  Menus.gameOver();
}
