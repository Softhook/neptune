// Bursts are the rings of energy that turrets, drones, walkers, nests and bosses let off when something
// comes too close. The one letting it off holds the details, in its burstDefense… properties.

// Call every step
function updateBurst(source) {
  if (source.burstDefenseCooldown > 0) source.burstDefenseCooldown--;
  if (source.currentBurstFrame > 0) source.currentBurstFrame--;
}

function startBurst(source) {
  source.burstDefenseCooldown = source.burstDefenseMaxCooldown;
  source.currentBurstFrame = source.burstDefenseAnimationFrames;
}

// Freezes every alien in the ring. A worm is caught if its head is
function freezeBurst(source) {
  startBurst(source);
  const inRing = pos => isWithin(source.pos, pos, source.burstDefenseRadius);
  for (const alien of flyingAliens()) if (inRing(alien.pos)) alien.freeze(source.freezeDuration);
  for (const worm of AlienWorm.worms) if (inRing(worm.segments[0].pos)) worm.freeze(source.freezeDuration);
  soundManager.play('turretFreezeBurst');
}
