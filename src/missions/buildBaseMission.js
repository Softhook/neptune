class BuildBaseMission extends Mission {
  static requiredBases = 3;
  static missionTimeMin = 5;
  static baseArray = [3, 4, 5, 6, 7];
  static missionDuration = this.missionTimeMin * 60 * 1000; // 5 minutes in milliseconds
  static missionTimerKey = 'buildBaseMission';
  static initialBaseCount = 0;
  static reward = 10000;
  static missionStartBaseIds = []; // Track base IDs at mission start
  static savedValues = ['requiredBases', 'initialBaseCount', 'missionStartBaseIds'];

  static startMission() {
    if (this.isActive) return;
    this.isActive = true;
    this.initialBaseCount = MoonBase.moonBases.length;
    this.missionStartBaseIds = MoonBase.moonBases.map(base => base.id);
    this.requiredBases = random(this.baseArray);

    announcer.speak(
      `Commander, you need to prepare for our invasion force. Build ${this.requiredBases} new bases in the next ${this.missionTimeMin} minutes. We have indicated where we would like them built`,
      1,
      2,
      0
    );

    this.startTimer();
  }

  static update() {
    if (!this.isActive) return;

    const newBaseCount = MoonBase.moonBases.length - this.initialBaseCount;
    if (newBaseCount >= this.requiredBases) {
      if (this.checkBaseDistribution()) {
        this.completeMission(true);
      }
    }
  }

  // Where the bases are wanted: evenly round the world, but not in the sea
  static spots() {
    return Array.from({ length: this.requiredBases }, (_, i) => longitude(dryLand((worldWidth / (this.requiredBases + 1)) * (i + 1))));
  }

  static checkBaseDistribution() {
    const newBases = MoonBase.moonBases.filter(base => !this.missionStartBaseIds.includes(base.id));
    if (newBases.length < this.requiredBases) return false;

    const idealSpacing = worldWidth / (this.requiredBases + 1);
    const tolerance = idealSpacing * 0.3; // 30% tolerance

    return this.spots().every(spot => newBases.some(base => Math.abs(wrapDx(base.pos.x - spot)) <= tolerance));
  }

  static completeMission(success = false) {
    this.isActive = false;
    GameTimer.clearTimer(this.missionTimerKey);

    if (success) {
      announcer.speak('Excellent work, Commander! The bases are well-positioned. Reward deposited.', 1, 2, 0);
      money += this.reward;
    } else {
      announcer.speak(
        "Mission failed. You didn't build the required bases in time. Half your funds have been confiscated.",
        1,
        2,
        0
      );
      money = Math.floor(money / 2);
    }

    MissionControl.endCurrentMission();
  }

  static resetMission() {
    this.isActive = false;
    GameTimer.clearTimer(this.missionTimerKey);
    this.initialBaseCount = 0;
    this.missionStartBaseIds = [];
  }

  static draw() {
    if (!this.isActive) return;
    this.drawIdealBasePositions();
  }

  static drawIdealBasePositions() {
    if (Scene3D.active) return;
    push();
    stroke(0, 255, 0, 100);
    strokeWeight(2);
    for (const spot of this.spots()) line(wrapX(spot), 0, wrapX(spot), height);
    pop();
  }
}
