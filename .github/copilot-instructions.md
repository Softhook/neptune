# Neptune Game - AI Coding Guidelines

## Project Overview
Neptune is a space-based action game built with p5.js featuring ship and astronaut gameplay, alien ecosystem simulation, procedural missions, and dynamic weather systems. The game combines real-time physics, state management, and AI-driven narrative elements.

## Core Architecture

### File Structure & Responsibilities
- `sketch.js` - Main game loop, draw order, input handling, and game state management
- `world.js` - The looping world: wrapping positions, distances the short way round, and changing the ground
- `freeflight/` - Separate prototype of flying freely in full 3D. Shares only `three.min.js`, `models3d.js` and `assets/` with the game
- `menus.js` - Every screen outside play, plus the upgrade menu (drawing only)
- `scene3d.js` - 3D renderer: terrain, sky, lights, the ship, and drawing many copies of a model at once
- `models3d.js` - Low-poly models, built in code
- `objects3d.js` - Which game objects use which model, and where
- `weather3d.js` - Weather, disasters and mission items in 3D, and how weather changes the light
- `bosses3d.js` - The Queen and King in 3D
- `stage3d.js` - 3D scene behind the title and victory screens, and the solid lettering
- `flora.js` - Wind reeds
- `classes.js` - Core entity classes (Ship, Astronaut, Aliens, Weapons, etc.) using class-based inheritance
- `aliens.js` - Alien ecosystem (AlienPlant → Nest conversion, various alien types)
- `gamestate.js` - Complete save/load system with serialization for all game entities
- `missions.js` - Dynamic mission system with timer-based objectives
- `weather.js` - Environmental effects (meteors, storms, magnetic anomalies)
- `narrative.js` - Story elements and announcements
- `boss.js` - Boss entity behaviors (AlienQueen, AlienKing)

### Simulation and Rendering
- `stepSimulation()` runs exactly 60 times per second of play, whatever the frame rate. Count time in steps (`gameFrame`) or with `GameTimer`, never `frameCount`.
- **Draw code never changes game state**, and 3D code never calls p5's `random()` or `noise()`, which would alter the simulation.
- The view is always 960 units tall (`VIEW_HEIGHT`) and scaled to the window. Don't use `windowWidth` or `windowHeight` in game logic.
- Play happens on the plane z = 0, where a 3D position lands on exactly the same pixel as its 2D position. In 3D, y is flipped: `VIEW_HEIGHT - pos.y`.
- The world is a loop, `worldWidth` units round. Positions can be any number. Never compare them with 0 or `worldWidth`: use `wrapDx`, `worldDist` and `vectorTo` from `world.js`, and add new kinds of object to `wrapWorld()`.
- When `Scene3D.active` is false (no WebGL, or switched off with V), the original 2D `draw()` methods are used. Keep both working.

To give a new entity a 3D look, add a model to `models3d.js` and an entry to the table in `objects3d.js`, and skip its 2D drawing when `Scene3D.active` is true.

### Entity System Patterns
All game entities inherit from `Entity` base class with `pos`, `vel`, `size` properties. Key patterns:
- **Static collections**: `Alien.aliens[]`, `MoonBase.moonBases[]`, `Bullet.activeObjects[]`
- **Object pooling**: `Bullet` and `Particle` classes use pools for performance
- **Factory methods**: `Alien.createAliens(count)`, `Zapper.spawnZapper()`

### Game State Architecture
- Global variables for core state: `energy`, `money`, `level`, `gameState`, `ship`, `astronaut`, `pod`
- Dual player modes: `isWalking` toggles between ship and astronaut control
- `GameStateManager` provides complete save/load with validation and error recovery

### Control System
**Ship mode**: Left/Right=steer, Up=thrust, Space=shoot, Down=bomb, A=parachute, D=deploy base
**Walking mode**: Arrow keys=movement, Z=jump, Space=hold bomb throw, T=turret, S=shield, R=drill rig
**Universal**: X=toggle ship/walking, Q=wingman, W=missile, L=drone, E=walker robot, U=upgrades, V=3D on/off, F5/F6=save/load

## Critical Development Workflows

### Entity Management
When adding entities:
1. Inherit from `Entity` class
2. Add to appropriate static collection (`EntityType.entities = []`)
3. Implement in `EntitySerializer` for save/load support
4. Add update/draw calls to main game loop
5. Handle cleanup in `resetGame()`

### Game Balance & Upgrades
Upgradeable properties use static defaults:
```javascript
// Pattern: static defaults + instance copying
Bullet.damageMultiplier = 1;  // Modified by upgrades
Bomb.defaultExplosionRadius = 30;  // Applied to new instances
```

### Performance Optimization
- **View culling**: Use `isInView(pos, size)` before expensive draw operations
- **Terrain caching**: Use `getCachedSurfaceYAtX()` instead of `getSurfaceYAtX()` for frequent surface queries
- **Timer management**: `GameTimer` class handles all delayed actions (healing, spawning, mission timeouts)

