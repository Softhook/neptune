// Runs inside the page before the game loads. It replaces everything that differs from run to run
// (random numbers, the clock, timers, audio and speech) so that a test always plays out the same way.
//
// The game loads in real time. After that, Lab.begin(seed) stops the clock, and nothing moves until
// a test calls Lab.step().
window.Lab = (() => {
  const STEP = 1000 / 60;
  const real = { now: performance.now.bind(performance), setTimeout, clearTimeout, date: Date.now };

  // --- Random numbers ---
  let randomState = 1;
  Math.random = () => {
    randomState = (randomState + 0x6D2B79F5) | 0;
    let t = Math.imul(randomState ^ (randomState >>> 15), 1 | randomState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // --- Clock and timers ---
  let stopped = false, clock = 0, nextId = 1;
  const timers = new Map();

  performance.now = () => (stopped ? clock : real.now());
  Date.now = () => (stopped ? 1.7e12 + Math.floor(clock) : real.date());

  function addTimer(run, delay, repeat) {
    const id = nextId++, timer = { id, run, delay: Math.max(1, Number(delay) || 0), repeat };
    timers.set(id, timer);
    schedule(timer);
    return id;
  }
  function schedule(timer) {
    if (stopped) timer.due = clock + timer.delay;
    else timer.real = real.setTimeout.call(window, () => fire(timer), timer.delay);
  }
  function fire(timer) {
    if (timer.repeat) schedule(timer);
    else timers.delete(timer.id);
    timer.run();
  }
  function removeTimer(id) {
    const timer = timers.get(id);
    if (timer && timer.real) real.clearTimeout.call(window, timer.real);
    timers.delete(id);
  }
  window.setTimeout = (run, delay, ...args) => addTimer(() => run(...args), delay, false);
  window.setInterval = (run, delay, ...args) => addTimer(() => run(...args), delay, true);
  window.clearTimeout = window.clearInterval = removeTimer;

  function advance(ms) {
    const end = clock + ms;
    for (;;) {
      let next = null;
      for (const timer of timers.values()) if (timer.due <= end && (!next || timer.due < next.due)) next = timer;
      if (!next) break;
      clock = Math.max(clock, next.due);
      fire(next);
    }
    clock = end;
  }

  // --- Audio: silent, but counts what the game creates, so that leaks show up ---
  const audio = { contexts: 0, closed: 0, sources: 0, oscillators: 0, automations: 0 };
  const param = () => new Proxy({ value: 0 }, {
    get: (target, name) => (name === 'value' ? target.value : () => { audio.automations++; })
  });
  class FakeNode {
    constructor() {
      for (const name of ['gain', 'frequency', 'Q', 'detune', 'playbackRate']) this[name] = param();
    }
    connect(to) { return to; }
    disconnect() {}
  }
  class FakeSource extends FakeNode {
    start() {
      if (this.started) throw new Error('A sound source can only be started once');
      this.started = true;
      if (!this.loop) this.ending = setTimeout(() => this.onended && this.onended(), 1000);
    }
    stop() {
      if (!this.started) throw new Error('This sound source was never started');
      clearTimeout(this.ending);
      if (!this.ended) { this.ended = true; setTimeout(() => this.onended && this.onended(), 1); }
    }
  }
  class FakeAudioContext {
    constructor() { audio.contexts++; this.sampleRate = 100; this.destination = new FakeNode(); this.state = 'running'; }
    get currentTime() { return performance.now() / 1000; }
    createGain() { return new FakeNode(); }
    createBiquadFilter() { return new FakeNode(); }
    createOscillator() { audio.oscillators++; const source = new FakeSource(); source.loop = true; return source; }
    createBufferSource() { audio.sources++; return new FakeSource(); }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    decodeAudioData(data, done) { if (done) done({ duration: 1 }); return Promise.resolve({ duration: 1 }); }
    close() {
      if (this.state === 'closed') return Promise.reject(new Error('This audio context is already closed'));
      this.state = 'closed';
      audio.closed++;
      return Promise.resolve();
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
  }
  if (!window.LAB_REAL_AUDIO) window.AudioContext = window.webkitAudioContext = FakeAudioContext;

  // --- Speech ---
  const events = [];
  let steps = 0;
  const note = (kind, what) => { if (stopped) events.push(`${steps} ${kind} ${what}`); };
  const speech = {
    speaking: false, onvoiceschanged: null,
    getVoices: () => [{ name: 'Kate', lang: 'en-GB' }, { name: 'Daniel', lang: 'en-GB' }],
    speak(words) {
      note('says', words.text);
      this.speaking = true;
      this.current = words;
      if (words.onstart) words.onstart({});
      this.timer = setTimeout(() => { this.speaking = false; if (words.onend) words.onend({}); }, 2000);
    },
    cancel() {
      clearTimeout(this.timer);
      this.speaking = false;
      if (this.current && this.current.onend) this.current.onend({});
    }
  };
  Object.defineProperty(window, 'speechSynthesis', { value: speech });
  window.SpeechSynthesisUtterance = class { constructor(words) { this.text = words; } };

  // --- Describing the state of the game ---
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16);
  }

  const FIELDS = ['size', 'health', 'angle', 'state', 'isFrozen', 'currentSize', 'lifetime', 'energyGenerated', 'isLanded',
    'isAlive', 'hasDied', 'isLeaving', 'name', 'podsCollected', 'direction', 'fuel', 'fullyGrown', 'isDecaying', 'segmentCount'];

  function describe(item) {
    if (!item) return String(item);
    const facts = [];
    for (const point of [item.pos, item.vel]) if (point) facts.push(point.x, point.y);
    for (const field of FIELDS) {
      const value = item[field];
      if (['number', 'boolean', 'string'].includes(typeof value)) facts.push(`${field}=${value}`);
    }
    for (const part of item.corners || (Array.isArray(item.segments) ? item.segments : [])) facts.push(part.pos.x, part.pos.y);
    for (const balloon of item.balloons || []) facts.push(describe(balloon));
    if (item.drone) facts.push(describe(item.drone));
    return facts.join();
  }
  const all = list => () => list().map(describe).join('\n');

  // Each section is compared on its own, so that a difference points at its cause
  const sections = {
    random: () => `${p5.instance._lcg_random_state} ${randomState}`,
    globals: () => [gameState, gameMode, energy, maxEnergy, money, level, alienEnergy, isWalking, cameraOffset, dayNightCycle,
      windForce, windAngle, wind && wind.x, wind && wind.y, showLevelTransition, atEarth, gravity && gravity.y, gameFrame].join(),
    mission: () => `${MissionControl.currentMission} ${MissionControl.currentMission ? MissionControl.getTimeRemaining() : ''}`,
    timers: () => Object.keys(GameTimer.timers).map(key => `${key}=${GameTimer.timers[key].timeRemaining}`).join(),
    ground: () => moonSurface.map(point => point.y).join(),
    player: all(() => [ship, astronaut, pod, activeMissile, activeDrone]),
    aliens: all(() => [...Alien.aliens, ...Hunter.hunters, ...Zapper.zappers, ...Destroyer.destroyers, ...AlienWorm.worms]),
    bosses: all(() => [alienQueen, alienKing]),
    nests: all(() => [...Nest.nests, ...AlienFortress.fortresses]),
    plants: all(() => AlienPlant.plants),
    reeds: () => WindReed.reeds.map(reed => `${reed.id},${reed.pos.x},${reed.pos.y},${reed.segments}`).join('\n'),
    bases: all(() => [...MoonBase.moonBases, ...turrets, ...Shield.shields, ...DrillRig.rigs]),
    helpers: all(() => [...WalkerRobot.walkers, ...Wingman.wingmen]),
    shots: all(() => [...Bullet.activeObjects, ...bombs]),
    effects: all(() => [...explosions, ...Particle.activeParticles]),
    wrecks: all(() => [...RuinedShip.ruinedShips, ...RuinedBase.ruinedBases]),
    falling: all(() => [...Meteor.meteors, ...DiamondRain.diamonds]),
    missionItems: all(() => [RescueMission.strandedAstronaut, AlienArtifactMission.artifact, ...SupplyRunMission.supplies, ...ArtifactRecoveryMission.artifacts]),
    labels: () => MapLabel.labels.map(label => `${label.pos.x},${label.type},${label.name}`).join('\n'),
    weather: () => [methaneBlizzard, heliumBlizzard, rainbowrain, storm, quantumStorm, eclipse, lightningStorm, magneticStorm]
      .map(w => `${w.isActive},${w.alpha}`).join()
  };

  function snapshot(detailed = false) {
    const result = {};
    for (const [name, text] of Object.entries(sections)) result[name] = detailed ? text() : hash(text());
    return result;
  }

  // --- The 2D canvas: every drawing command, as one number ---
  function recordDrawing(draw) {
    const proto = CanvasRenderingContext2D.prototype, originals = [];
    let h = 0x811c9dc5, count = 0;
    const add = text => { for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193); };
    for (const name of Object.getOwnPropertyNames(proto)) {
      const original = Object.getOwnPropertyDescriptor(proto, name);
      if (typeof original.value === 'function') {
        if (/^(get|measure|is)/.test(name)) continue;
        originals.push([name, original]);
        proto[name] = function (...args) {
          count++;
          add(name + args.map(a => (typeof a === 'object' ? 'o' : a)).join());
          return original.value.apply(this, args);
        };
      } else if (original.set) {
        originals.push([name, original]);
        Object.defineProperty(proto, name, { ...original, set(value) { add(name + value); original.set.call(this, value); } });
      }
    }
    try { draw(); } finally { for (const [name, original] of originals) Object.defineProperty(proto, name, original); }
    return { count, hash: (h >>> 0).toString(16) };
  }

  // --- Driving the game ---
  function begin(seed = 1) {
    noLoop();
    const waiting = [...timers.values()];
    stopped = true;
    clock = 1000;
    for (const timer of waiting) { real.clearTimeout.call(window, timer.real); timer.real = null; schedule(timer); }
    p5.instance._millisStart = 0;
    randomState = seed;
    randomSeed(seed);
    noiseSeed(seed);
    generateMoonSurface(); // The first one was made before the seed was set
    gameFrame = 0;
    events.length = 0;
    steps = 0;
    for (const name of ['play', 'loop']) {
      const original = soundManager[name];
      soundManager[name] = function (sound) { note(name, sound); return original.call(this, sound); };
    }
  }

  function step(count = 1, each) {
    for (let i = 0; i < count; i++) {
      steps++;
      advance(STEP);
      if (each) each(i);
      stepSimulation();
    }
  }

  function frame() { // Draws whatever is on screen, without moving the game on
    p5.instance._setProperty('deltaTime', 0);
    redraw();
  }

  const KEYS = { ENTER: 13, ' ': 32, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, F5: 116, F6: 117 };
  function keyEvent(type, key) {
    const which = KEYS[key] || key.toUpperCase().charCodeAt(0);
    const event = new KeyboardEvent(type, { key: key === 'ENTER' ? 'Enter' : key, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'keyCode', { value: which });
    Object.defineProperty(event, 'which', { value: which });
    window.dispatchEvent(event);
  }
  const down = key => keyEvent('keydown', key), up = key => keyEvent('keyup', key);
  const press = key => { down(key); up(key); };

  function play(players = 1) {
    press('ENTER');
    press(String(players));
    if (gameState !== 'playing') throw new Error(`The game did not start. It is in "${gameState}"`);
  }

  return {
    begin, step, frame, play, press, down, up, advance, snapshot, recordDrawing, hash, describe,
    events, audio, timers, now: real.now,
    get steps() { return steps; }
  };
})();
