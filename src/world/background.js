const CYCLE_SPEED = 0.00002; // How much of a day passes each step
const NIGHT = [0, 0, 0];
const DAWN = [255, 200, 100];
const DAY = [135, 206, 235];
const DUSK = [255, 100, 100];
let skyColors; // The colours above in order, made in setup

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

  if (!Scene3D.active) drawShootingStars();
  drawWindLinesOptimized();
}

// The original single-colour sky, used when 3D graphics are off
function drawFlatSky() {
  background(getSkyColor(dayNightCycle));

  // Calculate cycle-based effects
  const cycleEffect = (sin(dayNightCycle * TWO_PI) + 1) / 2; // Range 0 to 1
  const starBrightness = map(cycleEffect, 0, 1, 255, 0);

  // Draw stars
  if (starBrightness > 10) {
    // Small threshold to avoid drawing very faint stars
    noStroke();
    fill(255, starBrightness);
    for (const star of backgroundStars) {
      // Only draw stars within view bounds for performance
      const x = wrapX(star.x);
      if (x >= viewLeft && x <= viewRight) {
        ellipse(x, star.y, star.size);
      }
    }
  }
}

function drawRotatingEarth() {
  push();
  imageMode(CENTER);
  translate(wrapX(worldWidth / 2), 600);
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
        const alpha = 255 - j * 28.33; // Optimized: avoid map() call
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
