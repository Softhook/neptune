// What the tests use to open the game. All tests in a file share one browser, and each opens the game
// in a page of its own, so they can run side by side and none can disturb another.
//
//   const { play } = require('./support/play');
//   test('ships fall', play(async ({ run }) => assert.ok(await run(() => ship.pos.y > 100))));
//
// run() runs its function inside the page, where Lab (see in-page.js) moves the game along. The game
// fails the test by itself if it reports an error or a warning.
const assert = require('node:assert/strict');
const { after } = require('node:test');
const { openGame, launch } = require('./game');

let browser = null;
after(async () => browser && (await browser).close());

// options: seed, players (0 stays on the title screen), draw3D, and those of openGame
function play(options, check) {
  if (typeof options === 'function') return play({}, options);
  return async t => {
    browser = browser || launch();
    const game = await openGame({ browser: await browser, ...options });
    try {
      if (options.lab !== false) await game.begin(options.seed, options);
      await check(game, t);
      assert.deepEqual(game.problems, [], 'the game reported problems');
    } finally {
      await game.close();
    }
  };
}

module.exports = { play };
