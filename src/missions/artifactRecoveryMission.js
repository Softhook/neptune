class ArtifactRecoveryMission extends Mission {
  static artifacts = [];
  static collectedArtifacts = 0;
  static requiredArtifacts = 3;
  static savedValues = ['collectedArtifacts'];
  static savedThings = { artifacts: 'artifact' };

  static startMission() {
    debug.log('Starting Artifact Recovery Mission');
    this.resetMission();
    this.isActive = true;
    this.spawnArtifacts();
    announcer.speak('Alien artifacts detected. Collect them to help our scientists develop alien weapons!', 1, 2, 0);
  }

  static spawnArtifacts() {
    for (let i = 0; i < this.requiredArtifacts; i++) {
      const artifactX = dryLand(random(worldWidth));
      const surfaceY = getCachedSurfaceYAtX(artifactX);
      const artifactSize = random(30, 50);

      // Position the artifact slightly below the surface
      const artifactY = surfaceY + artifactSize / 2 + random(50, 100);

      const artifactPos = createVector(artifactX, artifactY);
      this.artifacts.push(new Artifact(artifactPos, artifactSize));
    }
  }

  static update() {
    if (!this.isActive) return;

    for (const artifact of this.artifacts) {
      artifact.update();
    }

    for (let i = this.artifacts.length - 1; i >= 0; i--) {
      const artifact = this.artifacts[i];
      if (this.checkShipCollision(artifact) || this.checkAstronautCollision(artifact)) {
        this.collectArtifact(i);
      }
    }

    if (this.collectedArtifacts >= this.requiredArtifacts) {
      this.completeMission();
    }
  }

  static checkShipCollision(artifact) {
    return overlaps(ship, artifact);
  }

  static checkAstronautCollision(artifact) {
    if (!isWalking || astronaut.isInShip) return false;
    return overlaps(astronaut, artifact);
  }

  static collectArtifact(index) {
    this.artifacts.splice(index, 1);
    this.collectedArtifacts++;
    soundManager.play('shipDropOffPod');

    if (this.requiredArtifacts - this.collectedArtifacts > 0) {
      announcer.speak(`Artifact collected. ${this.requiredArtifacts - this.collectedArtifacts} remaining.`, 1, 2, 0);
    }
  }

  static completeMission() {
    announcer.speak('All artifacts collected. Great work, Commander!', 1, 2, 0);
    money += 10000;
    this.resetMission();
  }

  static resetMission() {
    debug.log('Resetting Artifact Recovery Mission');
    this.isActive = false;
    this.artifacts = [];
    this.collectedArtifacts = 0;
  }
}

class Artifact extends Entity {
  constructor(pos, size) {
    super(pos, createVector(0, 0), size);
    this.baseColor = color(random(100, 255), random(100, 255), random(100, 255));
    this.shape = floor(random(3, 7)); // 3 to 6 sides
    this.rotation = random(TWO_PI);
    this.rotationSpeed = random(-0.02, 0.02);
    this.pulseSpeed = random(0.02, 0.05);
    this.pulseAmount = random(0.1, 0.3);
    this.time = random(1000);
  }

  update() {
    this.time += this.pulseSpeed;
    this.rotation += this.rotationSpeed;
  }
}
