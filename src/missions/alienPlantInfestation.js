class AlienPlantInfestation extends Mission {
  static missionDuration = 3 * 60 * 1000; // 3 minutes in milliseconds
  static missionTimerKey = 'alienPlantInfestation';
  static plantsDestroyed = 0;
  static requiredPlants = 20;
  static reward = 8000;
  static lastKnownPlants = [];
  static savedValues = ['plantsDestroyed'];

  static startMission() {
    if (this.isActive) return;
    this.isActive = true;
    this.plantsDestroyed = 0;
    this.lastKnownPlants = [...AlienPlant.plants];

    announcer.speak(
      `Commander, Alien Plant are spreading rapidly. Destroy Alien Plants wherever you find them. You have 3 minutes.`,
      1,
      2,
      0
    );

    this.startTimer();
  }

  static update() {
    if (!this.isActive) return;

    const currentPlants = AlienPlant.plants;

    // Check for destroyed plants
    for (let i = 0; i < this.lastKnownPlants.length; i++) {
      if (!currentPlants.includes(this.lastKnownPlants[i])) {
        this.plantsDestroyed++;
      }
    }

    // Update lastKnownPlants for the next check
    this.lastKnownPlants = [...currentPlants];

    // Check if all required plants have been destroyed
    if (this.plantsDestroyed >= this.requiredPlants) {
      this.completeMission(true);
    }
  }

  static restore(saved) {
    super.restore(saved);
    this.lastKnownPlants = [...AlienPlant.plants];
  }

  static completeMission(success = false) {
    this.isActive = false;
    GameTimer.clearTimer(this.missionTimerKey);

    if (success) {
      announcer.speak(`Excellent work, Commander! The Alien Plant infestation has been contained. Reward deposited.`, 1, 2, 0);
      money += this.reward;
    } else {
      announcer.speak(`Mission failed. The Alien Plant infestation continues to spread.`, 1, 2, 0);
    }

    MissionControl.endCurrentMission();
  }

  static resetMission() {
    this.isActive = false;
    this.plantsDestroyed = 0;
    this.lastKnownPlants = [];
    GameTimer.clearTimer(this.missionTimerKey);
  }
}
