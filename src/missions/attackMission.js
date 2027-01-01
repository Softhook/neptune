class AttackMission extends Mission {
  static wingmenCount = 10;
  static missionTimerKey = 'attackMission';
  static missionDuration = 3 * 60 * 1000; // 5 minutes in milliseconds

  static startMission() {
    this.isActive = true; // Set isActive to true when the mission starts
    announcer.speak(
      `Commander, it's time to attack! We've deployed ${this.wingmenCount} wingmen to assist you. Good luck!`,
      1,
      2,
      0
    );

    this.missionSpawn();

    this.startTimer();
  }

  static update() {
    if (this.isActive && Wingman.wingmen.length === 0) {
      this.completeMission();
    }
  }

  static missionSpawn() {
    for (let i = 0; i < this.wingmenCount; i++) {
      const spawnPos = createVector(ship.pos.x + random(-100, 100), ship.pos.y + random(-100, 100));
      const newWingman = new Wingman(spawnPos, createVector(0, 0), 14);
      newWingman.health = newWingman.maxHealth;
      newWingman.isActive = true;
      Wingman.wingmen.push(newWingman);
    }
  }

  static completeMission() {
    this.isActive = false; // Set isActive to false when the mission completes
    const survivingWingmen = Wingman.wingmen.length;
    const reward = survivingWingmen * 1000; // 1000 credits per surviving wingman
    money += reward;

    let message;
    if (survivingWingmen > 0) {
      message = `Attack mission completed. ${survivingWingmen} wingmen survived. Reward: ${reward} credits.`;
    } else {
      message = 'All wingmen have been destroyed.';
    }

    announcer.speak(message, 1, 2, 0);
    debug.log(message);
    MissionControl.endCurrentMission();
  }

  static resetMission() {
    GameTimer.clearTimer(this.missionTimerKey);
    Wingman.wingmen = [];
    this.isActive = false; // Reset isActive when resetting the mission
  }
}
