const CYCLE_SPEED = 0.00002; // How much of a day passes each step

function getTimeOfDay() {
  const cyclePosition = dayNightCycle * 4; // Multiply by 4 because we have 4 phases

  if (cyclePosition < 1) {
    return 'NIGHT';
  } else if (cyclePosition < 2) {
    return 'DAWN';
  } else if (cyclePosition < 3) {
    return 'DAY';
  } else {
    return 'DUSK';
  }
}

function initializeWind() {
  windAngle = random(TWO_PI);
  windForce = random(0, maxWindForce);
  wind = p5.Vector.fromAngle(windAngle).mult(windForce);
}

function createBackgroundStars() {
  backgroundStars = [];
  for (let i = 0; i < 200; i++) {
    backgroundStars.push({
      x: random(worldWidth),
      y: random(height),
      size: random(1, 3)
    });
  }
}

function updateBackground() {
  dayNightCycle = (dayNightCycle + CYCLE_SPEED) % 1;

  if (random() < shootingStarFrequency) {
    createShootingStar();
  }
  updateShootingStars();
}

function drawBackground() {
  Scene3D.drawSky();
  drawWindLinesOptimized();
}

function createShootingStar() {
  let startX, startY, angle;
  const direction = random() > 0.5 ? 1 : -1; // Randomly choose direction

  if (direction > 0) {
    // Top-left to bottom-right
    startX = random(viewLeft, viewLeft + (viewRight - viewLeft) / 3);
    startY = random(viewTop, viewTop + (viewBottom - viewTop) / 3);
    angle = radians(random(10, 80)); // Changed to 10-80 degrees
  } else {
    // Top-right to bottom-left
    startX = random(viewRight - (viewRight - viewLeft) / 3, viewRight);
    startY = random(viewTop, viewTop + (viewBottom - viewTop) / 3);
    angle = radians(random(125, 180)); // Changed to 125-180 degrees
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
