class Upgrades {
  constructor() {
    this.availableUpgrades = {
      energyCharge: { cost: 4000, level: 0, maxLevel: 1000, description: 'Energy Charge +10000' },
      energyCapacity: { cost: 3000, level: 0, maxLevel: 5, description: 'Upgrade Energy Capacity' },
      moonBase: { cost: 1500, level: 0, maxLevel: 5, description: 'Upgrade Base Armour' },
      shipSpeed: { cost: 1500, level: 0, maxLevel: 5, description: 'Improve Ship Maneuverability' },
      parachute: { cost: 1000, level: 0, maxLevel: 3, description: 'Upgrade Parachute' },
      astronautSpeed: { cost: 1500, level: 0, maxLevel: 2, description: 'Upgrade Spacesuit' },
      bulletDamage: { cost: 1500, level: 0, maxLevel: 3, description: 'Increase bullet damage' },
      shieldNumber: { cost: 2500, level: 0, maxLevel: 6, description: 'Upgrade No. Shields' },
      turret: { cost: 1800, level: 0, maxLevel: 4, description: 'Upgrade Turret' },
      barrageBalloon: { cost: 1000, level: 0, maxLevel: 8, description: 'Upgrade Barrage Balloons' },
      cruiseMissile: { cost: 1800, level: 0, maxLevel: 5, description: 'Upgrade Cruise Missile' },
      wingMan: { cost: 4000, level: 0, maxLevel: 3, description: 'Upgrade Wingmen' },
      bombDamage: { cost: 2000, level: 0, maxLevel: 5, description: 'Upgrade Bombs' },
      walkerRobot: { cost: 2000, level: 0, maxLevel: 4, description: 'Upgrade Walker Robots' },
      drillRig: { cost: 2000, level: 0, maxLevel: 3, description: 'Upgrade Drill Rigs' }
    };
    this.initialUpgrades = JSON.parse(JSON.stringify(this.availableUpgrades));
  }

  canPurchase(upgradeName) {
    const upgrade = this.availableUpgrades[upgradeName];
    return upgrade.level < upgrade.maxLevel && money >= upgrade.cost;
  }

  purchase(upgradeName) {
    if (this.canPurchase(upgradeName)) {
      const upgrade = this.availableUpgrades[upgradeName];
      money -= upgrade.cost;
      upgrade.level++;
      this.applyUpgrade(upgradeName);

      // Increase the cost of the chosen upgrade by 1.9
      upgrade.cost = Math.floor(upgrade.cost * 1.9);

      // Increase the cost of all other upgrades by 1.2
      for (const key in this.availableUpgrades) {
        if (key !== upgradeName && this.availableUpgrades[key].level < this.availableUpgrades[key].maxLevel) {
          this.availableUpgrades[key].cost = Math.floor(this.availableUpgrades[key].cost * 1.2);
        }
      }

      return true;
    }
    return false;
  }

  reset() {
    // Reset upgrades to their initial state
    this.availableUpgrades = JSON.parse(JSON.stringify(this.initialUpgrades));
    this.revertUpgradeEffects();
  }

  // Brings back the upgrades in a saved game. The effect of some is saved with what they improved, and
  // energy is used up when it is bought
  restore(saved) {
    this.reset();
    for (const [name, { cost, level }] of Object.entries(saved ? saved.availableUpgrades : {})) {
      const upgrade = this.availableUpgrades[name];
      if (!upgrade) continue; // No longer in the game
      upgrade.cost = cost;
      upgrade.level = constrain(level, 0, upgrade.maxLevel);
      if (name === 'energyCharge' || name === 'moonBase') continue;
      for (let i = 0; i < upgrade.level; i++) this.applyUpgrade(name);
    }
    Bullet.updatePlayerBulletColour();
    Bomb.updateBombColour();
  }

  revertUpgradeEffects() {
    // Revert all upgrade effects to their default values
    ship.thrustPower = 0.1;
    ship.rotationSpeed = 0.05;
    astronaut.walkSpeed = 2;
    maxEnergy = 15000;
    Shield.MAX_SHIELDS = 3;
    Turret.defaultHealth = 4;
    Turret.defaultRange = 200;
    Turret.ShootCooldown = 120;
    MoonBase.maxBalloons = 0;

    Bullet.damageMultiplier = 1;
    Bullet.updatePlayerBulletColour();
    Bomb.defaultExplosionRadius = 30;
    Bomb.defaultBombDamage = 3;
    Bomb.updateBombColour();
    Wingman.MAX_WINGMEN = 0;
    Missile.defaultExplosionRadius = 100;
    Missile.defaultDamage = 5;
    DrillRig.ENERGY_GENERATION_RATE = 0.1;
    WalkerRobot.SHOOT_SPEED = 40;
    WalkerRobot.MAX_WALKERS = 0;
  }

