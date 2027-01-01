class Storm {
  constructor() {
    this.isActive = false;
    this.isWarning = false;
    this.warningDuration = 180; // 3 seconds
    this.stormDuration = 1800; // 30 seconds total
    this.fadeDuration = 180; // 3-second visual fade-out
    this.windFadeInDuration = 180; // 3 seconds to reach max wind
    this.windFadeOutDuration = 180; // 3 seconds to fade wind out
    this.alpha = 0;
    this.maxWindForce = 0.01;
    this.previousWindForce = 0;
    this.visibility = 1;
    this.stormProbability = 0.00001; // Halved from 0.00002
    this.warningTimer = 0;
    this.windFadeInTimer = 0;
    this.windFadeOutTimer = 0;
  }

  activate() {
    this.previousWindForce = windForce;
    this.isWarning = true;
    this.warningTimer = this.warningDuration;
    this.isActive = false;
    this.alpha = 0;
    announcer.speak('Storm warning!', 0, 2);
  }

  update() {
    if (!this.isActive && !this.isWarning && random() < this.stormProbability) {
      this.activate();
    }

    if (this.isWarning) {
      this.warningTimer--;
      if (this.warningTimer <= 0) {
        this.startStorm();
      }
    }

    if (this.isActive) {
      this.stormTimer--;

      // Wind force increases in first 3 seconds
      if (this.windFadeInTimer > 0) {
        const t = 1 - this.windFadeInTimer / this.windFadeInDuration;
        windForce = lerp(this.previousWindForce, this.maxWindForce, t);
        this.windFadeInTimer--;
      }

      // Wind force decreases in last 3 seconds
      if (this.windFadeOutTimer > 0) {
        const t = this.windFadeOutTimer / this.windFadeOutDuration;
        windForce = lerp(this.previousWindForce, this.maxWindForce, t);
        this.windFadeOutTimer--;
      }

      // Start fade-out when nearing end
      if (this.stormTimer === this.windFadeOutDuration) {
        this.windFadeOutTimer = this.windFadeOutDuration;
      }

      this.updateAlpha();

      if (this.stormTimer <= 0) {
        this.deactivate();
      }
    }
  }

  startStorm() {
    this.isWarning = false;
    this.isActive = true;
    this.stormTimer = this.stormDuration;
    this.windFadeInTimer = this.windFadeInDuration;
    this.windFadeOutTimer = 0;
  }

  updateAlpha() {
    if (this.isWarning) {
      this.alpha = map(this.warningTimer, this.warningDuration, 0, 0, 255);
    } else if (this.isActive) {
      if (this.windFadeInTimer > 0) {
        this.alpha = map(this.windFadeInTimer, this.windFadeInDuration, 0, 0, 255);
      } else if (this.windFadeOutTimer > 0) {
        this.alpha = map(this.windFadeOutTimer, this.windFadeOutDuration, 0, 255, 0);
      } else {
        this.alpha = 255;
      }
    }
    this.visibility = map(this.alpha, 0, 255, 1, 0.3);
  }

  draw() {
    if (!Scene3D.active && (this.isWarning || this.isActive)) {
      this.drawBackgroundTint();
    }
  }

  drawBackgroundTint() {
    fill(100, 50, 50, this.alpha * 0.3);
    rect(viewLeft - 50, 0, width + 100, height);
  }

  deactivate() {
    this.isActive = false;
    windForce = this.previousWindForce;
  }
}
