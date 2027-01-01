// What all missions have in common. There is one of each, so they are used as classes, never as objects
class Mission {
  static isActive = false;
  static missionTimerKey = null; // Missions without one have no time limit
  static missionDuration = 0; // ms

  // What a saved game holds about a mission in progress: names of plain values, and of things with the
  // kind of thing each is. See game/savedThings.js
  static savedValues = [];
  static savedThings = {};

  static startTimer() {
    GameTimer.create(this.missionTimerKey, () => this.timeUp(), this.missionDuration);
  }

  static timeUp() {
    this.completeMission(false);
  }

  // What each of the mission's timers does, by name
  static timerActions() {
    return { [this.missionTimerKey]: () => this.timeUp() };
  }

  static draw() {}

  static describe() {
    const saved = {};
    for (const name of this.savedValues) saved[name] = this[name];
    for (const [name, kind] of Object.entries(this.savedThings)) {
      saved[name] = Array.isArray(this[name]) ? saveAll(kind, this[name]) : saveThing(kind, this[name]);
    }
    return saved;
  }

  static restore(saved) {
    this.isActive = true;
    for (const name of this.savedValues) if (saved[name] !== undefined) this[name] = saved[name];
    for (const [name, kind] of Object.entries(this.savedThings)) {
      this[name] = Array.isArray(saved[name]) ? loadAll(kind, saved[name]) : loadThing(kind, saved[name]);
    }
  }
}
