// Every mission can be won, and lost, and leaves nothing behind
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');
const { missions, scenarios } = require('./support/scenarios');

// How to win those whose scenario (see support/scenarios.js) ends in defeat
const wins = {
  attack: () => { if (GameTimer.getTimeRemaining('attackMission') > 1000) GameTimer.get('attackMission').timeRemaining = 1000; },
  Defend_all_bases: i => { if (i === 100) GameTimer.get('moonBaseDefenseMission').timeRemaining = 10; },
  drill_for_Hydrogen: i => {
    if (i > 0) { for (const rig of DrillRig.rigs) rig.health = 100; return; }
    DrillRig.ENERGY_GENERATION_RATE = 1;
    const center = AlienPlant.clusterCenters[0];
    for (const dx of [-60, -20, 20, 60]) DrillRig.placeRig(createVector(center.x + dx, getSurfaceYAtX(center.x + dx) - 15));
  }
};
const winning = name => (wins[name] ? `i => { energy = baseEnergy; ship.isLanded = false; ship.pos.y = 150; ship.vel.set(0, 0); (${wins[name]})(i); }` : scenarios[`mission ${name}, finished`].each.toString());

// Plays a mission until it is over, and returns what happened
const playMission = ([name, each, limit]) => {
  money = 5001;
  MissionControl.startMission(name);
  const started = MissionControl.currentMission;
  each = eval(`(${each})`);
  let steps = 0;
  for (; steps < limit && MissionControl.currentMission === name; steps++) {
    const earned = money;
    each(steps);
    Lab.step(1);
    if (level > 1) money = earned; // Leave out the bonus for a new level
    level = 1;
  }
  const mission = MissionControl.missions[name];
  return { started, steps, over: !MissionControl.currentMission, isActive: mission.isActive, timer: GameTimer.exists(mission.missionTimerKey), money, gameState };
};

describe('missions', { concurrency: 4 }, () => {
  const timeless = ['rescue', 'drill_for_Hydrogen', 'artifact_Recovery'];
  for (const name of missions) {
    test(`${name} can be won`, play(async ({ run }) => {
      const r = await run(playMission, [name, winning(name), 3000]);
      assert.equal(r.started, name);
      assert.ok(r.over, `still going after ${r.steps} steps`);
      assert.ok(r.money > 5001, `money is ${r.money}`);
      assert.deepEqual([r.isActive, r.timer, r.gameState], [false, false, 'playing']);
    }));

    if (!timeless.includes(name)) test(`${name} ends when its time is up`, play(async ({ run }) => {
      const each = i => {
        energy = baseEnergy;
        ship.isLanded = false;
        ship.pos.y = 150;
        ship.vel.set(0, 0);
        const key = MissionControl.getMissionTimerKey();
        if (i === 400 && GameTimer.exists(key)) GameTimer.get(key).timeRemaining = 10;
      };
      const r = await run(playMission, [name, each.toString(), 1000]);
      assert.ok(r.over, `still going after ${r.steps} steps`);
      assert.deepEqual([r.isActive, r.timer, r.gameState], [false, false, 'playing']);
    }));
  }

  test('another can start as soon as one is over', play(async ({ run }) => {
    const r = await run(names => {
      const left = [];
      for (const name of names) {
        MissionControl.startMission(name);
        Lab.step(5);
        MissionControl.endCurrentMission();
        if (MissionControl.missions[name].isActive) left.push(name);
        Lab.step(5);
        energy = baseEnergy;
      }
      return { left, current: MissionControl.currentMission };
    }, missions);
    assert.deepEqual(r, { left: [], current: null });
  }));

  const lost = {
    Defend_all_bases: () => { MoonBase.moonBases[0].health = 0; },
    drill_for_Hydrogen: () => DrillRig.rigs[0].takeDamage(1000),
    rescue: () => { RescueMission.strandedAstronaut.health = 0; },
    attack: () => { for (const wingman of [...Wingman.wingmen]) wingman.takeDamage(1000); }
  };
  for (const [name, lose] of Object.entries(lost)) {
    test(`${name} is lost when what it protects is`, play(async ({ run }) => {
      const r = await run(([name, lose]) => {
        money = 5000;
        DrillRig.placeRig(createVector(ship.pos.x + 200, getSurfaceYAtX(ship.pos.x + 200) - 15));
        MissionControl.startMission(name);
        Lab.step(5);
        eval(`(${lose})`)();
        Lab.step(2);
        return { current: MissionControl.currentMission, money };
      }, [name, lose.toString()]);
      assert.equal(r.current, null);
      assert.ok(r.money <= 5000);
    }));
  }
});
