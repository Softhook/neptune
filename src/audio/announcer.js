class Announcement {
  constructor() {
    this.synthesis = window.speechSynthesis;
    this.voices = [];
    this.currentVoice = null;
    this.queue = [];
    this.maxQueueSize = 30;
    this.delayed = new Set(); // Timers of announcements that are still to come
    this.state = 'idle';
    this.currentUtterance = null; // Never read. Chrome may drop speech that nothing refers to, and then it never ends
    this.volume = 1.0;
    this.rate = 1.0;
    this.pitch = 1.0;

    this.isInitialized = false;
    this.isLoading = false;
    this.maxRetries = 3;

    // Default voice preferences by name
    this.defaultVoiceNames = [
      'Kate', // Index 0: Main announcer voice
      'Microsoft David', // Index 1: Mission Voice
      'Google US English', // Index 2: Alternative voice
      'Daniel', // Index 3: British male Narrator
      'Microsoft Zira' // Index 4: American female voice
    ];

    // Will store the actual voice objects that match our preferred names
    this.defaultVoices = [];

    this.initialize();
  }

  initialize() {
    if (this.isInitialized || this.isLoading) return;
    this.isLoading = true;
    this.loadVoices().then(found => {
      this.isLoading = false;
      this.isInitialized = found;
      if (!found) console.warn('This browser has no voices, so nothing will be announced');
    });
  }

  // Browsers may take a while to list their voices
  async loadVoices() {
    for (let attempt = 0; attempt < 50; attempt++) {
      this.voices = this.synthesis.getVoices();
      if (this.voices.length > 0) {
        this.setupDefaultVoices();
        return true;
      }
      await new Promise(done => setTimeout(done, 100));
    }
    return false;
  }

  // Sets up default voices based on name preferences
  setupDefaultVoices() {
    // Log available voices for debugging
    debug.log('Available voices:');
    this.voices.forEach((voice, index) => {
      debug.log(`${index}: ${voice.name} (${voice.lang})`);
    });

    // --- START: Improved Fallback Logic ---
    let ultimateEnglishFallback = null;

    // 1. Prioritize US English
    ultimateEnglishFallback = this.voices.find(v => v.lang.startsWith('en-US'));

    // 2. If no US, try British English
    if (!ultimateEnglishFallback) {
      ultimateEnglishFallback = this.voices.find(v => v.lang.startsWith('en-GB'));
    }

    // 3. If no US/GB, try *any* English
    if (!ultimateEnglishFallback) {
      ultimateEnglishFallback = this.voices.find(v => v.lang.startsWith('en'));
    }

    // 4. If absolutely NO English voice exists, use the very first voice available
    if (!ultimateEnglishFallback && this.voices.length > 0) {
      ultimateEnglishFallback = this.voices[0];
      console.warn(
        'No English voices found. Using the first available voice as fallback:',
        ultimateEnglishFallback.name,
        `(${ultimateEnglishFallback.lang})`
      );
    } else if (!ultimateEnglishFallback) {
      // Handle the extremely unlikely case of zero voices
      console.error('CRITICAL: No voices available on this system!');
      // You might want to disable speech synthesis entirely here
      this.isInitialized = false; // Mark as not initialized
      return; // Stop setup
    }
    // --- END: Improved Fallback Logic ---

    // Initialize with the determined best English fallback
    this.currentVoice = ultimateEnglishFallback; // Set main announcer voice
    this.defaultVoices = new Array(this.defaultVoiceNames.length).fill(ultimateEnglishFallback); // Fill defaults

    debug.log('Ultimate English Fallback chosen:', ultimateEnglishFallback.name, `(${ultimateEnglishFallback.lang})`);

    // Try to find matches for our preferred voice names
    this.defaultVoiceNames.forEach((name, index) => {
      let match = null;

      // Look for exact match first
      match = this.voices.find(v => v.name === name);

      // If no exact match, try partial match (prioritizing English)
      if (!match) {
        match = this.voices.find(
          v => v.name.toLowerCase().includes(name.toLowerCase()) && v.lang.startsWith('en') // Prioritize English partial matches
        );
      }
      if (!match) {
        match = this.voices.find(
          v => v.name.toLowerCase().includes(name.toLowerCase()) // Allow non-English partial if no English partial found
        );
      }

      // If still no match, try keyword match (Microsoft/Google, prioritizing English)
      if (!match && name.includes('Microsoft')) {
        match = this.voices.find(v => v.name.includes('Microsoft') && v.lang.startsWith('en'));
        if (!match) match = this.voices.find(v => v.name.includes('Microsoft')); // Non-English Microsoft if needed
      } else if (!match && name.includes('Google')) {
        match = this.voices.find(v => v.name.includes('Google') && v.lang.startsWith('en'));
        if (!match) match = this.voices.find(v => v.name.includes('Google')); // Non-English Google if needed
      }

      // If still no match, try to find a voice with matching language prefix
      if (!match) {
        const langPrefix = name.toLowerCase().includes('british') || name.toLowerCase().includes('daniel') ? 'en-GB' : 'en-US'; // Adjusted logic for Daniel
        match = this.voices.find(v => v.lang.startsWith(langPrefix));
      }

      // If we found a specific match better than the ultimate fallback, use it
      if (match) {
        this.defaultVoices[index] = match;
        debug.log(`Voice ${index} ('${name}') set to: ${match.name} (${match.lang})`);
      } else {
        // If no specific match found, it keeps the ultimateEnglishFallback assigned earlier
        debug.log(
          `No specific match found for voice ${index} ('${name}'), using ultimate fallback: ${this.defaultVoices[index].name} (${this.defaultVoices[index].lang})`
        );
      }
    });

    // Ensure the main announcer voice is the one intended for index 0
    this.currentVoice = this.defaultVoices[0];
    debug.log(`Final main announcer voice (index 0): ${this.currentVoice.name} (${this.currentVoice.lang})`);
  }

  speak(text, voiceIndex = 0, priority = 0, delay = 0) {
    if (!this.isInitialized) return false; // No voices, or not yet

    if (!text) {
      console.warn('Empty text provided to speak method');
      return false;
    }

    // Get the appropriate voice based on index
    let selectedVoice;

    // If voiceIndex is a number, use our mapped default voices
    if (typeof voiceIndex === 'number') {
      // Ensure index is within bounds of our default voices array
      const safeIndex = Math.max(0, Math.min(voiceIndex, this.defaultVoices.length - 1));
      selectedVoice = this.defaultVoices[safeIndex];
    }
    // If voiceIndex is a string (voice name), try to find it
    else if (typeof voiceIndex === 'string') {
      const matchedVoice = this.voices.find(v => v.name.toLowerCase().includes(voiceIndex.toLowerCase()));
      selectedVoice = matchedVoice || this.currentVoice;
    }
    // Fallback to current voice
    else {
      selectedVoice = this.currentVoice;
    }

    const announcement = {
      text,
      voice: selectedVoice,
      priority: Math.max(0, Math.min(priority, 2)), // Clamp priority between 0-2
      createdAt: Date.now(),
      retryCount: 0
    };

    if (delay > 0) {
      this.scheduleAnnouncement(announcement, delay);
    } else {
      this.addToQueue(announcement);
    }

    return true;
  }

  scheduleAnnouncement(announcement, delay) {
    const timer = setTimeout(() => {
      this.delayed.delete(timer);
      this.addToQueue(announcement, announcement.priority === 2);
    }, delay);
    this.delayed.add(timer);
  }

  addToQueue(announcement, first = false) {
    const index = first ? 0 : this.queue.findIndex(a => a.priority < announcement.priority);
    if (index === -1) {
      this.queue.push(announcement);
    } else {
      this.queue.splice(index, 0, announcement);
    }

    if (this.queue.length > this.maxQueueSize) {
      this.queue.pop();
    }

    this.processNextAnnouncement();
  }

  processNextAnnouncement() {
    if (!this.isInitialized || this.synthesis.speaking || this.state !== 'idle' || this.queue.length === 0) {
      return;
    }

    const announcement = this.queue.shift();
    if (announcement) {
      try {
        const utterance = new SpeechSynthesisUtterance(announcement.text);
        utterance.volume = this.volume;
        utterance.rate = this.rate;
        utterance.pitch = this.pitch;
        utterance.voice = announcement.voice;

        utterance.onstart = () => {
          this.state = 'speaking';
        };

        utterance.onend = () => {
          this.state = 'idle';
          this.currentUtterance = null;
          this.processNextAnnouncement();
        };

        utterance.onerror = event => {
          if (event.error === 'canceled' || event.error === 'interrupted') return utterance.onend(); // By dispose
          console.error('Speech error:', event.error);
          this.handleSpeechError(announcement);
        };

        this.currentUtterance = utterance;
        this.synthesis.speak(utterance);
      } catch (error) {
        console.error('Failed to create utterance:', error);
        this.handleSpeechError(announcement);
      }
    }
  }

  handleSpeechError(announcement) {
    if (announcement.retryCount < this.maxRetries) {
      announcement.retryCount++;
      debug.log(`Retrying announcement (attempt ${announcement.retryCount})`);
      this.queue.unshift(announcement);
    } else {
      console.error(`Failed to speak announcement after ${this.maxRetries} attempts`);
    }

    this.state = 'idle';
    this.currentUtterance = null;
    this.processNextAnnouncement();
  }

  // Says nothing more of what was planned
  dispose() {
    for (const timer of this.delayed) clearTimeout(timer);
    this.delayed.clear();
    this.queue = [];
    if (this.synthesis.speaking) this.synthesis.cancel();
  }
}
