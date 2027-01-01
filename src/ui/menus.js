// Every screen outside play: loading, title, start, game over, victory and error, plus the upgrade
// menu and the panels they are made of. These only draw; keys are handled in game/input.js.
//
// The game's font has no brackets, and its small letters are decorated, so text here is in capitals.
const Menus = (() => {
  const INK = 'rgba(12, 14, 16, 0.86)';
  const LINE = 'rgba(134, 146, 142, 0.5)';
  const WHITE = '#e2dfd2', SOFT = '#a3ada8', GOLD = '#cf9a42', RED = '#d4502f', GREEN = '#9db068', CYAN = '#8fb4b0';
  const ARROWS = { LEFT: Math.PI, RIGHT: 0, UP: -Math.PI / 2, DOWN: Math.PI / 2 };

  // --- Building blocks ---
  function cutCorners(x, y, w, h, cut) {
    const ctx = drawingContext;
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
  }

  // A dark sheet with two corners cut off and a few lit facets, like the landscape
  function panel(x, y, w, h, { cut = 22, fill = INK, line = LINE } = {}) {
    const ctx = drawingContext;
    ctx.save();
    cutCorners(x, y, w, h, cut);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.save();
    ctx.clip();
    [[0, 0, 0.45, 0, 0.16, 1, 0.07], [0.45, 0, 1, 0, 0.72, 1, 0.035], [1, 0.2, 1, 1, 0.55, 1, 0.06]].forEach(([ax, ay, bx, by, cx, cy, shine]) => {
      ctx.beginPath();
      ctx.moveTo(x + ax * w, y + ay * h);
      ctx.lineTo(x + bx * w, y + by * h);
      ctx.lineTo(x + cx * w, y + cy * h);
      ctx.fillStyle = `rgba(140, 152, 148, ${shine})`;
      ctx.fill();
    });
    ctx.restore();
    cutCorners(x, y, w, h, cut);
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function write(words, x, y, size, color = WHITE, align = LEFT) {
    noStroke();
    fill(color);
    textFont(font);
    textSize(size);
    textAlign(align, CENTER);
    text(words, x, y);
  }

  const widthOf = (words, size) => { textFont(font); textSize(size); return textWidth(words); };

  function arrow(x, y, angle, size, color) {
    push();
    translate(x, y);
    rotate(angle);
    noStroke();
    fill(color);
    triangle(size, 0, -size * 0.7, -size * 0.85, -size * 0.7, size * 0.85);
    pop();
  }

  // A key you can press. Returns its width
  function keyCap(label, x, y, size = 30) {
    const wide = ARROWS[label] !== undefined ? size : Math.max(size, widthOf(label, size * 0.5) + size * 0.6);
    const ctx = drawingContext;
    ctx.save();
    cutCorners(x, y - size / 2 + 3, wide, size, size * 0.2);
    ctx.fillStyle = '#55605f';
    ctx.fill();
    cutCorners(x, y - size / 2, wide, size, size * 0.2);
    ctx.fillStyle = '#b9b6a8';
    ctx.fill();
    ctx.restore();
    if (ARROWS[label] !== undefined) arrow(x + wide / 2, y, ARROWS[label], size * 0.24, '#1d2122');
    else write(label, x + wide / 2, y, size * 0.5, '#1d2122', CENTER);
    return wide;
  }

  function keyRow(keys, words, x, y, column, room) {
    let at = x;
    for (const label of keys) at += keyCap(label, at, y) + 6;
    write(words, x + column, y, 16 * Math.min(1, room / widthOf(words, 16)), WHITE);
  }

  const glowing = (speed = 0.05) => 0.65 + 0.35 * Math.sin(gameFrame * speed);

  function prompt(words, x, y, size = 22) {
    const pieces = words.split('ENTER'), gap = size * 0.5, cap = size * 1.6;
    push();
    drawingContext.globalAlpha = glowing();
    const wide = widthOf(pieces[0], size) + gap + Math.max(cap, widthOf('ENTER', cap * 0.5) + cap * 0.6) + gap + widthOf(pieces[1], size);
    let at = x - wide / 2;
    write(pieces[0], at, y, size);
    at += widthOf(pieces[0], size) + gap;
    at += keyCap('ENTER', at, y, cap) + gap;
    write(pieces[1], at, y, size);
    pop();
  }

  // Draws the 3D stage, or a plain version when 3D is off
  function backdrop(stage) {
    if (Scene3D.active) {
      Scene3D.drawStage(stage);
      return;
    }
    background(0);
    push();
    imageMode(CENTER);
    if (stage.planet === 'earth') translate(width / 2, height / 2);
    else translate(width, 0);
    rotate(gameFrame * 0.0005);
    image(stage.planet === 'earth' ? earthImage : neptuneImage, 0, 0);
    pop();
    lettering(stage.lettering || []);
  }

  // Solid letters over whatever has been drawn so far, or flat ones when 3D is off
  function lettering(lines) {
    if (Scene3D.active) {
      Scene3D.drawStage({ lettering: lines });
      return;
    }
    for (const { text: words, y, size } of lines) {
      let fitted = size;
      while (widthOf(words, fitted) > width * 0.86) fitted *= 0.95;
      write(words.toLowerCase(), width / 2, height / 2 - y, fitted, GOLD, CENTER);
      write(words, width / 2, height / 2 - y, fitted, WHITE, CENTER);
    }
  }

  function shade(strength) {
    noStroke();
    fill(8, 9, 10, strength * 255);
    rect(0, 0, width, height);
  }

  // --- Screens ---
  function loading(progress) {
    background(10, 12, 14);
    const wide = width * 0.5, x = (width - wide) / 2, y = height / 2 + 10;
    write('LOADING', width / 2, height / 2 - 50, 46, WHITE, CENTER);
    panel(x, y, wide, 26, { cut: 8 });
    if (progress > 0) panel(x + 5, y + 5, (wide - 10) * Math.min(1, progress), 16, { cut: 5, fill: GOLD, line: GOLD });
  }

  function title(version) {
    backdrop({ planet: 'neptune', flyers: 'chase', lettering: [{ text: 'NEPTUNE', y: 40, size: 200 }] });
    const middle = width / 2;
    write('CHRISTIAN NOLD + SEBASTIAN NOLD BORASCHI', middle, height / 2 + 125, 25, WHITE, CENTER);
    write(version.toUpperCase(), middle, height / 2 + 162, 12, SOFT, CENTER);
    prompt('PRESS ENTER', middle, height / 2 + 250);
  }

  const CONTROLS = [
    ['IN THE SHIP', [
      [['LEFT', 'RIGHT'], 'STEER'],
      [['UP'], 'THRUST'],
      [['SPACE'], 'SHOOT'],
      [['DOWN'], 'DROP BOMB'],
      [['A'], 'PARACHUTE'],
      [['X'], 'GET OUT, WHEN LANDED'],
      [['D'], 'DEPLOY BASE']
    ]],
    ['ON FOOT', [
      [['LEFT', 'RIGHT'], 'WALK'],
      [['UP', 'DOWN'], 'AIM'],
      [['SPACE'], 'THROW BOMB, HOLD FOR POWER'],
      [['Z'], 'JUMP'],
      [['X'], 'ENTER SHIP OR WALKER'],
      [['T'], 'PLACE TURRET'],
      [['S'], 'PLACE SHIELD'],
      [['R'], 'DRILL RIG, IN HYDROGEN ZONES'],
      [['D'], 'DEPLOY BASE']
    ]],
    ['ANY TIME', [
      [['U'], 'BUY UPGRADES'],
      [['Q'], 'LAUNCH WINGMAN'],
      [['W'], 'LAUNCH GUIDED MISSILE'],
      [['L'], 'LAUNCH DRONE'],
      [['E'], 'LAUNCH WALKER ROBOT'],
      [['V'], 'SWITCH 3D ON OR OFF'],
      [['C'], 'CHANGE SHIP DESIGN'],
      [['F5'], 'SAVE GAME, OR SHIFT + S'],
      [['F6'], 'LOAD GAME, OR SHIFT + L']
    ]]
  ];
  const COLUMNS = [96, 96, 62]; // Room for the keys in each panel

  function start() {
    backdrop({ planet: 'neptune' });
    shade(0.3);
    lettering([{ text: 'NEPTUNE', y: 395, size: 92 }]);
    const wide = Math.min(1240, width - 60), left = (width - wide) / 2, gap = 20;
    write('DESTROY THE ALIEN ECOSYSTEM AND BRING RED HYDROGEN PODS TO YOUR BASE', width / 2, 172, 18, CYAN, CENTER);

    const half = (wide - gap) / 2;
    [['1', 'SOLO', 'YOU AGAINST THE ALIENS'], ['2', 'TWO PLAYERS', 'HUMAN AGAINST ALIEN COMMANDER']].forEach(([label, name, note], i) => {
      const x = left + i * (half + gap), line = `rgba(207, 154, 66, ${(0.35 + 0.6 * glowing()).toFixed(2)})`;
      panel(x, 212, half, 112, { line });
      keyCap(label, x + 30, 268, 62);
      write(name, x + 122, 252, 32, WHITE);
      write(note, x + 122, 290, 15, SOFT);
    });

    const third = (wide - gap * 2) / 3, top = 348, tall = 500;
    CONTROLS.forEach(([heading, rows], i) => {
      const x = left + i * (third + gap);
      panel(x, top, third, tall);
      write(heading, x + 26, top + 36, 22, GOLD);
      rows.forEach(([keys, words], row) => keyRow(keys, words, x + 26, top + 86 + row * 45, COLUMNS[i], third - COLUMNS[i] - 40));
    });
    write('PRESS 1 OR 2 TO BEGIN', width / 2, 896, 22, `rgba(244, 248, 255, ${glowing().toFixed(2)})`, CENTER);
  }

  const facts = list => {
    const each = 190, x = width / 2 - each * list.length / 2;
    list.forEach(([label, value], i) => {
      write(String(value), x + each * (i + 0.5), height / 2 + 72, 38, GOLD, CENTER);
      write(label, x + each * (i + 0.5), height / 2 + 108, 14, SOFT, CENTER);
    });
  };

  function gameOver() {
    shade(0.35);
    lettering([{ text: 'GAME OVER', y: 110, size: 130, color: '#a8351c' }]);
    panel(width / 2 - 260, height / 2 + 30, 520, 190);
    facts([['LEVEL', level], ['MONEY', money]]);
    prompt('PRESS ENTER', width / 2, height / 2 + 172, 18);
  }

  function victory() {
    backdrop({ planet: 'earth', flyers: 'escort', lettering: [{ text: 'VICTORY', y: 385, size: 120, color: '#cf9a42' }] });
    const ctx = drawingContext, dusk = ctx.createLinearGradient(0, height * 0.6, 0, height);
    dusk.addColorStop(0, 'rgba(2, 3, 8, 0)');
    dusk.addColorStop(0.45, 'rgba(2, 3, 8, 0.75)');
    dusk.addColorStop(1, 'rgba(2, 3, 8, 0.95)');
    ctx.fillStyle = dusk; // Darkens the bottom of the picture, so the words stand out
    ctx.fillRect(0, height * 0.6, width, height * 0.4);
    write('CONGRATULATIONS COMMANDER', width / 2, height - 190, 44, WHITE, CENTER);
    write('YOU HAVE SAVED EARTH!', width / 2, height - 136, 26, CYAN, CENTER);
    write(`LEVEL ${level}`, width / 2, height - 96, 18, SOFT, CENTER);
    prompt('PRESS ENTER', width / 2, height - 46, 18);
  }

  // A short message near the top, over any screen. It fades at the end
  function showNotice() {
    const left = notice.until - gameFrame;
    if (left <= 0) return;
    push();
    drawingContext.globalAlpha = Math.min(1, left / 30);
    const words = notice.words.toUpperCase(), wide = widthOf(words, 22) + 70;
    panel((width - wide) / 2, 60, wide, 52, { cut: 12 });
    write(words, width / 2, 86, 22, WHITE, CENTER);
    pop();
  }

  function error() {
    background(10, 12, 14);
    panel(width / 2 - 320, height / 2 - 110, 640, 220, { line: RED });
    write('SOMETHING WENT WRONG', width / 2, height / 2 - 35, 32, RED, CENTER);
    write('PRESS ANY KEY TO RESTART', width / 2, height / 2 + 35, 18, WHITE, CENTER);
  }

  // --- Upgrades ---
  function upgradeList(available, selected) {
    const entries = Object.values(available), rowHeight = 46, wide = 800, tall = entries.length * rowHeight + 150;
    const x = (width - wide) / 2, y = (height - tall) / 2, right = x + wide - 34;
    push();
    shade(0.45);
    panel(x, y, wide, tall, { cut: 30 });
    write('UPGRADES', x + 40, y + 42, 34, WHITE);
    write(`MONEY ${money}`, right, y + 42, 24, GOLD, RIGHT);

    entries.forEach((upgrade, i) => {
      const middle = y + 82 + rowHeight * (i + 0.5), chosen = i === selected, full = upgrade.level >= upgrade.maxLevel;
      if (chosen) panel(x + 16, middle - 20, wide - 32, 40, { cut: 10, fill: 'rgba(92, 104, 102, 0.55)', line: GOLD });
      write(upgrade.description.toUpperCase(), x + 40, middle, 18, full ? SOFT : WHITE);
      if (upgrade.maxLevel <= 10) { // A gem for each level
        for (let level = 0; level < upgrade.maxLevel; level++) {
          const gx = x + 500 + level * 17;
          noStroke();
          fill(level < upgrade.level ? CYAN : '#3b4344');
          quad(gx, middle - 8, gx + 6, middle, gx, middle + 8, gx - 6, middle);
        }
      } else {
        write(`BOUGHT ${upgrade.level}`, x + 494, middle, 15, SOFT);
      }
      write(full ? 'MAX' : String(upgrade.cost), right, middle, 20, full ? SOFT : upgrade.cost > money ? RED : GREEN, RIGHT);
    });

    const foot = y + tall - 34;
    let at = x + 40;
    for (const [keys, words] of [[['UP', 'DOWN'], 'CHOOSE'], [['ENTER'], 'BUY'], [['U'], 'CLOSE']]) {
      for (const label of keys) at += keyCap(label, at, foot, 26) + 5;
      write(words, at + 6, foot, 15, SOFT);
      at += widthOf(words, 15) + 40;
    }
    pop();
  }

  return { loading, title, start, gameOver, victory, error, upgradeList, notice: showNotice };
})();
