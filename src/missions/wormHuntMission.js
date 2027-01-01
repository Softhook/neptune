class WormHuntMission extends Mission {
  static requiredWorms = 2;
  static missionDuration = 3 * 60 * 1000; // 3 minutes in milliseconds
  static missionTimerKey = 'wormHuntMission';
  static wormsDestroyed = 0;
  static lastKnownWorms = [];
  static savedValues = ['wormsDestroyed'];

  static startMission() {
    if (this.isActive) return;
    this.isActive = true;
    this.wormsDestroyed = 0;
    this.lastKnownWorms = [...AlienWorm.worms];

    announcer.speak(
      `Commander, our scientists need data on the alien worms. Destroy ${this.requiredWorms} worms as quickly as possible. You have 3 minutes.`,
      1,
      2,
      0
    );

    this.startTimer();
  }

  static update() {
    if (!this.isActive) return;

    const currentWorms = AlienWorm.worms;

    // Check for destroyed worms
    for (let i = 0; i < this.lastKnownWorms.length; i++) {
      if (!currentWorms.includes(this.lastKnownWorms[i])) {
        this.wormsDestroyed++;
        announcer.speak(`Worm destroyed. ${Math.max(0, this.requiredWorms - this.wormsDestroyed)} remaining.`, 1, 2, 0);
      }
    }

    // Update lastKnownWorms for the next check
    this.lastKnownWorms = [...currentWorms];

    // Check if all required worms have been destroyed
    if (this.wormsDestroyed >= this.requiredWorms) {
      this.completeMission(true);
    }
  }

  static restore(saved) {
    super.restore(saved);
    this.lastKnownWorms = [...AlienWorm.worms];
  }

  static completeMission(success = false) {
    this.isActive = false;
    const secondsLeft = GameTimer.getTimeRemaining(this.missionTimerKey) / 1000;
    GameTimer.clearTimer(this.missionTimerKey);

    if (success) {
      const reward = Math.round(6000 + secondsLeft * 100);
      announcer.speak(`Excellent work, Commander! You've destroyed all the worms. Reward deposited.`, 1, 2, 0);
      money += reward;
    } else {
      announcer.speak(`Mission failed.`, 1, 2, 0);
    }

    MissionControl.endCurrentMission();
  }

  static resetMission() {
    this.isActive = false;
    this.wormsDestroyed = 0;
    this.lastKnownWorms = [];
    GameTimer.clearTimer(this.missionTimerKey);
  }
}
