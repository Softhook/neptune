# Neptune Game - AI Coding Guidelines

## Project Overview
Neptune is a space-based action game built with p5.js featuring ship and astronaut gameplay, alien ecosystem simulation, procedural missions, and dynamic weather systems. The game combines real-time physics, state management, and AI-driven narrative elements.

## Core Architecture

### File Structure & Responsibilities
The game is plain scripts that share one global scope, listed in `index.htm` in the order they load. There is no build step.

- `src/main.js` - `setup()`, `draw()` and `stepSimulation()`, and loading
- `src/core/` - `state.js` (the shared variables of the game being played), `timer.js` (game time), `entity.js`, `debug.js`
- `src/world/` - the looping world and its distances (`loop.js`), the ground, the sky, reeds and place names
- `src/game/` - one step of play (`update.js`), starting again (`reset.js`), keys (`input.js`), saving (`saveGame.js`, `savedThings.js`)
- `src/player/`, `src/bases/`, `src/aliens/`, `src/weather/`, `src/missions/` - a file for each kind of thing
- `src/effects/` - explosions, particles and freezing bursts
- `src/audio/` - sound effects, music, wind, spoken announcements and the story they tell
- `src/ui/` - `view.js` (camera and draw order), `hud.js`, `menus.js` (every screen outside play, drawing only)
- `src/render3d/` - everything you see of the world: `scene3d.js` (renderer, terrain, lights), `maths3d.js` (small sums they share), `models3d.js` (models built in code), `objects3d.js` (which thing uses which model), `weather3d.js`, `effects3d.js`, `blasts3d.js` (see-through fire, smoke and exhaust), `ships3d.js` (the designs of the player's ship, and what is bolted on to them), `bosses3d.js`, `stage3d.js` (title and victory screens)
- `lib/` - p5.js and Three.js
- `tests/` - see Testing below
- `freeflight/` - Separate prototype of flying freely in full 3D. Shares only `lib/three.min.js`, `maths3d.js` and `models3d.js` from `src/render3d/`, and `assets/` with the game

A variable used by several files belongs in `core/state.js`. Put a new file in `index.htm` as well: `npm test` checks that nothing is missing.

### Simulation and Rendering
- `stepSimulation()` runs exactly 60 times per second of play, whatever the frame rate. Count time in steps (`gameFrame`) or with `GameTimer` (`GameTimer.now` is the game time in ms), never with `frameCount` or `millis()`.
- **Draw code never changes game state**, and 3D code never calls p5's `random()` or `noise()`, which would alter the simulation.
- The view is always 960 units tall (`VIEW_HEIGHT`) and scaled to the window. Don't use `windowWidth` or `windowHeight` in game logic.
- Play happens on the plane z = 0, where a 3D position lands on exactly the pixel of its position. In 3D, y is flipped: `VIEW_HEIGHT - pos.y`.
- The world is a loop, `worldWidth` units round. Positions can be any number. Never compare them with 0 or `worldWidth`: use `wrapDx`, `worldDist`, `closestTo` and `vectorTo` from `world/loop.js`, and add new kinds of object to `wrapWorld()`.
- The world is only drawn in 3D. p5 draws the sky behind it, and the health bars, text and menus over it. Without WebGL, `gameState` is `'unsupported'` and only a message shows.

To show a new entity, add a model to `models3d.js` and an entry to the table in `objects3d.js`. Use `drawAt()` for anything p5 draws over it, such as a health bar.

The 3D look is dirty and gloomy: diseased creatures and worn machinery, not bright toys. `partMaterial()` in `scene3d.js` drains and dirties the colour of every lit part, so choose its colour a little brighter than it should end up. Glowing parts (`glow: true`) skip this: keep them few, small and dull. Avoid round white eyes, saucers, domes and pure colours. `Scene3D.drawLens()` adds the dark corners and film grain. Keep it murky rather than black: there should still be colour and light.

Copying the 3D picture on to the p5 canvas, and sums done for every pixel, are the slow parts on a large screen, and `npm run bench` does not show the graphics card's share. Render everything into one picture and copy it once (`drawWorld()`), and take noise from `noiseMap` instead of working it out in a shader.

### Entity System Patterns
All game entities inherit from `Entity` base class with `pos`, `vel`, `size` properties. Key patterns:
- **Static collections**: `Alien.aliens[]`, `MoonBase.moonBases[]`, `Bullet.activeObjects[]`
- **Object pooling**: `Bullet` and `Particle` classes use pools for performance
- **Factory methods**: `Alien.createAliens(count)`, `Zapper.spawnZapper()`

### Game State Architecture
- Global variables for core state: `energy`, `money`, `level`, `gameState`, `ship`, `astronaut`, `pod`
- Dual player modes: `isWalking` toggles between ship and astronaut control
- `GameStateManager` saves and loads. `SAVED_KINDS` in `savedThings.js` lists, for each kind of thing, how to make one and which fields to save
- What happens when the game is won or lost is in `endGame()`

### Control System
**Ship mode**: Left/Right=steer, Up=thrust, Space=shoot, Down=bomb, A=parachute, D=deploy base
**Walking mode**: Arrow keys=movement, Z=jump, Space=hold bomb throw, T=turret, S=shield, R=drill rig
**Universal**: X=toggle ship/walking, Q=wingman, W=missile, L=drone, E=walker robot, U=upgrades, C=change ship design, F5/F6=save/load

## Critical Development Workflows

### Entity Management
When adding entities:
1. Inherit from `Entity` class
2. Add to appropriate static collection (`EntityType.entities = []`)
3. To save it, describe it in `SAVED_KINDS` and add its list to `SAVED_LISTS`
4. Add update calls to `updateGame()`, and a model (see Simulation and Rendering)
5. Empty its collection in `clearWorld()`, and add it to `wrapWorld()`
6. Loop over a copy (`[...list]`) if updating one may remove it from its list

### Game Balance & Upgrades
Upgradeable properties use static defaults:
```javascript
// Pattern: static defaults + instance copying
Bullet.damageMultiplier = 1;  // Modified by upgrades
Bomb.defaultExplosionRadius = 30;  // Applied to new instances
```

Every level of every upgrade must show in the 3D look, and `tests/looks.test.js` checks it. Parts of the ship are added in `bolt()` in `ships3d.js`, at the places each design names in its `fittings`. Other models in `models3d.js` have parts with `when: item => ...`.

### Performance Optimization
- **View culling**: Use `isInView(pos, size)` before expensive draw operations
- **Terrain caching**: Use `getCachedSurfaceYAtX()` instead of `getSurfaceYAtX()` for frequent surface queries
- **Timer management**: `GameTimer` runs in game time and is saved. Use `GameTimer.create(name, ...)`, or `GameTimer.after(ms, ...)` for small things that need not be saved. Never use `setTimeout` for anything in the game

## Mission System Integration

### Mission Lifecycle
1. `MissionControl.startRandomMission()` triggers based on probability
2. Each mission extends `Mission`, and has `startMission()`, `update()`, `completeMission(success)` and `resetMission()`
3. `startTimer()` begins the time limit, and `timeUp()` is called at its end
4. `savedValues` and `savedThings` name what a saved game must hold

### Adding New Missions
```javascript
class MyMission extends Mission {
  static missionTimerKey = 'myMission';
  static missionDuration = 300000;
  static savedValues = ['collected'];

  static startMission() {
    this.isActive = true;
    this.collected = 0;
    announcer.speak('Mission briefing...', 1, 2);
    this.startTimer();
  }
}
// Then add it to MissionControl.missions
```

## Terrain & Physics Integration

### Surface Modification
Many entities modify `moonSurface[]` array (bombs, meteors). Always:
1. Use `digCrater()` or `reshapeSurface()`, or call `surfaceChanged()` after changing it yourself
2. Call `settleOnSurface()` to put everything back on the ground
3. Use smooth crater edges to prevent visual artifacts

### Caves
Nothing places a cave: they come from bombs and missiles (`blastRock()` and `digRock()` in `world/digging.js`), and rock without support falls in (`world/caveIns.js`). `world/caves.js` answers questions about the ground.
- What holds a roof is how low the room is and how thick the rock above it, not how long the tunnel is: what we see is a tunnel cut open, with rock in front and behind. Only a hill without solid rock at either end of its tunnel can be too long (`roomStrain()`)
- Change the height of the ground with `reshapeSurface(pos, ...)`, which finds the floor of a cave if `pos` is in one
- A point of `moonSurface` has its top at `y`, as always, and a list of `hollows` below it if anything has been dug out
- For something that may be in a cave, use `groundUnder(pos)`, `isRock(pos)` and `isUnderground(pos)`. `getCachedSurfaceYAtX()` only knows the top of the hill
- Bedrock lies at the bottom (`bedrockAt(x)`). Nothing may dig into it, raise it or crack it, and `caves3d.js` draws it from the same numbers
- The ground goes down to `GROUND_BOTTOM`, two screens deep. `height` is only the height of the view, so never use it as the bottom of the world. The camera follows whoever goes below the screen (`lowest` in `camera3d.js`)
- Use `windAt(pos)` and not `wind` for what the wind moves, and `canSee()` or `inSight()` for what can be shot at
- After changing the ground, call `surfaceChanged()`, or `rockMoved()` if it may only have changed below the surface. `groundChanges` holds what is still to fall in and to be drawn
- Turrets, shields and bases can stand in caves. `bases/underground.js` says where a base has room, and what falling rock does to them. Use `shield.covers(pos)` for what a shield stops
- `aliens/flying.js` finds ways for aliens over the hills and through the caves, and keeps them out of the rock
- `render3d/caves3d.js` draws them. It is slow to do again, so the walls are in sections, and caves that are off screen wait for their turn

### Collision Patterns
- **Bullet collisions**: Check entity type, apply damage, handle destruction
- **Surface collisions**: Use `touchesSurface(pos, radius)`
- **Between things**: Use `overlaps(a, b)` or `isWithin(a, b, reach)`, and `Bullet.hitFirst()` for bullets
- **Explosion damage**: Radius-based damage with falloff patterns

## Audio & Narrative Systems

### Sound Management
`SoundManager.SOUNDS` lists the sound files with their priority and volume. All sound shares one audio context (`getAudioContext()`). Key patterns:
- `soundManager.play('eventName')` for one-shots
- `soundManager.loopIfNotPlaying('continuous')` for engine sounds
- Conditional audio based on game state (warnings, ambient)

### Dynamic Announcements
`announcer.speak(text, voice, priority, delay)` provides contextual narration. Use for:
- Mission briefings and status updates
- Environmental changes (wind, storms)
- Player achievements and warnings

## Development Environment

### Running the Game
The game needs a web server, as browsers do not let a page opened as a file load its sounds: `npm start`, or any other.

**Steps to run:**
1. Open the address in a modern web browser (Chrome/Edge recommended for best performance)
2. The game will load automatically
3. Press ENTER at the title screen to start
4. Press `[` key during gameplay to enable debug mode and see FPS counter

**Script loading order** (critical for dependencies):
see `index.htm`. The 3D files depend on each other in this order: `models3d.js`, `objects3d.js`, `weather3d.js`, `bosses3d.js`, `ships3d.js`, `stage3d.js`, `blasts3d.js`, `scene3d.js`. None of them may use `THREE` while loading, so that the game still runs without it.

### Testing
Install once with `npm install`. The tests need Chrome, and play the game in it without a window.

- `npm test` - everything, in about a minute
- `node --test tests/missions.test.js` - one file
- `npm run lint` - misspelt and unused names
- `npm run compare` - plays every scenario in the last commit and in this folder, with the same random numbers, and reports the first difference in each. Use it after a change that should not alter the game
- `npm run bench -- main` - speed, next to a branch or commit

Tests run their code inside the page, where `Lab` (`tests/support/in-page.js`) moves the game on step by step. Add new situations to `tests/support/scenarios.js`: drawing, speed and comparison all use them.

### Browser Developer Tools
Use browser DevTools for debugging and performance profiling:
- **Console** (F12): View debug logs and errors
- **Performance tab**: Profile frame rendering and identify bottlenecks
- **Sources tab**: Set breakpoints for debugging game logic
- Monitor functions: `drawGame()`, `updateGame()`, `Scene3D.drawWorld()`, `Alien.updateAliens()`

## Common Gotchas
- **Energy bounds**: Always check `energy = Math.min(energy, maxEnergy)` after modifications
- **Entity cleanup**: Remove from static arrays AND clear timers in `resetGame()`
- **Saving**: New properties must be added to `fields` in `SAVED_KINDS`
- **P5.js vectors**: Use `.copy()` when storing references to avoid mutation bugs
- **Performance**: Large entity counts require view culling and object pooling
- **KeyCode constants**: Use specific keyCodes (90='z', 116=F5, 117=F6, 219='[', 221=']')

## Testing & Development Workflows

### Debug Commands & Keybindings
- **F5**: Save game (`keyIsDown(116)`)
- **F6**: Load game (`keyIsDown(117)`)
- **[ key (keyCode 219)**: Toggle debug mode (`debug.toggle()`)
- **] key (keyCode 221)**: Save debug logs to file (when debug enabled)
- **Mouse click**: Toggle fullscreen

### Debug System
```javascript
debug = Debug.getInstance();  // Singleton pattern
debug.log("message");         // Timestamped console logging
debug.error("error");         // Error tracking with history
```

- FPS monitoring appears when debug enabled
- Global error handler resets game on unhandled exceptions

## Code Modification Guidelines

### When Adding New Features
- **Minimal changes**: Only modify what's necessary to implement the feature
- **Preserve existing behavior**: Don't break unrelated functionality
- **Follow patterns**: Use existing code patterns (Entity inheritance, static collections, etc.)
- **Test**: Add a test, run `npm test`, and look at the result

### When Fixing Bugs
- **Identify root cause**: Understand why the bug occurs before fixing
- **Minimal fix**: Change as few lines as possible
- **Verify fix**: Test the specific scenario that triggered the bug
- **Check side effects**: Ensure the fix doesn't break other features

### Security & Best Practices
- **No credentials in code**: Never commit API keys, passwords, or tokens
- **Safe DOM manipulation**: The game uses p5.js canvas - avoid raw HTML injection
- **Input validation**: Validate user input in upgrade screens and save/load system
- **Error handling**: Wrap risky operations in try-catch (see global error handler pattern)

### Performance Expectations
- **Target FPS**: 30-60 FPS depending on scenario complexity
- **Light scenarios**: 55-60 FPS (few entities, no weather)
- **Heavy scenarios**: 30-45 FPS (100+ aliens, multiple weather effects, boss fights)
- **Always use squared distance** for collision detection (avoid `sqrt()`)
- **Batch graphics state changes** (fill/stroke calls outside loops)
- **Use view culling** with `isInView()` for off-screen entities

## Documentation
- **docs/CONTROL_PLAN.md** - Ideas for simpler controls, not built yet
