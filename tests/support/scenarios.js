// Stretches of play that between them reach nearly every part of the game. They are used to check
// that nothing breaks, and to compare two versions of the game step by step.
//
// Each has setup, run once, and each, run before every step. Both run inside the page, and must be
// self-contained: they can use the game's globals, but nothing from this file.

// Keeps the ship flying round the world, shooting and bombing, and never running out of energy
const patrol = i => {
  energy = baseEnergy;
  if (isWalking) return;
  ship.isLanded = false;
  ship.pos.y = 260 + 150 * Math.sin(i / 90);
  ship.vel.set(8, 0);
  if (i % 9 === 0) Lab.press(' ');
  if (i % 40 === 0) Lab.press('DOWN');
};

// Sits still, so that everything else has to come to the ship
const wait = () => { energy = baseEnergy; };

const scenarios = {
  'left alone': { steps: 1500, setup: () => {}, each: () => {} },

  'flying by hand': {
    steps: 1500, setup: () => {},
    each: i => {
      const t = i % 300;
      if (t === 10) Lab.down('UP');
      if (t === 90) Lab.up('UP');
      if (t === 60) Lab.down('RIGHT');
      if (t === 72) Lab.up('RIGHT');
      if (t === 120) Lab.down('LEFT');
      if (t === 136) Lab.up('LEFT');
      if (t % 25 === 0) Lab.press(' ');
      if (t === 200) Lab.press('DOWN');
    }
  },

  patrol: { steps: 3000, setup: () => {}, each: patrol },

  'on foot': {
    steps: 1800,
    setup: () => { money = 1e6; Lab.press('x'); },
    each: i => {
      energy = baseEnergy;
      if (i === 30) Lab.press('t');
      if (i === 60) Lab.press('s');
      if (i === 90) Lab.press('d');
      if (i === 100) Lab.down('RIGHT');
      if (i === 500) { Lab.up('RIGHT'); Lab.press('d'); }
      if (i === 520) Lab.press('r');
      if (i === 540) Lab.press('t');
      if (i > 560 && i < 900 && i % 50 === 0) Lab.press('z');
      if (i % 60 === 20) Lab.down(' ');
      if (i % 60 === 45) Lab.up(' ');
      if (i === 900) Lab.press('e');
      if (i === 960) Lab.press('x');
      if (i === 1000) Lab.down('LEFT');
      if (i === 1300) Lab.up('LEFT');
      if (i === 1320) Lab.press('x');
      if (i === 1340) Lab.down('LEFT');
      if (i === 1700) { Lab.up('LEFT'); Lab.press('x'); }
    }
  },

  defences: {
    steps: 2500,
    setup: () => {
      money = 1e6;
      MoonBase.maxBalloons = 3;
      WalkerRobot.MAX_WALKERS = 3;
      const x = ship.pos.x;
      for (let i = 0; i < 4; i++) {
        turrets.push(new Turret(createVector(x + 150 * i - 300, getSurfaceYAtX(x + 150 * i - 300) - 10)));
        DrillRig.rigs.push(new DrillRig(createVector(x + 90 * i - 200, getSurfaceYAtX(x + 90 * i - 200) - 15)));
      }
      Shield.shields.push(new Shield(createVector(x + 200, 600)));
      WalkerRobot.walkers.push(new WalkerRobot(createVector(x + 100, 500)));
      Hunter.spawnHunter(); Zapper.spawnZapper(); Destroyer.spawnDestroyer();
      for (const enemy of [...Alien.aliens, ...Hunter.hunters, ...Zapper.zappers, ...Destroyer.destroyers]) {
        enemy.pos.set(x + random(-400, 400), random(200, 500));
      }
    },
    each: wait
  },

  'missile and drone': {
    steps: 1400,
    setup: () => { money = 1e6; Wingman.MAX_WINGMEN = 3; },
    each: i => {
      energy = baseEnergy;
      if (i === 5 || i === 600) Lab.press('w');
      if (i === 20) Lab.down('UP');
      if (i === 60) { Lab.up('UP'); Lab.down('RIGHT'); }
      if (i === 90) Lab.up('RIGHT');
      if (i === 300 || i === 1000) Lab.press('l');
      if (i === 320) Lab.down('RIGHT');
      if (i === 420) Lab.up('RIGHT');
      if (i > 300 && i % 30 === 0) Lab.press(' ');
      if (i % 200 === 150) Lab.press('q');
    }
  },

  'buying everything': {
    steps: 1200,
    setup: () => { money = 1e7; },
    each: i => {
      energy = baseEnergy;
      if (i === 1) Lab.press('u');
      if (i > 1 && i < 300) Lab.press(i % 6 === 5 ? 'DOWN' : 'ENTER');
      if (i === 300) Lab.press('u');
      if (i > 300) { if (i % 8 === 0) Lab.press(' '); if (i % 50 === 0) Lab.press('DOWN'); if (i === 400) Lab.press('e'); if (i === 500) Lab.press('w'); }
    }
  },

  'level ups': {
    steps: 3000, setup: () => {},
    each: i => {
      energy = baseEnergy;
      if (i % 250 === 200) { Alien.aliens.length = 0; }
      if (i % 9 === 0) Lab.press(' ');
    }
  },

  'infested with plants': {
    steps: 2000,
    setup: () => {
      for (let i = 0; i < 4; i++) AlienPlant.createNewCluster();
      for (let i = 0; i < 40; i++) AlienPlant.spawnNewPlant();
      Nest.createNests(5);
      AlienFortress.fortresses.push(new AlienFortress(createVector(ship.pos.x + 300, 600), 20, color(200, 50, 50)));
      AlienWorm.spawnWorm(Nest.nests[0]);
    },
    each: patrol
  },

  caves: {
    steps: 1500,
    setup: () => {
      for (let k = 0; k < 6; k++) {
        const middle = (k + 0.5) * worldWidth / 6, along = [-150, -75, 0, 75, 150].map(d => getSurfaceYAtX(middle + d));
        for (let d = -150; d <= 150; d += 20) digRock({ x: middle + d, y: Math.min(820, Math.max(...along) + 60) }, 26);
      }
    },
    each: i => {
      energy = baseEnergy;
      ship.isLanded = false;
      ship.pos.y = 200 + 60 * Math.sin(i / 90);
      ship.vel.set(8, 0);
      if (i % 200 === 0) { const x = ship.pos.x + 150; digRock({ x, y: getSurfaceYAtX(x) + 50 }, 30); }
      if (i === 700) earthquakeManager.start();
    }
  },

  queen: {
    steps: 4000,
    setup: () => {
      alienQueen.appearDelay = 200;
      alienQueen.leaveDelay = 50000;
      alienQueen.pos.x = ship.pos.x + 300;
      alienQueen.initializeShape();
      alienQueen.appearOnPlanet();
    },
    each: i => {
      energy = baseEnergy;
      if (i > 20) { ship.isLanded = false; ship.pos.y = 300; ship.vel.set(alienQueen.pos.x > ship.pos.x + 120 ? 3 : 0, 0); }
      if (i === 2000) ship.pos.x = alienQueen.pos.x - 150;
      if (i === 2800) alienQueen.takeDamage(1e6);
      if (i % 9 === 0) Lab.press(' ');
    }
  },

  'queen leaves': {
    steps: 2500,
    setup: () => { alienQueen.appearDelay = 200; alienQueen.leaveDelay = 15000; alienQueen.appearOnPlanet(); },
    each: () => { energy = baseEnergy; }
  },

  king: {
    steps: 4500,
    setup: () => {
      alienQueen.hasDied = true;
      alienKing.appearDelay = 200;
      alienKing.leaveDelay = 200000;
      alienKing.pos.set(ship.pos.x + 400, 300);
      alienKing.initializeShape();
      alienKing.appearOnPlanet();
    },
    each: i => {
      energy = baseEnergy;
      if (i > 20) { ship.isLanded = false; ship.pos.y = 300; ship.vel.set(alienKing.pos.x > ship.pos.x + 250 ? 3 : 0, 0); }
      if (i % 500 === 499 && i < 2200) alienKing.takeDamage(alienKing.maxHealth * 0.2);
      if (i === 2500) alienKing.leavePlanet();
      if (i === 3000) alienKing.takeDamage(1e6);
      if (i % 9 === 0 && gameState === 'playing') Lab.press(' ');
    }
  },

  'king leaves': {
    steps: 2500,
    setup: () => { alienKing.appearDelay = 200; alienKing.leaveDelay = 15000; alienKing.pos.y = 200; alienKing.initializeShape(); alienKing.appearOnPlanet(); },
    each: () => { energy = baseEnergy; }
  },

  'two players': {
    steps: 1500, players: 2, setup: () => {},
    each: i => {
      energy = baseEnergy;
      if (i % 150 === 100) alienEnergy = 20000;
      if (i % 50 === 0) Lab.press(String(1 + (i / 50) % 5));
      if (i % 11 === 0) Lab.press(' ');
    }
  },

  'riding a walker': {
    steps: 1600,
    setup: () => { money = 1e6; WalkerRobot.MAX_WALKERS = 2; WalkerRobot.spawnCooldown = 0; Lab.press('x'); },
    each: i => {
      energy = baseEnergy;
      if (i === 5) Lab.press('e');
      if (i === 200) {
        const walker = WalkerRobot.walkers[0];
        if (walker) { astronaut.pos.set(walker.pos.x, walker.pos.y); Lab.press('x'); }
      }
      if (i === 220) Lab.down('RIGHT');
      if (i === 800) Lab.up('RIGHT');
      if (i > 220 && i % 30 === 0) Lab.press(' ');
      if (i === 900) Lab.press('x');
      if (i === 950) Lab.down('z');
      if (i === 1000) Lab.up('z');
      if (i >= 1100 && i < 1110) pod.pos.set(astronaut.pos.x, astronaut.pos.y);
      if (i === 1200 && MoonBase.moonBases[0]) astronaut.pos.x = MoonBase.moonBases[0].pos.x;
      if (i === 1300) { ship.pos.x = astronaut.pos.x; Lab.press('x'); }
      if (i === 1350) Lab.press('a');
    }
  },

  'guided weapons': {
    steps: 1500,
    setup: () => { money = 1e6; },
    each: i => {
      energy = baseEnergy;
      if (i === 700) Lab.press('w');
      if (i === 720) Lab.down('UP');
      if (i === 760) { Lab.up('UP'); Lab.down('RIGHT'); }
      if (i === 850) { Lab.up('RIGHT'); if (activeMissile && Nest.nests[0]) activeMissile.pos.set(Nest.nests[0].pos.x, Nest.nests[0].pos.y - 120); }
      if (i === 1100) Lab.press('l');
      if (i === 1120) Lab.down('LEFT');
      if (i === 1200) { Lab.up('LEFT'); Lab.press('l'); }
    }
  },

  'saving a busy world': {
    steps: 900,
    setup: () => {
      money = 1e6;
      MoonBase.maxBalloons = 3;
      WalkerRobot.MAX_WALKERS = 2;
      const x = ship.pos.x, on = dx => createVector(x + dx, getSurfaceYAtX(x + dx) - 10);
      for (let i = 0; i < 2; i++) {
        turrets.push(new Turret(on(100 + i * 90)));
        DrillRig.rigs.push(new DrillRig(on(-100 - i * 70)));
      }
      Shield.shields.push(new Shield(on(300)));
      WalkerRobot.walkers.push(new WalkerRobot(on(50)));
      AlienFortress.fortresses.push(new AlienFortress(on(900), 20, color(200, 50, 50)));
      AlienWorm.spawnWorm(Nest.nests[0]);
      Hunter.spawnHunter(); Zapper.spawnZapper(); Destroyer.spawnDestroyer();
      const wingman = new Wingman(createVector(x, 200), createVector(0, 0), 14);
      wingman.isActive = true;
      Wingman.wingmen.push(wingman);
      RuinedShip.ruinedShips.push(new RuinedShip(on(-500), 20));
      Meteor.startMeteorShower();
      DiamondRain.startDiamondRain();
      for (const [key, count] of [['turret', 2], ['bulletDamage', 1], ['walkerRobot', 2], ['shipSpeed', 2]]) {
        for (let i = 0; i < count; i++) upgrades.purchase(key);
      }
    },
    each: i => {
      energy = 9000;
      if (i % 20 === 0) Lab.press(' ');
      if (i === 245) Lab.press('DOWN');
      if (i === 200) activeMissile = new Missile(createVector(ship.pos.x, 100), 10);
      if (i === 250) Lab.press('F5');
      if (i === 400) Lab.press('F6');
    }
  },

  'carrying the pod': {
    steps: 1500, setup: () => {},
    each: i => {
      energy = baseEnergy;
      if (i === 20) { ship.isLanded = false; ship.pos.set(pod.pos.x, pod.pos.y); ship.vel.set(0, -2); }
      if (i > 20 && i < 200) { ship.pos.y = Math.min(ship.pos.y, 300); ship.vel.set(3, 0); }
      if (i === 400) { const base = MoonBase.moonBases[0]; if (base) ship.pos.set(base.pos.x, base.pos.y - 15); ship.vel.set(0, 0.1); }
      if (i === 700) { const alien = Alien.aliens[0]; if (alien) pod.pos.set(alien.pos.x, alien.pos.y); }
    }
  },

  'save and load': {
    steps: 1400,
    setup: () => { AlienWorm.spawnWorm(Nest.nests[0]); Hunter.spawnHunter(); Zapper.spawnZapper(); Destroyer.spawnDestroyer(); money = 5000; },
    each: i => {
      energy = baseEnergy;
      if (i === 400) Lab.press('F5');
      if (i === 700) Lab.press('F6');
      if (i % 20 === 0) Lab.press(' ');
    }
  },

  'dying and starting again': {
    steps: 1500, setup: () => {},
    each: i => {
      if (i === 200 || i === 800) energy = 0;
      if (i === 260 || i === 860) { Lab.frame(); Lab.press('ENTER'); }
      if (i === 300 || i === 900) Lab.press('1');
      if (i % 20 === 0 && gameState === 'playing') Lab.press(' ');
    }
  }
};

