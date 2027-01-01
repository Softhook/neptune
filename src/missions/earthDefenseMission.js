class EarthDefenseMission extends Mission {
  static missionDuration = 3 * 60 * 1000;
  static missionTimerKey = 'earthDefenseMission';
  static savedValues = ['fadeTime', 'succeeded'];
  static hasMissionOccurred = false; // It only happens once a game

  // The screen goes white as Neptune is moved, and again when the mission ends
  static FADE = 2000; // ms, both to white and back
  static HOLD = 1000; // ms at full white
  static fadeTime = null; // ms since the fade started, if there is one
  static succeeded = null; // Set once the mission is over, while the screen fades

  static startMission() {
    if (this.isActive || this.hasMissionOccurred || this.noNestsLeft()) return;
    this.isActive = true;
    this.fadeTime = 0;
    this.succeeded = null;
    soundManager.play('teleport');
  }

  static noNestsLeft() {
    return Nest.nests.length === 0 && AlienFortress.fortresses.length === 0;
  }

  static update() {
    if (!this.isActive) return;
    if (this.fadeTime !== null) {
      this.fadeTime += STEP_MS;
      if (this.fadeTime >= this.FADE) atEarth = true;
      if (this.fadeTime >= this.FADE + this.HOLD + this.FADE) {
        this.fadeTime = null;
        if (this.succeeded === null) this.arriveAtEarth();
        else this.conclude();
      }
    } else if (this.noNestsLeft()) {
      this.completeMission(true);
    }
  }

  static arriveAtEarth() {
    this.hasMissionOccurred = true;
    announcer.speak(
      'Commander, the aliens have used a wormhole to move Neptune near Earth! Destroy all alien nests in 3 minutes to stop the attack on Earth',
      1,
      2,
      1000
    );
    this.startTimer();
  }

  static completeMission(success) {
    GameTimer.clearTimer(this.missionTimerKey);
    this.succeeded = success;
    this.fadeTime = 0;
  }

  static conclude() {
    if (this.succeeded) {
      announcer.speak('Excellent, Commander! You have dissuaded the aliens from a direct attack.', 1, 2, 0);
      money += 10000;
    } else {
      announcer.speak('Mission failed. Prepare for the consequences.', 1, 2, 0);
      money = Math.floor(money / 2);
    }
    MissionControl.endCurrentMission();
  }

  // Neptune stays where it is
  static resetMission() {
    this.isActive = false;
    this.fadeTime = null;
    this.succeeded = null;
    GameTimer.clearTimer(this.missionTimerKey);
  }

  static draw() {
    if (this.fadeTime === null) return;
    const leaving = this.FADE + this.HOLD;
    const alpha =
      this.fadeTime < leaving
        ? map(this.fadeTime, 0, this.FADE, 0, 255)
        : map(this.fadeTime, leaving, leaving + this.FADE, 255, 0);
    fill(255, constrain(alpha, 0, 255));
    noStroke();
    rect(viewLeft - 50, 0, width + 100, height);
  }
}
