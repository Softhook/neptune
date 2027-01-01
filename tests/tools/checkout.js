// Gives the folder holding another version of the game: a folder as it is, or a branch or commit unpacked from git
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { PROJECT } = require('../support/server');

function checkOut(ref) {
  if (fs.existsSync(path.join(ref, 'index.htm'))) return path.resolve(ref);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'neptune-'));
  const archive = execFileSync('git', ['archive', ref], { cwd: PROJECT, maxBuffer: 1e9 });
  execFileSync('tar', ['-x', '-C', folder], { input: archive });
  return folder;
}

module.exports = { checkOut };
