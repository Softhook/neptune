class WindSoundGenerator {
  constructor() {
    this.audioContext = getAudioContext();
    this.masterGain = this.audioContext.createGain();
    this.masterGain.connect(this.audioContext.destination);

    this.noiseChains = [];
    for (let i = 0; i < 3; i++) {
      this.noiseChains.push(this.createNoiseChain());
    }

    this.isPlaying = false;
    this.baseVolume = 0.3;
    this.windForce = 0;
  }

  createNoiseChain() {
    const filter = this.audioContext.createBiquadFilter();
    const gain = this.audioContext.createGain();

    filter.connect(gain);
    gain.connect(this.masterGain);

    filter.type = 'lowpass';
    filter.frequency.value = this.randomRange(400, 1000);
    filter.Q.value = this.randomRange(0.5, 2);

    gain.gain.value = this.randomRange(0.1, 0.3);

    // Create an LFO for filter modulation
    const lfo = this.audioContext.createOscillator();
    const lfoGain = this.audioContext.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = this.randomRange(0.1, 0.3);
    lfoGain.gain.value = this.randomRange(50, 200);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    return { filter, gain, lfo, lfoGain };
  }

  createNoise() {
    const bufferSize = 2 * this.audioContext.sampleRate;
    const noiseBuffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
    const output = noiseBuffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 3.5;
    }

    const source = this.audioContext.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    return source;
  }

  randomRange(min, max) {
    return Math.random() * (max - min) + min;
  }

  start() {
    if (!this.isPlaying) {
      this.noiseChains.forEach(chain => {
        const noise = this.createNoise();
        noise.connect(chain.filter);
        noise.start();
        chain.currentNoise = noise;
      });
      this.isPlaying = true;
      this.scheduleVariations();
    }
  }

  stop() {
    if (this.isPlaying) {
      this.noiseChains.forEach(chain => {
        if (chain.currentNoise) {
          chain.currentNoise.stop();
          chain.currentNoise.disconnect();
          delete chain.currentNoise;
        }
      });
      this.isPlaying = false;
      if (this.variationTimeout) {
        clearTimeout(this.variationTimeout);
      }
    }
  }

  // Called every step, but the sound only needs telling when the wind changes
  setWindForce(force) {
    if (force === this.windForce) return;
    this.windForce = force;
    this.soundLike(force, 2);
  }

  soundLike(force, transitionTime) {
    const normalizedWindForce = constrain(force / maxWindForce, 0, 1);
    const volume = this.baseVolume + normalizedWindForce * 0.7;
    this.masterGain.gain.setTargetAtTime(volume, this.audioContext.currentTime, transitionTime);

    this.noiseChains.forEach((chain, index) => {
      const baseFreq = 400 + index * 200;
      const maxFreq = baseFreq + 1600;
      const frequency = baseFreq + (maxFreq - baseFreq) * normalizedWindForce;
      chain.filter.frequency.setTargetAtTime(frequency, this.audioContext.currentTime, transitionTime);

      const q = 0.5 + 4.5 * normalizedWindForce;
      chain.filter.Q.setTargetAtTime(q, this.audioContext.currentTime, transitionTime);

      const modulationIntensity = 50 + 150 * normalizedWindForce;
      chain.lfoGain.gain.setTargetAtTime(modulationIntensity, this.audioContext.currentTime, transitionTime);
    });
  }

  scheduleVariations() {
    const variationTime = this.randomRange(1, 5);
    this.variationTimeout = setTimeout(() => {
      const gust = (Math.random() - 0.5) * 0.3 * maxWindForce;
      this.soundLike(this.windForce + gust, this.randomRange(0.5, 2));

      // Randomly adjust LFO frequencies
      this.noiseChains.forEach(chain => {
        chain.lfo.frequency.setTargetAtTime(this.randomRange(0.1, 0.3), this.audioContext.currentTime, 1);
      });

      this.scheduleVariations();
    }, variationTime * 1000);
  }
}