// Every kind of weather and disaster
const weathers = {
  'methane blizzard': () => methaneBlizzard.activate(),
  'helium blizzard': () => heliumBlizzard.activate(),
  'rainbow rain': () => rainbowrain.activate(),
  'quantum storm': () => quantumStorm.activate(),
  'magnetic storm': () => magneticStorm.activate(),
  eclipse: () => eclipse.activate(),
  'wind storm': () => storm.activate(),
  'lightning storm': () => { lightningStorm.activate(); lightningStorm.warningTimer = 5; },
  'meteor shower': () => Meteor.startMeteorShower(),
  'diamond rain': () => DiamondRain.startDiamondRain(),
  earthquake: () => (earthquakeManager.start || earthquakeManager.startEarthquake).call(earthquakeManager),
  'tectonic shift': () => (tectonicShiftManager.start || tectonicShiftManager.startTectonicShift).call(tectonicShiftManager)
};
for (const [name, setup] of Object.entries(weathers)) scenarios[name] = { steps: 1500, setup, each: patrol };
scenarios['weather clearing up'] = {
  steps: 1600,
  setup: () => {
    for (const weather of [methaneBlizzard, heliumBlizzard, rainbowrain, quantumStorm, magneticStorm, eclipse]) { weather.activate(); weather.duration = 300; }
    lightningStorm.startStorm();
    lightningStorm.stormTimer = 200;
    storm.startStorm();
    storm.stormTimer = 260;
  },
  each: patrol
};

