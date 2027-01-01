// A slap, then a hiss that sinks and dies away
function makeSplashSound(context) {
  const length = Math.floor(context.sampleRate * 0.9),
    buffer = context.createBuffer(1, length, context.sampleRate),
    samples = buffer.getChannelData(0);
  let low = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length,
      noisy = Maths3D.hash(i * 0.37) * 2 - 1;
    low += (noisy - low) * (0.03 + 0.4 * (1 - t) ** 3); // Duller as it goes on
    samples[i] = low * (Math.exp(-t * 26) * 0.9 + Math.min(1, t * 14) * (1 - t) ** 2.4 * 1.1);
  }
  return buffer;
}

// Plays the sound effects. When too many play at once, the less important ones give way
class SoundManager {
  static MAX_PLAYING = 10;

  // Each is a file in assets. A higher priority is more important
  static SOUNDS = {
    shipThrust: { priority: 2, volume: 0.2 },
    magneticStorm: { priority: 2, volume: 1 },
    methane: { priority: 3, volume: 1 },
    queenDeath: { priority: 5, volume: 1 },
    walker: { priority: 3, volume: 1 },
    shipShooting: { priority: 4, volume: 1 },
    shipHit: { priority: 5, volume: 1 },
    shipDropOffPod: { priority: 3, volume: 1 },
    enterKing: { priority: 5, volume: 1 },
    teleportKing: { priority: 3, volume: 1 },
    laserKing: { priority: 1, volume: 1 },
    walkerShoot: { priority: 2, volume: 0.2 },
    alienShooting: { priority: 2, volume: 1 },
    gameOver: { priority: 5, volume: 1 },
    nextLevel: { priority: 5, volume: 1 },
    alienPodPickup: { priority: 1, volume: 1 },
    quantumRift: { priority: 5, volume: 1 },
    eclipseWarning: { priority: 5, volume: 1 },
    alienPodDropOff: { priority: 2, volume: 1 },
    alienDestruction: { priority: 3, volume: 1 },
    nestDestruction: { priority: 4, volume: 0.8 },
    teleport: { priority: 5, volume: 1 },
    turretFreezeBurst: { priority: 1, volume: 0.8 },
    moonBaseDestruction: { priority: 5, volume: 1 },
    hunterSpawned: { priority: 2, volume: 0.7 },
    zapperSpawned: { priority: 2, volume: 1 },
    wormDead: { priority: 4, volume: 1 },
    destroyerSpawned: { priority: 2, volume: 0.7 },
    shipBomb: { priority: 4, volume: 1 },
    meteorImpact: { priority: 1, volume: 0.5 },
    diamondImpact: { priority: 1, volume: 0.6 },
    earthquake: { priority: 4, volume: 1 },
    astronautJump: { priority: 4, volume: 1 },
    missileImpact: { priority: 5, volume: 1 },
    nestBurstDefense: { priority: 1, volume: 1 },
    balloonPop: { priority: 3, volume: 1 },
    warning: { priority: 3, volume: 0.5 },
    lightning: { priority: 5, volume: 0.9 },
    missileLaunch: { priority: 3, volume: 0.5 },
    splash: { priority: 3, volume: 0.5, make: makeSplashSound } // The only one without a file
  };

  constructor() {
    this.sounds = {}; // Those that have loaded
    this.playing = [];
  }

  getTotalAssets() {
    return Object.keys(SoundManager.SOUNDS).length;
  }

  // Calls back once for each sound, whether or not it could be loaded
  preloadWithCallback(callback) {
    for (const name of Object.keys(SoundManager.SOUNDS)) {
      this.loadSound(name)
        .catch(error => console.warn(`The sound ${name} could not be loaded:`, error))
        .then(callback);
    }
  }

  async loadSound(name) {
    const { make } = SoundManager.SOUNDS[name];
    if (make) {
      this.sounds[name] = { buffer: make(getAudioContext()), ...SoundManager.SOUNDS[name] };
      return;
    }
    const response = await fetch(`assets/${name}.wav`);
    if (!response.ok) throw new Error(`status ${response.status}`);
    const buffer = await getAudioContext().decodeAudioData(await response.arrayBuffer());
    this.sounds[name] = { buffer, ...SoundManager.SOUNDS[name] };
  }

  play(name) {
    const sound = this.sounds[name];
    if (!sound) return;
    if (this.playing.length >= SoundManager.MAX_PLAYING) {
      const least = this.playing.reduce((a, b) => (b.sound.priority < a.sound.priority ? b : a));
      if (sound.priority <= least.sound.priority) return;
      this.end(least);
    }
    this.begin(name, false);
  }

  loop(name) {
    if (this.sounds[name]) this.begin(name, true);
  }

  loopIfNotPlaying(name) {
    if (!this.isPlaying(name)) this.loop(name);
  }

  isPlaying(name) {
    return this.playing.some(item => item.name === name);
  }

  stop(name) {
    for (const item of this.playing.filter(other => other.name === name)) this.end(item);
  }

  stopAll() {
    for (const item of [...this.playing]) this.end(item);
  }

  begin(name, loop) {
    const context = getAudioContext(),
      source = context.createBufferSource(),
      gain = context.createGain(),
      item = { name, sound: this.sounds[name], source, gain };
    source.buffer = item.sound.buffer;
    source.loop = loop;
    gain.gain.value = item.sound.volume;
    source.connect(gain);
    gain.connect(context.destination);
    source.onended = () => this.forget(item);
    source.start();
    this.playing.push(item);
  }

  end(item) {
    item.source.stop();
    this.forget(item);
  }

  forget(item) {
    item.source.onended = null;
    item.source.disconnect();
    item.gain.disconnect();
    this.playing = this.playing.filter(other => other !== item);
  }
}
