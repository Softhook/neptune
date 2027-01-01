class NoFlyZoneMission extends Mission {
  static missionTimerKey = 'noFlyZoneMission';
  static missionDuration = 60000; // 1 minute in milliseconds
  static landingGracePeriod = 20000; // 20 seconds in milliseconds
  static hasViolatedNoFlyZone = false;
  static savedValues = ['hasViolatedNoFlyZone'];

  static startMission() {
    this.hasViolatedNoFlyZone = false;
    this.isActive = true; // Set isActive to true when the mission starts
    announcer.speak('Central Command has declared Neptune a No-Fly Zone for the next minute. Land immediately.', 1, 2, 0);

    this.startTimer();
    GameTimer.create('noFlyZoneGracePeriod', () => this.graceOver(), this.landingGracePeriod);
  }

  static graceOver() {
    if (!ship.isLanded) this.hasViolatedNoFlyZone = true;
  }

  static timerActions() {
    return { ...super.timerActions(), noFlyZoneGracePeriod: () => this.graceOver() };
  }

  static update() {
    if (!this.isActive) return;

    if (!GameTimer.exists('noFlyZoneGracePeriod') && !ship.isLanded) {
      this.hasViolatedNoFlyZone = true;
    }
  }

  static completeMission() {
    this.isActive = false; // Set isActive to false when the mission completes

    if (this.hasViolatedNoFlyZone) {
      money = Math.floor(money / 2);
      announcer.speak('Commander, you disobeyed Central Command. Half your funds have been confiscated.', 1, 2, 2000);
    } else {
      money += 5000;
      announcer.speak('Well done for maintaining the no-fly zone. Reward deposited.', 1, 2, 2000);
    }
    debug.log(`NoFlyZone mission completed. Violation: ${this.hasViolatedNoFlyZone}`);
    MissionControl.endCurrentMission();
  }

  static resetMission() {
    GameTimer.clearTimer(this.missionTimerKey);
    GameTimer.clearTimer('noFlyZoneGracePeriod');
    this.hasViolatedNoFlyZone = false;
    this.isActive = false; // Reset isActive when resetting the mission
  }
}
