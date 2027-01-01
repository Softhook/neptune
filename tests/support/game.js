// Opens the real game in a browser for a test. See in-page.js for how it is made repeatable.
const path = require('path');
const { chromium } = require('playwright-core');
const { serve, PROJECT } = require('./server');

// Uses the Chrome that is already installed. Set CHROME to the path of another Chromium browser if needed
// uncapped: draw as often as possible, instead of in step with the display
async function launch({ uncapped = false } = {}) {
  const options = process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' };
  return chromium.launch({
    ...options,
    headless: true,
    args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc',
      ...(uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])]
  });
}

// root: which copy of the game to open. lab: false leaves time, sound and chance alone.
// Pass a browser to open several games in turn without starting it again each time
async function openGame(options = {}) {
  // Now and then a page never finishes loading its sounds, when several are opened at once
  for (let attempt = 1; ; attempt++) {
    try {
      return await open(options);
    } catch (error) {
      if (attempt === 3 || error.name !== 'TimeoutError') throw error;
    }
  }
}

async function open({ root = PROJECT, width = 1280, height = 800, lab = true, browser }) {
  const server = await serve(root), ownBrowser = browser ? null : await launch();
  const context = await (browser || ownBrowser).newContext({ viewport: { width, height } });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const problems = [];
  const report = text => { if (!/Failed to (load|fetch)|getImageData|GPU stall/.test(text)) problems.push(text); };
  page.on('pageerror', error => report(`Uncaught: ${error.stack}`));
  page.on('dialog', dialog => { report(`Dialog: ${dialog.message()}`); dialog.dismiss(); });
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) report(`${message.type()}: ${message.text()}`); });
  page.on('response', response => { if (response.status() === 404 && !/favicon/.test(response.url())) report(`Missing file: ${response.url()}`); });
  await page.route('**api.github.com**', route => route.abort());
  if (lab) await page.addInitScript({ path: path.join(__dirname, 'in-page.js') });

  const close = async () => {
    await context.close();
    if (ownBrowser) await ownBrowser.close();
    server.close();
  };
  try {
    await page.goto(`${server.url}/index.htm`);
    await page.waitForFunction("typeof gameState !== 'undefined' && gameState === 'title'", null, { timeout: 20000 });
  } catch (error) {
    await close();
    if (problems.length) error.message += `\n${problems.join('\n')}`;
    throw error;
  }

  return {
    page, problems,
    run: (code, value) => page.evaluate(code, value),
    async begin(seed = 1, { players = 1, draw3D = false } = {}) {
      // p5 draws once more after noLoop, from a frame it had already asked for
      await page.evaluate('noLoop(); new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');
      await page.evaluate(([seed, players, draw3D]) => {
        Lab.begin(seed);
        if (players) Lab.play(players);
        if (Scene3D.active !== draw3D) Scene3D.toggle();
      }, [seed, players, draw3D]);
    },
    close
  };
}

module.exports = { openGame, launch };