## Mission System Integration

### Mission Lifecycle
1. `MissionControl.startRandomMission()` triggers based on probability
2. Each mission class has `startMission()`, `update()`, `completeMission(success)` methods
3. Use `GameTimer` for time-limited objectives
4. Mission state persists through save/load via `MissionSerializer`

### Adding New Missions
```javascript
class MyMission {
  static isActive = false;
  static missionTimerKey = 'myMission';
  
  static startMission() {
    this.isActive = true;
    announcer.speak("Mission briefing...");
    GameTimer.create(this.missionTimerKey, () => this.completeMission(false), 300000);
  }
}
```

## Terrain & Physics Integration

### Surface Modification
Many entities modify `moonSurface[]` array (bombs, meteors). Always:
1. Call `clearTerrainCache()` after terrain changes
2. Update affected entity positions with `getCachedSurfaceYAtX()`
3. Use smooth crater edges to prevent visual artifacts

### Collision Patterns
- **Bullet collisions**: Check entity type, apply damage, handle destruction
- **Surface collisions**: Use `distToSegment()` helper for line-surface intersections  
- **Explosion damage**: Radius-based damage with falloff patterns

## Audio & Narrative Systems

### Sound Management
`SoundManager` handles all audio with preloading. Key patterns:
- `soundManager.play('eventName')` for one-shots
- `soundManager.loopIfNotPlaying('continuous')` for engine sounds
- Conditional audio based on game state (warnings, ambient)

### Dynamic Announcements
`announcer.speak(text, voice, pitch, delay)` provides contextual narration. Use for:
- Mission briefings and status updates
- Environmental changes (wind, storms)
- Player achievements and warnings

## Development Environment

### Running the Game
Simple p5.js browser-based game - open `index.htm` directly in browser. No build process required.

**Steps to run:**
1. Open `index.htm` in a modern web browser (Chrome/Edge recommended for best performance)
2. The game will load automatically
3. Press ENTER at the title screen to start
4. Press `[` key during gameplay to enable debug mode and see FPS counter

**Script loading order** (critical for dependencies):
see `index.htm`. The 3D files come after `sketch.js` and depend on each other in this order: `models3d.js`, `objects3d.js`, `weather3d.js`, `bosses3d.js`, `stage3d.js`, `scene3d.js`. None of them may use `THREE` while loading, so that the game still runs without it.

### Code Quality & Validation

**Syntax validation:**
```bash
for f in *.js; do node -c "$f"; done
```

**Always validate syntax after making changes** - The game has no automated tests, so syntax checking is critical.

### Browser Developer Tools
Use browser DevTools for debugging and performance profiling:
- **Console** (F12): View debug logs and errors
- **Performance tab**: Profile frame rendering and identify bottlenecks
- **Sources tab**: Set breakpoints for debugging game logic
- Monitor functions: `drawGame()`, `updateGame()`, `Bullet.drawBullets()`, `Alien.updateAliens()`

## Common Gotchas
- **Energy bounds**: Always check `energy = Math.min(energy, maxEnergy)` after modifications
- **Entity cleanup**: Remove from static arrays AND clear timers in `resetGame()`
- **Serialization**: New properties need explicit handling in EntitySerializer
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
debug.setVisualDebug(key, value);  // On-screen debug display
```

### Testing Utilities
- `TestUtility.testEnergyLevelAfterLoad()` validates save/load system
- `GameTimer.getActiveTimers()` debug timer leaks
- FPS monitoring appears when debug enabled
- Global error handler resets game on unhandled exceptions

### Critical Testing Patterns
- Always test save/load after entity changes (serialization is complex)
- Use `debug.measureExecutionTime(func, label)` for performance analysis
- Verify `energy = Math.min(energy, maxEnergy)` bounds after modifications

### Manual Testing Checklist
After making code changes, verify:
1. **Syntax validation** with `node -c <filename>.js`
2. **Visual output** - Open game in browser, check rendering is correct
3. **Gameplay** - Test affected features work as expected
4. **Save/Load** - Use F5/F6 to verify state persistence (if entities modified)
5. **Performance** - Enable debug mode with `[` key, monitor FPS
6. **Console errors** - Check browser console for JavaScript errors

## Code Modification Guidelines

### When Adding New Features
- **Minimal changes**: Only modify what's necessary to implement the feature
- **Preserve existing behavior**: Don't break unrelated functionality
- **Follow patterns**: Use existing code patterns (Entity inheritance, static collections, etc.)
- **Test thoroughly**: Manual testing is essential since there are no automated tests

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
Older notes and reports are in `docs/`. They describe the 2D renderer:
- **OPTIMIZATIONS.md** - Detailed technical documentation of 23 optimizations
- **PERFORMANCE_TESTS.md** - Testing methodology and validation procedures
- **PERFORMANCE_README.md** - Quick start guide for FPS monitoring and benchmarks
- **SUMMARY.md** - High-level overview and performance metrics