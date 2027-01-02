/*
Neptune

Christian Nold & Sebastian Nold Boraschi 2024
with Claude 3.5 Sonnet, DeepSeek, Chat GTP
*/

// Everything that more than one file needs to know. Things of a kind, such as all the aliens, are
// kept by their own class, for example Alien.aliens.

// --- Measurements ---
const TWO_PI = Math.PI * 2;

// The view is always VIEW_HEIGHT units tall, whatever the window size. The canvas is
// scaled to fit the window; only the visible width varies, with the aspect ratio.
const VIEW_HEIGHT = 960;

// The ground goes on below the bottom of the screen. This is as far down as anything can get. There is bedrock above it,
// see bedrockAt
const GROUND_BOTTOM = 1920;
const MIN_VIEW_ASPECT = 1.25;
const MAX_VIEW_ASPECT = 2.4;
const RENDER_DENSITY = 1; // Canvas pixels per CSS pixel. Raise towards 2 for sharper Retina output (slower)

// --- Time ---
// The simulation advances in fixed 60 Hz steps, independent of the display's frame rate.
const STEP_MS = 1000 / 60;
let gameFrame = 0; // Simulation steps so far. Use this instead of p5's frameCount
let gameRun = 0; // Increases on every reset, so delayed callbacks can tell their game has ended

// --- The game being played ---
let gameState; // 'loading', 'title', 'start', 'playing', 'gameOver', 'victory', 'error' or 'unsupported'
let gameMode = 'singlePlayer'; // or 'twoPlayer'
let level = 1;
let money;
const baseEnergy = 10000;
let maxEnergy = 15000;
let energy;
const lowEnergy = 1500; // Below this there is a warning
let alienEnergy = 10000; // What the second player has to spend
let showLevelTransition = false;
let atEarth = false; // Neptune has been moved next to Earth
let gameOverAt = 0; // The step when the player was blown up
let notice = { words: '', until: 0 }; // A short message on the screen, and the step when it goes away
const GAME_OVER_DELAY = 130; // Steps to watch the explosion for, before the words appear

// --- The player ---
let ship;
let astronaut;
let isWalking = false; // Out of the ship, on foot
let pod; // The hydrogen pod waiting to be collected
let activeMissile = null;
let activeDrone = null;
let cameraFollowsMissile = false;
let cameraFollowsDrone = false;
let upgrades, upgradeMenu;

// --- The world ---
let worldWidth = 9000; // Distance once round the world. A multiple of 10. See world/loop.js
let moonSurface;
let landmarks = []; // Where the big features of the landscape are. See world/landmarks.js
let gravity;
let wind;
let windAngle;
let windForce = 0;
const maxWindForce = 0.01;
let dayNightCycle = 0; // 0 to 1, representing the full cycle
let backgroundStars = [];
let shootingStars = [];
let shootingStarFrequency = 0.0001;

let turrets = [];
let bombs = [];
let explosions = [];
let alienQueen = null;
let alienKing = null;

// --- Weather and disasters ---
let earthquakeManager;
let tectonicShiftManager;
let magneticStorm;
let methaneBlizzard;
let heliumBlizzard;
let rainbowrain;
let storm;
let quantumStorm;
let eclipse;
let lightningStorm;

// --- The camera: what part of the world is on screen ---
let cameraOffset = 0;
let viewLeft, viewRight, viewTop, viewBottom;

// --- Services ---
let debug;
let soundManager;
let windSound;
let ambientMusic;
let announcer;
let versionManager;

// --- Assets ---
let font;
let neptuneImage;
let earthImage;
let featureNames = null; // Loaded from assets/feature_names.json
