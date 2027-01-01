class DrillMission extends Mission {
  static energyRequired = 2000;
  static energyCollected = 0;
  static previousRigCount = 0;
  static savedValues = ['energyCollected'];

  static startMission() {
    if (this.isActive) return;
    this.isActive = true;
    this.energyCollected = 0;
    this.previousRigCount = DrillRig.rigs.length;
    announcer.speak('Commander, use Drill Rigs to extract compressed Hydrogen. Protect all rigs from being destroyed.', 1, 2, 0);
  }

  static update() {
    if (!this.isActive) return;

    const working = DrillRig.rigs.filter(rig => rig.health > 0 && rig.isInCluster);
    this.energyCollected += working.length * DrillRig.ENERGY_GENERATION_RATE;

    if (this.energyCollected >= this.energyRequired) {
      this.completeMission(true);
      return;
    }

    if (DrillRig.rigs.length < this.previousRigCount) {
      // If the number of rigs is less than the previous count, fail the mission
      this.completeMission(false);
      return;
    }

    this.previousRigCount = DrillRig.rigs.length;
  }

  static restore(saved) {
    super.restore(saved);
    this.previousRigCount = DrillRig.rigs.length;
  }

  static completeMission(success = false) {
    this.isActive = false;

    if (success) {
      announcer.speak('Mission complete. Hydrogen extracted successfully. Reward deposited.', 1, 2, 0);
      money += 10000;
    } else {
      announcer.speak('Mission failed. Drill Rigs destroyed before extracting enough Hydrogen.', 1, 2, 0);
      money = Math.floor(money / 2);
    }

    MissionControl.endCurrentMission();
    this.resetMission();
  }

  static resetMission() {
    this.isActive = false;
    this.energyCollected = 0;
    this.previousRigCount = 0;
  }
}
