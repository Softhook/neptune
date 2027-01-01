class Eclipse {
  constructor() {
    this.isActive = false;
    this.duration = 0;
    this.warningDuration = 600; // 10 seconds (60fps)
    this.fadeInDuration = 600; // 10 seconds
    this.darkDuration = 60; // 1 seconds
    this.fadeOutDuration = 600; // 10 seconds
    this.totalDuration = this.warningDuration + this.fadeInDuration + this.darkDuration + this.fadeOutDuration;
    this.alpha = 0;
    this.warningMessage = '';

    // Added probability for an eclipse to occur
    this.eclipseProbability = 0.00001; // Halved from 0.00002
  }

  activate() {
    this.isActive = true;
    this.duration = this.totalDuration;
    this.alpha = 0;
    this.warningMessage = 'Eclipse in 10 seconds!';
    soundManager.play('eclipseWarning');
    announcer.speak(this.warningMessage, 0, 2);
  }

  update() {
    // Check if eclipse should start
    if (!this.isActive && random() < this.eclipseProbability) {
      this.activate();
    }

    if (this.isActive) {
      this.duration--;

      const timeLeft = this.duration;
      const transitionStart = this.fadeInDuration + this.darkDuration + this.fadeOutDuration;
      const darkStart = this.darkDuration + this.fadeOutDuration;

      if (timeLeft > transitionStart) {
        // Still only a warning
      } else if (timeLeft > darkStart) {
        // Fade to dark phase
        const fadeProgress = timeLeft - darkStart;
        this.alpha = map(fadeProgress, this.fadeInDuration, 0, 0, 255);
        this.warningMessage = '';
      } else if (timeLeft > this.fadeOutDuration) {
        // Darkness phase
        this.alpha = 255;
      } else {
        // Fade back phase
        this.alpha = map(timeLeft, this.fadeOutDuration, 0, 255, 0);
      }

      if (this.duration <= 0) this.deactivate();
    }
  }

  draw() {
    if (this.isActive && !Scene3D.active) {
      fill(0, 0, 0, this.alpha);
      noStroke();
      rect(viewLeft - 50, 0, width + 100, height);
    }
  }

  deactivate() {
    this.isActive = false;
  }
}
