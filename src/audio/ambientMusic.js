class AmbientMusicGenerator {
  constructor() {
    this.audioContext = getAudioContext();
    this.masterGain = this.audioContext.createGain();
    this.masterGain.connect(this.audioContext.destination);

    this.baseVolume = 0.15;
    this.energyFactor = 1;

    // Musical parameters
    this.scale = [0, 2, 4, 5, 7, 9, 11]; // Major scale
    this.baseNote = 48; // C2 for a deeper sound
    this.chordProgression = [0, 5, 3, 4]; // I-VI-IV-V progression
    this.currentChordIndex = 0;

    this.pads = [];
    this.melody = null;

    this.createPads();
    this.createMelody();
    this.isPlaying = false;

    // What happens next. Kept so that stopping the music stops these too
    this.chordTimer = null;
    this.noteTimer = null;
    this.swellTimer = null;
  }

  createPads() {
    for (let i = 0; i < 4; i++) {
      const osc = this.audioContext.createOscillator();
      const gain = this.audioContext.createGain();
      const lfo = this.audioContext.createOscillator();
      const lfoGain = this.audioContext.createGain();

      osc.type = 'sine';
      gain.gain.value = this.baseVolume * 0.25;

      lfo.type = 'sine';
      lfo.frequency.value = 0.01 + Math.random() * 0.02; // 0.01 to 0.03 Hz (30 to 100 seconds per cycle)
      lfoGain.gain.value = 0.1 + Math.random() * 0.1; // 0.1 to 0.2 Hz depth

      osc.connect(gain);
      gain.connect(this.masterGain);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);

      this.pads.push({ osc, gain, lfo, lfoGain });
    }
  }

  createMelody() {
    const osc = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    const filter = this.audioContext.createBiquadFilter();

    osc.type = 'sine';
    gain.gain.value = 0;
    filter.type = 'lowpass';
    filter.frequency.value = 500;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    this.melody = { osc, gain, filter };
  }

  start() {
    if (this.isPlaying) return;

    const now = this.audioContext.currentTime;
    this.pads.forEach(pad => {
      pad.osc.start(now);
      pad.lfo.start(now);
    });
    this.melody.osc.start(now);
    this.playChordProgression();
    this.playMelody();
    this.isPlaying = true;
  }

  stop() {
    clearTimeout(this.chordTimer);
    clearTimeout(this.noteTimer);
    clearTimeout(this.swellTimer);
    if (!this.isPlaying) return;
    this.isPlaying = false;

    for (const { osc, gain, lfo } of this.pads) {
      osc.stop();
      lfo.stop();
      gain.disconnect();
    }
    this.melody.osc.stop();
    this.melody.gain.disconnect();
  }

  // Oscillators can only be used once, so new ones are needed to start again
  reset() {
    this.stop();
    this.pads = [];
    this.currentChordIndex = 0;
    this.energyFactor = 1;
    this.createPads();
    this.createMelody();
  }

  playChordProgression() {
    const now = this.audioContext.currentTime;
    const chordRoot = this.baseNote + this.chordProgression[this.currentChordIndex];

    this.pads.forEach((pad, i) => {
      const noteInChord = chordRoot + this.scale[(i * 2) % this.scale.length];
      const freq = this.midiToFreq(noteInChord);
      pad.osc.frequency.setTargetAtTime(freq, now, 5); // Slow transition over 5 seconds
    });

    this.currentChordIndex = (this.currentChordIndex + 1) % this.chordProgression.length;
    clearTimeout(this.chordTimer); // A new level also changes the chord
    this.chordTimer = setTimeout(() => this.playChordProgression(), 30000); // Change chord every 30 seconds
  }

  playMelody() {
    const now = this.audioContext.currentTime;
    const noteIndex = Math.floor(Math.random() * this.scale.length);
    const note = this.baseNote + this.scale[noteIndex] + 12; // One octave higher
    const freq = this.midiToFreq(note);

    this.melody.osc.frequency.setTargetAtTime(freq, now, 2);
    this.melody.gain.gain.setTargetAtTime(this.baseVolume * 0.1, now, 2);
    this.melody.gain.gain.setTargetAtTime(0, now + 5, 3);

    const nextNoteTime = 10 + Math.random() * 10; // Play a note every 10-20 seconds
    this.noteTimer = setTimeout(() => this.playMelody(), nextNoteTime * 1000);
  }

  setEnergyFactor(factor) {
    this.energyFactor = factor;
    const now = this.audioContext.currentTime;
    this.masterGain.gain.setTargetAtTime(this.baseVolume * factor, now, 5);

    // Adjust LFO depths based on energy
    this.pads.forEach(pad => {
      const newDepth = (0.1 + Math.random() * 0.1) * factor;
      pad.lfoGain.gain.setTargetAtTime(newDepth, now, 5);
    });

    // Adjust melody filter frequency
    const newFilterFreq = 500 * factor;
    this.melody.filter.frequency.setTargetAtTime(newFilterFreq, now, 5);
  }

  newLevel() {
    const now = this.audioContext.currentTime;

    // Gentle swell
    this.masterGain.gain.setTargetAtTime(this.baseVolume * 1.5, now, 5);

    // Return to normal after swell
    clearTimeout(this.swellTimer);
    this.swellTimer = setTimeout(() => {
      this.masterGain.gain.setTargetAtTime(this.baseVolume * this.energyFactor, now + 10, 5);
    }, 15000);

    // Slowly change the base note
    this.baseNote = 48 + Math.floor(Math.random() * 7) * 2; // Random even number between 48 and 60
    this.playChordProgression();
  }

  midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
}
