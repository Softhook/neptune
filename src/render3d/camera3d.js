// Moves the 3D camera at key moments: it comes in close and round to one side when the ship lands, when the
// player walks or steers a missile, and when the player blows up.
//
// Flying uses the wide shot, in which every position of the game is at its own pixel. Every other
// shot turns and moves the camera around the player. Scene3D turns the numbers here into a camera.
//
// A shot has:
//   zoom   how many times closer than in the wide shot
//   yaw    how far round to the right the camera goes, in radians
//   pitch  how far down it goes, looking up
//   roll   how far it tips over
//   frame  how far down the screen to put the player, and
//   hold   how firmly to keep them there, from 0 to 1
//   lowest how far down the screen they can get, however deep they go. 880 if left out
//   pace   how quickly to get to this shot
//
// Reads game state only. Nothing here may change it, or call p5's random() or noise().
const Camera3D = (() => {
  const { clamp, mix, smooth, hash } = Maths3D;
  const PARTS = ['zoom', 'yaw', 'pitch', 'roll', 'hold', 'frame', 'lowest'];
  const WIDE = { zoom: 1, yaw: 0, pitch: 0, roll: 0, hold: 0, frame: 570, lowest: 880, pace: 0.085 };
  const OPENING = { zoom: 2.5, yaw: 0.72, pitch: 0.14, roll: 0, hold: 1, frame: 570 }; // Where a new game starts

  const SETTLE = 25;       // Steps on the ground before it counts as landed, so that a bounce does not
  const DANGER = 450;      // With enemies this close, the landed shot stays further back
  const WARY = 240;        // For this many steps after they have gone
  const JUMP = 300;        // If the view moves this far between two frames it is somewhere new, so don't glide there

  let now = { ...WIDE }, speed = {}, active = false;
  let kind = 'wide', since = 0, side = 1; // What is being shown, for how many steps, and from which side
  let landedFor = 0, wary = 0, focus = 0;
  let last = { frame: -1, run: -1, x: 0 };

  function kindOfShot() {
    if (gameState === 'gameOver') return 'death';
    if (cameraFollowsMissile && activeMissile && activeMissile.active) return 'missile';
    if (cameraFollowsDrone && activeDrone && activeDrone.active) return isAtCave(activeDrone.pos, 70) ? 'cave' : 'wide';
    if (isWalking && isUnderground(astronaut.pos)) return 'caveWalk';
    if (isWalking) return astronaut.ridingWalker ? 'walker' : 'walking';
    if (isAtCave(ship.pos, 70)) return 'cave';
    return landedFor > SETTLE ? 'landed' : 'wide';
  }

  const shots = {
    wide: () => WIDE,
    landed: () => ({
      zoom: wary > 0 ? 1.45 : 1.9, yaw: side * (0.42 + 0.06 * Math.sin(since * 0.007)), pitch: 0.11, roll: 0, hold: 0.85, frame: 590, pace: 0.032
    }),
    // Looks past the astronaut in the direction they face
    walking: () => ({ zoom: wary > 0 ? 1.35 : 1.6, yaw: astronaut.facing * -0.2, pitch: 0.07, roll: 0, hold: 0.7, frame: 610, pace: 0.03 }),
    // Closer in, and level with the player, so that there is room to see above and below. Hardly turned, as walls would hide things
    cave: () => ({ zoom: landedFor > SETTLE ? 1.75 : 1.42, yaw: 0, pitch: 0, roll: 0, hold: 0.75, frame: 500, lowest: 620, pace: 0.045 }),
    caveWalk: () => ({ zoom: 1.75, yaw: astronaut.facing * -0.08, pitch: 0, roll: 0, hold: 0.8, frame: 530, lowest: 620, pace: 0.04 }),
    walker: () => ({ zoom: 1.2, yaw: astronaut.facing * -0.16, pitch: 0.05, roll: 0, hold: 0.5, frame: 610, pace: 0.03 }),
    // From behind, so you see what you are heading for
    missile: () => {
      const { x, y } = activeMissile.vel, along = x / (Math.hypot(x, y) || 1);
      return { zoom: 1.2, yaw: along * -0.34, pitch: 0.05, roll: along * -0.05, hold: 0.25, frame: 520, lowest: 700, pace: 0.05 };
    },
    // Rushes in, then circles slowly. Later the wreck moves down, clear of the words
    death: () => {
      const late = smooth(GAME_OVER_DELAY - 30, GAME_OVER_DELAY + 60, since);
      return {
        zoom: mix(2.1, 1.7, late), yaw: side * (0.3 + 0.3 * smooth(0, 700, since)), pitch: 0.1, roll: side * 0.05,
        hold: 1, frame: mix(520, 800, late), pace: since < 60 ? 0.1 : 0.05
      };
    }
  };

  // The height of whatever is being shown, as in the game
  function subjectY() {
    if (kind === 'missile') return activeMissile.pos.y;
    if (cameraFollowsDrone && activeDrone && activeDrone.active) return activeDrone.pos.y;
    const wreck = RuinedShip.ruinedShips[RuinedShip.ruinedShips.length - 1];
    // Watches the explosion first, and then the wreck, which has dropped to the ground
    if (kind === 'death' && !isWalking && since > 65 && wreck) return wreck.pos.y;
    return thePlayer().pos.y;
  }

  // Which side to look from: the one with the lower ground, so that no hill is in the way
  function clearSide() {
    const { x } = thePlayer().pos;
    const highest = way => Math.min(...[150, 250, 350, 450, 550, 650].map(far => getCachedSurfaceYAtX(x + way * far)));
    return highest(1) >= highest(-1) ? 1 : -1;
  }

  function inDanger() {
    const near = thing => isWithin(thing.pos, thePlayer().pos, DANGER);
    return flyingAliens().some(near) || Bullet.activeObjects.some(bullet => !bullet.isPlayerBullet && near(bullet));
  }

  function change(next) {
    if (next === kind) return;
    kind = next;
    since = 0;
    if (kind === 'landed' || kind === 'death') side = Math.abs(now.yaw) > 0.1 ? Math.sign(now.yaw) : clearSide(); // Never swings across
  }

  function cutTo(shot) {
    for (const part of PARTS) {
      now[part] = shot[part] ?? WIDE[part];
      speed[part] = 0;
    }
    focus = subjectY();
  }

  // Each part moves like a weight on a spring that never overshoots
  function step() {
    since++;
    wary = Math.max(0, wary - 1);
    landedFor = ship.isLanded && !isWalking ? landedFor + 1 : 0;
    change(kindOfShot());
    const shot = shots[kind](), { pace } = shot;
    for (const part of PARTS) {
      speed[part] += ((shot[part] ?? WIDE[part]) - now[part]) * pace * pace - speed[part] * 2 * pace;
      now[part] += speed[part];
    }
    focus += (subjectY() - focus) * (kind === 'death' ? 0.05 : 0.25);
  }

  const atRest = () => kind === 'wide' && focus <= WIDE.lowest && Math.abs(now.zoom - 1) < 0.001 && PARTS.slice(1, 5).every(part => Math.abs(now[part]) < 0.0005);

  // Brings the shot up to date. Drawing the same step twice changes nothing
  function update() {
    const middle = cameraOffset + width / 2, steps = gameFrame - last.frame, moved = Math.abs(middle - last.x);
    if (steps === 0 && last.run === gameRun && kindOfShot() === kind) return;
    const fresh = last.run !== gameRun || steps < 0;
    const elsewhere = moved > JUMP + 30 * Math.max(0, steps);
    last = { frame: gameFrame, run: gameRun, x: middle };

    if (fresh) {
      speed = {};
      now = { ...WIDE };
      wary = 0;
      landedFor = ship.isLanded ? SETTLE + 1 : 0; // A new game starts on the ground
    } else if (elsewhere) {
      landedFor = ship.isLanded ? SETTLE + 1 : 0;
    }
    if (gameState === 'playing' && inDanger()) wary = WARY;
    change(kindOfShot());
    if (fresh || elsewhere) {
      const opening = fresh && kind === 'landed';
      cutTo(opening ? { ...OPENING, yaw: side * OPENING.yaw } : shots[kind]());
    }
    for (let i = 0; i < clamp(steps, 0, 300); i++) step();

    active = !atRest();
    if (!active) cutTo(WIDE);
  }

  // The jolt of the explosion, in screen units
  function jolt() {
    if (kind !== 'death' || since > 60) return { x: 0, y: 0 };
    const power = 26 * (1 - since / 60) ** 2;
    return { x: power * (hash(gameFrame) * 2 - 1), y: power * (hash(gameFrame + 500) * 2 - 1) };
  }

  return {
    update,
    get active() { return active; },
    get kind() { return kind; },
    // Where the camera is now. focus is the height to turn around, and panX and panY slide the finished picture
    get shot() {
      const { x, y } = jolt();
      const down = focus + (now.frame - focus) * now.hold; // On the screen
      return { ...now, focus, panX: x, panY: Math.min(down, now.lowest, mix(WIDE.lowest, 640, smooth(900, 1400, focus))) - focus + y };
    }
  };
})();
