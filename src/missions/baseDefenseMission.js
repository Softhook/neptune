class BaseDefenseMission extends Mission {
  static missionDuration = 5 * 60 * 1000; // 5 minutes in milliseconds
  static missionTimerKey = 'moonBaseDefenseMission';
  static previousBaseCount = 0;

  static startMission() {
    if (this.isActive) return;
    this.isActive = true;
    this.previousBaseCount = MoonBase.moonBases.length;
    announcer.speak('Commander, protect all bases for 5 minutes. If any base is destroyed, the mission will fail.', 1, 2, 0);

    this.startTimer();
  }

  static update() {
    if (!this.isActive) return;

    if (MoonBase.moonBases.length < this.previousBaseCount) {
      // If the number of bases is less than the previous count, fail the mission
      this.completeMission(false);
      return;
    }

    this.previousBaseCount = MoonBase.moonBases.length;
  }

  static restore(saved) {
    super.restore(saved);
    this.previousBaseCount = MoonBase.moonBases.length;
  }

  static timeUp() {
    this.completeMission(true);
  }

  static completeMission(success = false) {
    this.isActive = false;
    GameTimer.clearTimer(this.missionTimerKey);

    if (success) {
      announcer.speak('Mission complete. All bases are intact. Reward deposited.', 1, 2, 0);
      money += 20000;
    } else {
      announcer.speak('Mission failed. One or more bases were destroyed. Half your funds have been confiscated.', 1, 2, 0);
      money = Math.floor(money / 2);
    }

    MissionControl.endCurrentMission();
    this.resetMission();
  }

  static resetMission() {
    this.isActive = false;
    this.previousBaseCount = 0;
  }
}
