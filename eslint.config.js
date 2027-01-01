// The game is made of plain scripts that share one global scope, so nothing but this check would
// notice a misspelt name. The list of shared names is read from the scripts themselves.
const fs = require('fs');
const path = require('path');

const scripts = [...fs.readFileSync(path.join(__dirname, 'index.htm'), 'utf8').matchAll(/<script src="(src\/[^"]+)"/g)].map(m => m[1]);
const shared = {}; // Name to whether it can be reassigned
for (const script of scripts) {
  const code = fs.readFileSync(path.join(__dirname, script), 'utf8');
  for (const [, kind, names] of code.matchAll(/^(class|function|const|let) (\w+(?:, \w+)*)/gm)) {
    for (const name of names.split(', ')) shared[name] = kind === 'let' ? 'writable' : 'readonly';
  }
}

const list = names => Object.fromEntries(names.trim().split(/\s+/).map(name => [name, 'readonly']));
const p5 = list(`p5 createVector createCanvas resizeCanvas createGraphics color red green blue lerpColor background fill noFill stroke
  noStroke strokeWeight strokeJoin strokeCap push pop translate rotate scale ellipse rect line triangle quad arc point beginShape
  vertex endShape image imageMode text textSize textAlign textFont textWidth blendMode colorMode loadFont loadImage loadJSON
  random noise map lerp constrain dist floor ceil round abs min max sin cos atan2 sqrt radians degrees width height
  windowWidth windowHeight deltaTime frameRate pixelDensity drawingContext millis key keyCode keyIsDown mouseX mouseY fullscreen
  bezierVertex PI HALF_PI LEFT RIGHT CENTER TOP BOTTOM CLOSE BLEND ADD HSB RGB ROUND TRIANGLE_STRIP ENTER UP_ARROW DOWN_ARROW LEFT_ARROW RIGHT_ARROW
  BACKSPACE ESCAPE curveVertex rectMode`);
const browser = list(`window document console localStorage performance fetch URL Blob Image XMLHttpRequest SpeechSynthesisUtterance
  setTimeout clearTimeout setInterval clearInterval alert THREE`);

module.exports = [
  {
    files: ['src/**/*.js'],
    languageOptions: { sourceType: 'script', ecmaVersion: 2022, globals: { ...browser, ...p5, ...shared } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { vars: 'local', args: 'after-used', caughtErrors: 'all' }],
      'no-shadow': ['error', { builtinGlobals: false }],
      'no-const-assign': 'error',
      'no-global-assign': 'error', // The same, for names declared in another file
      'no-dupe-keys': 'error',
      'no-dupe-class-members': 'error',
      'no-unreachable': 'error',
      'no-fallthrough': 'error',
      'no-eval': 'error',
      'no-empty': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }]
    }
  },
  {
    files: ['src/core/state.js'],
    rules: { 'prefer-const': 'off' } // Reassigned by other files, which this rule can't see
  },
  {
    files: ['tests/**/*.js', 'eslint.config.js'],
    languageOptions: { sourceType: 'commonjs', ecmaVersion: 2022, globals: { ...list('require module process __dirname console Buffer setTimeout clearTimeout') } },
    rules: { 'no-unused-vars': 'error' }
  }
];
