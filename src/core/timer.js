class GameTimer {
  static timers = {};
  static isPaused = false;
  static now = 0; // ms of game time so far. Use this instead of millis(), which goes on while the game is paused
  static created = 0; // Numbers the timers that have no name

  constructor(key, callback, delay, repeat = false) {
    this.key = key;
    this.callback = callback;
    this.delay = delay;
    this.repeat = repeat;
    this.timeRemaining = delay;
    this.isActive = true;
  }

  // Advanced by the simulation, so timers run in game time and stay in step with the physics
  static update(elapsedMs) {
    if (GameTimer.isPaused) return;
    GameTimer.now += elapsedMs;
    for (const [key, timer] of Object.entries(GameTimer.timers)) {
      if (!timer.isActive) continue; // Cleared by one that ran just before it
      timer.timeRemaining -= elapsedMs;
      if (timer.timeRemaining > 0) continue;

      timer.callback();
      if (timer.repeat) timer.timeRemaining = timer.delay;
      else if (GameTimer.timers[key] === timer) delete GameTimer.timers[key]; // Unless it set itself again
    }
  }

  // Runs something once, later in game time
  static after(delay, callback) {
    return GameTimer.create(`after-${++GameTimer.created}`, callback, delay);
  }

  static create(key, callback, delay, repeat = false) {
    if (GameTimer.timers[key]) {
      GameTimer.clearTimer(key);
    }
    const timer = new GameTimer(key, callback, delay, repeat);
    GameTimer.timers[key] = timer;
    return timer;
  }

  static get(key) {
    return GameTimer.timers[key];
  }

  static exists(key) {
    return !!GameTimer.timers[key] && GameTimer.timers[key].isActive;
  }

  static clearTimer(key) {
    if (GameTimer.timers[key]) {
      GameTimer.timers[key].isActive = false;
      delete GameTimer.timers[key];
      debug.log(`Timer cleared: ${key}`); // Debug log
    }
  }

  static getTimeRemaining(key) {
    const timer = GameTimer.timers[key];
    if (timer && timer.isActive) {
      return timer.timeRemaining;
    }
    return 0;
  }

  static clearAllTimers() {
    const all = Object.values(GameTimer.timers);
    for (const timer of all) timer.isActive = false;
    GameTimer.timers = {};
    debug.log(`All timers cleared. Count: ${all.length}`); // Debug log
  }

  static pauseAll() {
    GameTimer.isPaused = true;
    debug.log('All timers paused'); // Debug log
  }

  static resumeAll() {
    GameTimer.isPaused = false;
    debug.log('All timers resumed'); // Debug log
  }

  // For a saved game
  static describeAll() {
    const saved = {};
    for (const [key, { delay, repeat, timeRemaining }] of Object.entries(GameTimer.timers)) {
      if (!key.startsWith('after-')) saved[key] = { delay, repeat, timeRemaining };
    }
    return saved;
  }

  // What a timer does cannot be saved. Most have been started again by whatever they belong to, and only
  // need the right time. For the others, actions says what each does
  static restoreAll(saved, actions) {
    for (const [key, { delay, repeat, timeRemaining }] of Object.entries(saved)) {
      if (actions[key]) GameTimer.create(key, actions[key], delay, repeat);
      if (GameTimer.timers[key]) GameTimer.timers[key].timeRemaining = timeRemaining;
    }
  }
}
