// Measures how fast the game is in a few busy situations, in both looks.
//
//   npm run bench              this folder
//   npm run bench -- main      this folder next to a branch or commit
//
// "step" is one 60th of a second of game logic, and "draw" the work of drawing once, without that of the
// graphics card. "fps" is how often everything together could be done. Close other programs first.
const { openGame, launch } = require('../support/game');
const { PROJECT } = require('../support/server');
const { checkOut } = require('./checkout');
const { scenarios } = require('../support/scenarios');

const SITUATIONS = ['patrol', 'defences', 'infested with plants', 'king', 'helium blizzard', 'rainbow rain', 'meteor shower'];
const WARM_UP = 60, FRAMES = 240;

async function measure(browser, root, name, draw3D) {
  const game = await openGame({ root, browser, width: 1470, height: 956 }), scene = scenarios[name];
  try {
    await game.begin(1, { draw3D });
    return await game.run(([setup, each, warmUp, frames]) => {
      eval(`(${setup})`)();
      each = eval(`(${each})`);
      Lab.step(200, each);
      return new Promise(done => {
        let n = -warmUp, started, step = 0, draw = 0;
        const next = () => {
          const start = Lab.now();
          if (n === 0) started = start;
          if (n === frames) return done({ step: step / frames, draw: draw / frames, fps: frames * 1000 / (start - started) });
          Lab.step(1, () => each(200 + warmUp + n));
          const middle = Lab.now();
          Lab.frame();
          if (n >= 0) { step += middle - start; draw += Lab.now() - middle; }
          n++;
          requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      });
    }, [scene.setup.toString(), scene.each.toString(), WARM_UP, FRAMES]);
  } finally {
    await game.close();
  }
}

async function main() {
  const ref = process.argv[2], versions = [['now', PROJECT]];
  if (ref) versions.unshift([ref.slice(-12), checkOut(ref)]);
  const browser = await launch({ uncapped: true }), rows = [];
  for (const name of SITUATIONS) {
    for (const draw3D of [true, false]) {
      for (const [version, root] of versions) {
        // The better of two, to leave out the work of other programs
        const runs = [await measure(browser, root, name, draw3D), await measure(browser, root, name, draw3D)];
        const best = key => Math.min(...runs.map(run => run[key])).toFixed(2);
        rows.push({ situation: name, look: draw3D ? '3D' : '2D', version, 'step ms': best('step'), 'draw ms': best('draw'), fps: Math.round(Math.max(...runs.map(run => run.fps))) });
      }
    }
  }
  console.table(rows);
  await browser.close();
}

main();
