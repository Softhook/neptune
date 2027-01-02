const MAX_WRECKS = 40; // Of bases, and of ships. The oldest disappear

class RuinedBase {
  static ruinedBases = [];

  constructor(pos, width, height) {
    this.pos = pos.copy();
    this.width = width;
    this.height = height;
  }

  static createFromMoonBase(moonBase) {
    const ruinedBase = new RuinedBase(moonBase.pos, moonBase.width, moonBase.height);
    RuinedBase.ruinedBases.push(ruinedBase);
    if (RuinedBase.ruinedBases.length > MAX_WRECKS) RuinedBase.ruinedBases.shift();
  }

  static updatePositions() {
    RuinedBase.ruinedBases = RuinedBase.ruinedBases.filter(({ pos }) => !isFarBelow(pos, groundUnder(pos))); // Not those under rubble
    for (const base of RuinedBase.ruinedBases) base.pos.y = groundUnder(base.pos);
  }
}

class RuinedShip {
  static ruinedShips = [];

  constructor(pos, size) {
    this.pos = pos.copy();
    this.size = size;
    this.angle = random(-PI / 4, PI / 4);
    this.dropOntoSurface();
  }

  dropOntoSurface() {
    const surfaceY = groundUnder(this.pos);
    this.pos.y = surfaceY - this.size / 2;
  }

  static add(ruinedShip) {
    RuinedShip.ruinedShips.push(ruinedShip);
    if (RuinedShip.ruinedShips.length > MAX_WRECKS) RuinedShip.ruinedShips.shift();
  }

  static createFromShip(ship) {
    RuinedShip.add(new RuinedShip(ship.pos, ship.size));
  }

  static updatePositions() {
    for (const ship of RuinedShip.ruinedShips) {
      ship.dropOntoSurface();
    }
  }
}