const missions = ['rescue', 'noFlyZone', 'attack', 'artifact_Recovery', 'build_Bases', 'wormHunt', 'alienPlant_Infestation',
  'Defend_all_bases', 'drill_for_Hydrogen', 'earthDefense', 'supply_Pickup', 'Shoot_alien_Artifact'];
for (const name of missions) {
  scenarios[`mission ${name}`] = { steps: 1500, setup: new Function(`MissionControl.startMission('${name}')`), each: patrol };
}

// Runs out the clock on each mission, and saves and loads part of the way through
const timeUp = i => {
  energy = baseEnergy;
  if (i === 0) ship.isLanded = false;
  if (i < 200) { ship.pos.y = 200; ship.vel.set(0, 0); }
  if (i === 400) Lab.press('F5');
  if (i === 420) Lab.press('F6');
  if (i === 800) {
    const timer = GameTimer.get(MissionControl.getMissionTimerKey());
    if (timer) timer.timeRemaining = 10;
  }
};
for (const name of missions) {
  scenarios[`mission ${name}, out of time`] = {
    steps: 1300, setup: new Function(`money = 5001; MissionControl.startMission('${name}')`), each: timeUp
  };
}

// Does what each mission asks for
const wins = {
  rescue: i => { if (i === 300) { ship.pos.x = RescueMission.strandedAstronaut.pos.x; ship.pos.y = RescueMission.strandedAstronaut.pos.y; ship.isLanded = true; } },
  noFlyZone: i => {
    if (i === 290) GameTimer.get('noFlyZoneGracePeriod').timeRemaining = 10;
    if (i === 300) GameTimer.get('noFlyZoneMission').timeRemaining = 10;
  },
  attack: i => { if (i === 300) for (const wingman of Wingman.wingmen) wingman.health = 0; },
  artifact_Recovery: i => {
    const artifact = ArtifactRecoveryMission.artifacts[0];
    if (i % 100 === 99 && artifact) artifact.pos.set(ship.pos.x, ship.pos.y);
  },
  build_Bases: i => {
    if (i !== 300) return;
    const gap = worldWidth / (BuildBaseMission.requiredBases + 1);
    for (let n = 1; n <= BuildBaseMission.requiredBases; n++) {
      new MoonBase(100, 20, createVector(gap * n, getSurfaceYAtX(gap * n) - 20));
    }
  },
  wormHunt: i => {
    if (i === 100) { AlienWorm.spawnWorm(Nest.nests[0]); AlienWorm.worms.push(new AlienWorm(createVector(ship.pos.x + 900, 700), color(0, 200, 0), 1)); }
    if (i === 300) for (const worm of [...AlienWorm.worms]) worm.takeDamage(1e6);
  },
  alienPlant_Infestation: i => {
    if (i === 0) for (let n = 0; n < 30; n++) AlienPlant.spawnNewPlant();
    if (i > 100 && i % 10 === 0 && AlienPlant.plants.length) AlienPlant.destroyPlant(0);
  },
  Defend_all_bases: i => { if (i === 300) MoonBase.moonBases[0].health = 0; },
  drill_for_Hydrogen: i => {
    if (i === 10) DrillRig.rigs.push(new DrillRig(createVector(ship.pos.x + 200, getSurfaceYAtX(ship.pos.x + 200) - 15)));
    if (i === 300) DrillRig.rigs[0].health = 0;
  },
  earthDefense: i => { if (i === 500) for (const nest of Nest.nests) nest.health = 0; },
  supply_Pickup: i => {
    const supply = SupplyRunMission.supplies.find(item => !item.isCollected);
    if (i % 60 === 59 && supply) supply.pos.set(ship.pos.x, ship.pos.y);
  },
  Shoot_alien_Artifact: i => {
    const { artifact } = AlienArtifactMission;
    if (!artifact) return;
    artifact.pos.y = 300;
    ship.isLanded = false;
    ship.pos.set(artifact.pos.x - 200, artifact.pos.y);
    ship.vel.set(0, 0);
    ship.angle = 0;
    Bullet.damageMultiplier = 5;
    if (i % 6 === 0) Lab.press(' ');
  }
};
for (const [name, win] of Object.entries(wins)) {
  scenarios[`mission ${name}, finished`] = {
    steps: 900, setup: new Function(`money = 5001; MissionControl.startMission('${name}')`), each: new Function('i', `energy = baseEnergy; (${win})(i);`)
  };
}

// Plays one scenario in an open game. Returns what happened, sampled every so many steps,
// with the finished picture now and then
const PICTURE_EVERY = 250;
async function playThrough(game, name, { seed = 1, steps, every, draw = false, detailAt = -1 } = {}) {
  const scene = scenarios[name];
  every = every || scene.every || 25;
  await game.begin(seed, { players: scene.players });
  return game.run(([setup, each, steps, every, draw, pictureEvery, detailAt]) => {
    setup = eval(`(${setup})`);
    each = eval(`(${each})`);
    const samples = [];
    setup();
    for (let done = 0; done < steps; done += every) {
      Lab.step(every, i => each(done + i));
      let drawing = null;
      if (draw) Lab.frame();
      if (draw && (done + every) % pictureEvery === 0) drawing = Lab.hash(drawingContext.canvas.toDataURL());
      samples.push({ step: done + every, ...Lab.snapshot(done + every === detailAt), drawing });
    }
    return { samples, events: [...Lab.events], audio: { ...Lab.audio }, state: gameState };
  }, [scene.setup.toString(), scene.each.toString(), steps || scene.steps, every, draw, PICTURE_EVERY, detailAt]);
}

module.exports = { scenarios, weathers: Object.keys(weathers), missions, playThrough };
