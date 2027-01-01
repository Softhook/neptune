// Everything that makes a sound shares one audio context. Speech is separate, and goes through the browser
let sharedAudioContext = null;

function getAudioContext() {
  if (!sharedAudioContext) sharedAudioContext = new (window.AudioContext || window.webkitAudioContext)();
  return sharedAudioContext;
}

// Browsers keep a page silent until the player has pressed something
function wakeAudio() {
  const context = getAudioContext();
  if (context.state !== 'running') context.resume().catch(error => debug.log('Sound is not available yet', error));
}
