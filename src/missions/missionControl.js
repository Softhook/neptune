class MissionControl {
  static currentMission = null;
  static missions = {
    rescue: RescueMission,
    noFlyZone: NoFlyZoneMission,
    attack: AttackMission,
    artifact_Recovery: ArtifactRecoveryMission,
    build_Bases: BuildBaseMission,
    wormHunt: WormHuntMission,
    alienPlant_Infestation: AlienPlantInfestation,
    Defend_all_bases: BaseDefenseMission,
    drill_for_Hydrogen: DrillMission,
    earthDefense: EarthDefenseMission,
    supply_Pickup: SupplyRunMission,
    Shoot_alien_Artifact: AlienArtifactMission
  };

  static draw() {
    if (this.currentMission) this.missions[this.currentMission].draw();
  }

  static describeMission() {
    return this.currentMission ? this.missions[this.currentMission].describe() : null;
  }

  // Older saves keep each mission under a name of its own, and leave some missions out
  static OLD_NAMES = {
    rescue: 'rescueMission',
    noFlyZone: 'noFlyZone',
    attack: 'attackMission',
    artifact_Recovery: 'artifactRecovery',
    build_Bases: 'buildBase',
    wormHunt: 'wormHunt',
    alienPlant_Infestation: 'alienPlantInfestation',
    earthDefense: 'earthDefense'
  };

  static restoreMission(name, saved) {
    const details = saved && 'missionTimers' in saved ? saved[this.OLD_NAMES[name]] : saved;
    if (!this.missions[name] || !details) return;
    this.currentMission = name;
    this.missions[name].restore(details);
  }

  static timerActions() {
    return this.currentMission ? this.missions[this.currentMission].timerActions() : {};
  }

  static startRandomMission() {
    if (this.currentMission) return;

    const availableMissions = Object.keys(this.missions);
    const randomMission = availableMissions[Math.floor(Math.random() * availableMissions.length)];
    this.startMission(randomMission);
  }

  static startMission(missionType) {
    if (this.currentMission) {
      debug.log('A mission is already in progress');
      return;
    }

    const MissionClass = this.missions[missionType];
    if (MissionClass) {
      this.currentMission = missionType;
      MissionClass.startMission();
      debug.log(`Started ${missionType} mission`);
    } else {
      debug.log(`Unknown mission type: ${missionType}`);
    }
  }

  static update() {
    if (this.currentMission) {
      const MissionClass = this.missions[this.currentMission];
      MissionClass.update();

      if (!MissionClass.isActive) {
        this.endCurrentMission();
      }
    }
  }

  static getMissionTimerKey() {
    if (!this.currentMission) return null;
    const MissionClass = this.missions[this.currentMission];
    return MissionClass.missionTimerKey;
  }

  static getTimeRemaining() {
    const timerKey = this.getMissionTimerKey();
    if (!timerKey) return 0;
    return GameTimer.getTimeRemaining(timerKey);
  }

  static endCurrentMission() {
    if (this.currentMission) {
      const MissionClass = this.missions[this.currentMission];
      debug.log(`Ending mission: ${this.currentMission}`);
      MissionClass.resetMission();
      this.currentMission = null;
    }
  }

  static resetAllMissions() {
    this.currentMission = null;
    Object.values(this.missions).forEach(MissionClass => MissionClass.resetMission());
  }
}
