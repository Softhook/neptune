function isInView(pos, size) {
  return pos.x + size > viewLeft && pos.x - size < viewRight && pos.y + size > viewTop && pos.y - size < viewBottom;
}

// The colours of health bars, which are less vivid in 3D
function fillHealth() {
  if (Scene3D.active) fill(146, 152, 92);
  else fill(0, 255, 0);
}

function fillDamage() {
  if (Scene3D.active) fill(128, 38, 28);
  else fill(255, 0, 0);
}

function drawInView(things, sizeOf = thing => thing.size) {
  for (const thing of things) if (isInView(thing.pos, sizeOf(thing))) drawAt(thing.pos, () => thing.draw());
}

// Where something in the world is on screen. In 3D the camera may have moved in, or round to one side
function screenSpot(pos) {
  return (Scene3D.active && Scene3D.spotOf(pos)) || { x: pos.x - cameraOffset, y: pos.y, scale: 1 };
}

// Runs draw, moving and resizing what it draws around pos to match the 3D picture
function drawAt(pos, draw) {
  const spot = Scene3D.active && Scene3D.spotOf(pos);
  if (!spot) {
    draw();
    return;
  }
  push();
  translate(spot.x + cameraOffset - pos.x * spot.scale, spot.y - pos.y * spot.scale);
  scale(spot.scale);
  draw();
  pop();
}

function updateCamera() {
  let target = thePlayer();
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

  drawSurface(cameraShake.x, cameraShake.y); // In 3D this draws everything, and the calls below add only their 2D extras
  noStroke();
  if (!Scene3D.active) drawClusterOverlays();

  RuinedBase.drawAll();
  RuinedShip.drawAll();
  MoonBase.drawAll();

  drawInView(turrets);

  AlienPlant.drawPlants();
  Nest.drawNests();
  AlienFortress.drawFortresses();
  WindReed.drawReeds();

  if (alienQueen) alienQueen.draw();
  if (alienKing) alienKing.draw();

  Particle.drawParticles();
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

  drawInView(bombs);
  drawInView(explosions, explosion => explosion.currentSize);

  MissionControl.draw();
  methaneBlizzard.draw();
  heliumBlizzard.draw();
  rainbowrain.draw();
  storm.draw();
  quantumStorm.draw();
  eclipse.draw();
  lightningStorm.draw();

  pop();

  if (Scene3D.active) Scene3D.drawLens();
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

// The world stays behind the message, where the ship went down. The explosion comes first
function drawGameOver() {
  push();
  translate(-cameraOffset, 0);
  drawBackground();
  drawSurface();
  Particle.drawParticles();
  drawInView(explosions, explosion => explosion.currentSize);
  pop();
  if (Scene3D.active) Scene3D.drawLens();
  if (gameFrame - gameOverAt > GAME_OVER_DELAY) Menus.gameOver();
}
