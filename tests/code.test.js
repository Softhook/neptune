// The files fit together. They share one global scope, and nothing else would notice a missing one
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map(file => `src/${file}`).filter(file => file.endsWith('.js'));
const loaded = [...read('index.htm').matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);

test('every file is loaded once, and exists', () => {
  assert.deepEqual(loaded.filter(file => file.startsWith('src/')).sort(), [...files].sort());
  for (const file of loaded) assert.ok(fs.existsSync(path.join(root, file)), file);
});

test('no name is misspelt, unused or declared twice', () => {
  try {
    execFileSync('npx', ['eslint', 'src', 'tests', 'eslint.config.js'], { cwd: root, encoding: 'utf8' });
  } catch (error) {
    assert.fail(error.stdout || error.message);
  }
  const owner = {};
  for (const file of files) {
    for (const [, name] of read(file).matchAll(/^(?:class|function|const|let) (\w+)/gm)) {
      assert.ok(!owner[name], `${name} is in both ${owner[name]} and ${file}`);
      owner[name] = file;
    }
  }
});

test('every sound that is played exists', () => {
  // These have never had a sound file, and play nothing
  const silent = ['artifactDestroy', 'helium', 'shipDestruction', 'supplyCollect'];
  const table = read('src/audio/soundManager.js').match(/static SOUNDS = \{([\s\S]*?)\n  \};/)[1];
  const known = [...table.matchAll(/^ +(\w+):/gm)].map(match => match[1]);
  const made = [...table.matchAll(/^ +(\w+):.*\bmake:/gm)].map(match => match[1]); // Worked out by the game, so there is no file
  for (const name of known.filter(name => !made.includes(name))) assert.ok(fs.existsSync(path.join(root, `assets/${name}.wav`)), name);
  const played = files.flatMap(file => [...read(file).matchAll(/soundManager\.(?:play|loop|loopIfNotPlaying|stop|isPlaying)\('(\w+)'/g)].map(match => match[1]));
  assert.deepEqual([...new Set(played)].filter(name => !known.includes(name)).sort(), silent);
});
