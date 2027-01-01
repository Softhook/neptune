// Plays every scenario, and draws it in both looks
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { play } = require('./support/play');
const { scenarios } = require('./support/scenarios');

describe('drawing', { concurrency: 4 }, () => {
  for (const [name, scene] of Object.entries(scenarios)) {
    if (scene.draw3D) continue; // The same scenario, for comparing pictures
    test(`changes nothing in the game: ${name}`, play({ players: scene.players }, async ({ run }) => {
      const changed = await run(([setup, each, steps]) => {
        eval(`(${setup})`)();
        each = eval(`(${each})`);
        const wrong = [];
        for (let done = 0; done < steps; done += 50) {
          Lab.step(50, i => each(done + i));
          for (const style of ['2D', '3D']) {
            if (Scene3D.active !== (style === '3D')) Scene3D.toggle();
            // Three.js uses Math.random for the ids of what it makes, so only the game's own random numbers count
            const look = () => ({ ...Lab.snapshot(), random: p5.instance._lcg_random_state }), before = look();
            Lab.frame();
            const after = look();
            for (const part of Object.keys(before)) if (after[part] !== before[part]) wrong.push(`${part} in ${style} at step ${done + 50}`);
          }
        }
        return wrong;
      }, [scene.setup.toString(), scene.each.toString(), Math.min(scene.steps, 1500)]);
      assert.deepEqual(changed, []);
    }));
  }

  for (const draw3D of [false, true]) {
    test(`shows something on every screen in ${draw3D ? '3D' : '2D'}`, play({ players: 0, draw3D }, async ({ run }) => {
      const shades = await run(() => {
        const seen = {}, look = name => {
          Lab.frame();
          const { data } = drawingContext.getImageData(0, 0, drawingContext.canvas.width, drawingContext.canvas.height), colors = new Set();
          for (let i = 0; i < data.length; i += 4004) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
          seen[name] = colors.size;
        };
        look('title');
        Lab.press('ENTER');
        look('start');
        Lab.press('1');
        Lab.step(60);
        look('playing');
        Lab.press('u');
        look('upgrades');
        Lab.press('u');
        energy = 0;
        Lab.step(5);
        look('gameOver');
        gameState = 'victory';
        look('victory');
        return seen;
      });
      for (const [screen, count] of Object.entries(shades)) assert.ok(count > 5, `${screen} has ${count} colours`);
    }));
  }

  for (const size of [9000, 7010]) { // Older saves have a smaller world
    test(`no part of the ground hides the line you can hit, in a world ${size} wide`, play({ seed: 2, draw3D: true }, async ({ run }) => {
      const hidden = await run(size => {
        worldWidth = size;
        generateMoonSurface();
        resetGame();
        for (let x = 300; x < size; x += 450) digCrater(x, 70, 40);
        let scene;
        const { updateMatrixWorld } = THREE.Object3D.prototype;
        THREE.Object3D.prototype.updateMatrixWorld = function (force) {
          if (this.isScene) scene = this;
          return updateMatrixWorld.call(this, force);
        };
        Lab.frame();
        THREE.Object3D.prototype.updateMatrixWorld = updateMatrixWorld;
        const ground = scene.children.filter(mesh => mesh.isMesh && mesh.castShadow && mesh.receiveShadow && !mesh.position.x && mesh.geometry.attributes.position.count > 3000);
        if (ground.length !== 3) return `found ${ground.length} strips of ground`;
      const back = ground.filter(({ geometry }) => geometry.attributes.position.array.every((v, k) => k % 3 !== 2 || v < 0));
      if (back.length !== 1) return `found ${back.length} backs of hills`;
        // Look from the camera, straight ahead, at a place just above each point of the line
        const places = [];
        for (let i = 20; i < moonSurface.length - 20; i += 5) {
          const { x, y } = moonSurface[i], eye = new THREE.Vector3(x, 650, 1570);
          const toLine = new THREE.Vector3(x, VIEW_HEIGHT - y + 1, 0).sub(eye), distance = toLine.length();
          const [hit] = new THREE.Raycaster(eye, toLine.normalize(), 0, distance - 2).intersectObjects(ground);
          if (hit && distance - hit.distance > 12) places.push(Math.round(x));
        for (const side of [-700, 700]) { // From one side, the back of a hill must not show past its edge
          const from = new THREE.Vector3(x + side, 650, 1570), past = new THREE.Vector3(x, VIEW_HEIGHT - y + 3, 0).sub(from).normalize();
          const caster = new THREE.Raycaster(from, past), [first] = caster.intersectObjects(ground);
          if (first && first.object === back[0]) places.push(`${Math.round(x)} from ${side}`);
        }
        }
        return places;
      }, size);
      assert.deepEqual(hidden, []);
    }));
  }

  test('the parachute closes the way it opens', play({ draw3D: true }, async ({ run }) => {
    const [opening, closing] = await run(() => {
      const watch = () => Array.from({ length: 21 }, () => {
        ship.pos.set(ship.pos.x, 300);
        ship.vel.set(0, 0);
        Lab.step(1);
        Lab.frame();
        return Effects3D.parachute().full.toFixed(4);
      });
      ship.isLanded = false;
      watch();
      ship.toggleParachute();
      const opening = watch();
      ship.toggleParachute();
      return [opening, watch()];
    });
    assert.ok(new Set(opening).size > 10);
    assert.deepEqual(closing.slice(0, 19), opening.slice(0, 19).reverse());
  }));
});