  applyUpgrade(upgradeName) {
    switch (upgradeName) {
      case 'energyCharge':
        energy += 10000;
        if (energy > maxEnergy) {
          energy = maxEnergy;
        }
        break;
      case 'energyCapacity':
        maxEnergy += 5000;
        break;
      case 'moonBase':
        MoonBase.moonBases.forEach(base => {
          base.towerWidth += 1;
          base.radarDishRadius += 1;
          base.maxHealth += 50;
          base.healRate += 1;
          base.health = base.maxHealth; // Heal base to full after upgrade
        });
        break;
      case 'shipSpeed':
        ship.thrustPower += 0.02;
        ship.rotationSpeed += 0.01;
        break;
      case 'astronautSpeed':
        astronaut.walkSpeed += 1;
        astronaut.bombThrowCooldownTime -= 2;
        astronaut.updateSpriteColor();
        break;
      case 'parachute':
        ship.parachuteSize += 5;
        ship.parachuteDrag = ship.parachuteDrag * 2;
        break;
      case 'bulletDamage':
        Bullet.damageMultiplier += 0.5;
        Bullet.updatePlayerBulletColour(); // Update colour
        break;
      case 'bombDamage':
        Bomb.defaultExplosionRadius += 25;
        Bomb.defaultBombDamage += 1;
        Bomb.updateBombColour();
        break;
      case 'shieldNumber':
        Shield.MAX_SHIELDS += 1;
        break;
      case 'turret':
        Turret.defaultHealth += 2;
        Turret.defaultRange += 100;
        Turret.ShootCooldown -= 12;
        break;
      case 'barrageBalloon':
        MoonBase.maxBalloons += 1;
        break;
      case 'wingMan':
        Wingman.MAX_WINGMEN += 1;
        break;
      case 'cruiseMissile':
        Missile.defaultExplosionRadius += 100;
        Missile.defaultDamage += 3;
        break;
      case 'drillRig':
        DrillRig.ENERGY_GENERATION_RATE += 0.2;
        break;
      case 'walkerRobot':
        WalkerRobot.SHOOT_SPEED -= 12;
        WalkerRobot.MAX_WALKERS += 1;
        break;
    }
  }
}

class UpgradeMenu {
  constructor(upgrades) {
    this.upgrades = upgrades;
    this.isOpen = false;
    this.selectedUpgrade = 0;
  }

  toggle() {
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.selectedUpgrade = 0;
      GameTimer.pauseAll(); // Pause all timers when menu is opened
    } else {
      GameTimer.resumeAll(); // Resume all timers when menu is closed
    }
  }

  draw() {
    if (this.isOpen) Menus.upgradeList(this.upgrades.availableUpgrades, this.selectedUpgrade);
  }

  handleInput(keyCode) {
    if (!this.isOpen) return;

    const totalUpgrades = Object.keys(this.upgrades.availableUpgrades).length;
    if (totalUpgrades === 0) return;

    switch (keyCode) {
      case UP_ARROW:
        this.selectedUpgrade = (this.selectedUpgrade - 1 + totalUpgrades) % totalUpgrades;
        break;
      case DOWN_ARROW:
        this.selectedUpgrade = (this.selectedUpgrade + 1) % totalUpgrades;
        break;
      case ENTER: {
        const upgradeName = Object.keys(this.upgrades.availableUpgrades)[this.selectedUpgrade];
        const upgrade = this.upgrades.availableUpgrades[upgradeName];
        if (upgrade.level >= upgrade.maxLevel) {
          announcer.speak(`${upgradeName} at maximum level`, 0, 2);
        } else if (money < upgrade.cost) {
          announcer.speak(`Not enough money`, 0, 2);
        } else if (!this.upgrades.purchase(upgradeName)) {
          announcer.speak(`Unable to upgrade ${upgradeName}`, 0, 2);
        }
        break;
      }
      case ESCAPE:
        this.toggle();
        break;
    }
  }

  refresh() {
    this.selectedUpgrade = 0;
    if (this.isOpen) this.toggle();
  }
}
