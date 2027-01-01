class Pod extends Entity {
  static podCounter = 0;

  constructor(pos, size) {
    super(pos, createVector(0, 0), size);
    this.id = ++Pod.podCounter;
    this.pickedUpByShip = false;
    this.pickedUpByAlien = false;
    this.pickedUpByAstronaut = false;
    this.logState('Created');
  }

  isPickedUp() {
    return this.pickedUpByShip || this.pickedUpByAlien || this.pickedUpByAstronaut;
  }

  draw() {
    if (!Scene3D.active && isInView(this.pos, this.size) && !this.pickedUpByAlien && !this.pickedUpByAstronaut) {
      fill(255, 0, 0);
      ellipse(this.pos.x, this.pos.y, this.size, this.size);
    }
  }

  updatePickupState(pickedUpBy) {
    this.pickedUpByShip = pickedUpBy === 'ship';
    this.pickedUpByAlien = pickedUpBy === 'alien';
    this.pickedUpByAstronaut = pickedUpBy === 'astronaut';
    this.logState(`Picked up by ${pickedUpBy}`);
  }

  carrierKilled(newPos) {
    this.pos = newPos ? newPos.copy() : this.pos.copy();
    this.pickedUpByShip = false;
    this.pickedUpByAlien = false;
    this.pickedUpByAstronaut = false;
    this.logState('CarrierKilled');
  }

  podDropOff(newPos) {
    this.pos = newPos ? newPos.copy() : this.pos.copy();
    this.pickedUpByShip = false;
    this.pickedUpByAlien = false;
    this.pickedUpByAstronaut = false;
    this.logState('Pod dropped off');
    if (gameMode === 'twoPlayer') {
      alienEnergy += 1000;
    }
  }

  logState(action) {
    debug.log(
      `Pod ${this.id} ${action}: Position (${this.pos.x.toFixed(0)}, ${this.pos.y.toFixed(0)}), Picked up: ${this.isPickedUp()}`
    );
  }
}
