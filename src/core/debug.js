class Debug {
  constructor() {
    if (Debug.instance) {
      return Debug.instance;
    }
    Debug.instance = this;

    this.isEnabled = false;
    this.startTime = Date.now();
    this.logHistory = [];
    this.maxLogHistory = 10000;
  }

  static getInstance() {
    if (!Debug.instance) {
      Debug.instance = new Debug();
    }
    return Debug.instance;
  }

  toggle() {
    this.isEnabled = !this.isEnabled;
    console.log(`Debug mode is now ${this.isEnabled ? 'ON' : 'OFF'}`);
    this.log(`Debug mode is now ${this.isEnabled ? 'ON' : 'OFF'}`);
  }

  log(message, ...args) {
    if (!this.isEnabled) return;
    const logEntry = `[${this.getTimestamp()}] ${message}`;
    console.log(logEntry, ...args);
    this.addToLogHistory(logEntry);
  }

  warn(message, ...args) {
    if (!this.isEnabled) return;
    const logEntry = `[${this.getTimestamp()}] WARNING: ${message}`;
    console.warn(logEntry, ...args);
    this.addToLogHistory(logEntry);
  }

  error(message, ...args) {
    if (!this.isEnabled) return;
    const logEntry = `[${this.getTimestamp()}] ERROR: ${message}`;
    console.error(logEntry, ...args);
    this.addToLogHistory(logEntry);
  }

  getTimestamp() {
    const elapsed = Date.now() - this.startTime;
    const seconds = Math.floor(elapsed / 1000);
    const milliseconds = elapsed % 1000;
    return `${seconds}.${milliseconds.toString().padStart(3, '0')}`;
  }

  addToLogHistory(logEntry) {
    this.logHistory.push(logEntry);
    if (this.logHistory.length > this.maxLogHistory) {
      this.logHistory.shift();
    }
  }

  saveLogsToFile() {
    console.log('Attempting to save logs to file...');
    if (this.logHistory.length === 0) {
      console.warn('No logs to save.');
      return;
    }

    try {
      const blob = new Blob([this.logHistory.join('\n')], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `debug_log_${new Date().toISOString()}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      console.log('Debug logs saved to file successfully.');
    } catch (error) {
      console.error('Error saving logs to file:', error);
    }
  }
}
