// Checks that a change to the code has not changed the game. It plays every scenario in two versions,
// with the same seed, and compares them step by step: positions, energy, random numbers, timers,
// sounds, announcements and, now and then, the finished picture.
//
//   npm run compare                     this folder against the last commit
//   npm run compare -- main             against a branch or commit
//   npm run compare -- main patrol king only these scenarios
const { openGame, launch } = require('../support/game');
const { PROJECT } = require('../support/server');
const { checkOut } = require('./checkout');
const { scenarios, playThrough } = require('../support/scenarios');

async function play(browser, root, name, options) {
  const game = await openGame({ root, browser });
  try {
    const result = await playThrough(game, name, { draw: true, ...options });
    return { ...result, problems: game.problems };
  } catch (error) {
    return { failed: error.message.split('\n').slice(0, 4).join('\n    '), samples: [], events: [] };
  } finally {
    await game.close();
  }
}

// The first thing that differs, or null
function firstDifference(a, b) {
  if (a.failed || b.failed) return a.failed === b.failed ? null : { what: 'an error', before: a.failed, after: b.failed };
  for (let i = 0; i < a.samples.length; i++) {
    const parts = Object.keys(a.samples[i]).filter(key => a.samples[i][key] !== b.samples[i][key]);
    if (parts.length) return { step: a.samples[i].step, parts };
  }
  const i = Array.from({ length: Math.max(a.events.length, b.events.length) }).findIndex((_, i) => a.events[i] !== b.events[i]);
  return i < 0 ? null : { what: 'a sound or announcement', before: a.events[i], after: b.events[i] };
}

async function explain(browser, root, other, name, { step, parts }) {
  const [a, b] = await Promise.all([root, other].map(r => play(browser, r, name, { steps: step, detailAt: step })));
  for (const part of parts.slice(0, 6)) {
    if (part === 'drawing') continue;
    const [x, y] = [a, b].map(run => String(run.samples.at(-1)[part]));
    let at = 0;
    while (at < x.length && x[at] === y[at]) at++;
    console.log(`    ${part}:\n      before …${x.slice(Math.max(0, at - 60), at + 80)}\n      after  …${y.slice(Math.max(0, at - 60), at + 80)}`);
  }
}

async function main() {
  const [ref = 'HEAD', ...wanted] = process.argv.slice(2);
  const before = checkOut(ref), names = wanted.length ? wanted : Object.keys(scenarios);
  let different = 0;
  const queue = [...names];
  const browser = await launch(); // Shared, as Chrome sometimes hangs if several are started at once
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const start = Date.now(), took = () => `${((Date.now() - start) / 1000).toFixed(0)} s`;
      const [a, b] = await Promise.all([play(browser, before, name), play(browser, PROJECT, name)]);
      const difference = firstDifference(a, b);
      if (!difference) {
        console.log(`same       ${name} (${took()})${a.failed ? `  (both fail: ${a.failed})` : ''}`);
        continue;
      }
      different++;
      console.log(`DIFFERENT  ${name}: ${difference.parts ? `${difference.parts.join(', ')} at step ${difference.step}` : difference.what}`);
      if (difference.parts) await explain(browser, before, PROJECT, name, difference);
      else console.log(`    before ${difference.before}\n    after  ${difference.after}`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  await browser.close();
  console.log(different ? `\n${different} of ${names.length} scenarios differ` : `\nAll ${names.length} scenarios play out the same`);
  process.exitCode = different ? 1 : 0;
}

main();
