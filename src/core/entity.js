class Entity {
  constructor(pos, vel, size) {
    this.pos = pos.copy(); // Use copy() to ensure we have a new p5.Vector
    this.vel = vel.copy();
    this.size = size;
  }

  update() {
    this.pos.add(this.vel);
  }

  draw() {
    // To be implemented by child classes
  }
}
