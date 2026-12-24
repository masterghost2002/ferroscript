abstract class Animal {
  // Method signatures; these will return a string.
  abstract name(): string;
  abstract noise(): string;

  // Abstract classes can provide default method definitions.
  talk() {
    console.log(`${this.name()} says ${this.noise()}`);
  }
}

class Sheep extends Animal {
  naked = false;

  constructor(private sheepName: string) {
    super();
  }

  isNaked(): boolean {
    return this.naked;
  }

  shear() {
    if (this.isNaked()) {
      // Implementor methods can use the implementor's inherited methods.
      console.log(`${this.name()} is already naked...`);
    } else {
      console.log(`${this.sheepName} gets a haircut!`);

      this.naked = true;
    }
  }

  name(): string {
    return clone(this.sheepName);
  }

  noise(): string {
    if (this.isNaked()) {
      return "baaaaah?";
    } else {
      return "baaaaah!";
    }
  }

  // Default methods can be overridden.
  talk() {
    // For example, we can add some quiet contemplation.
    console.log(`${this.sheepName} pauses briefly... ${this.noise()}`);
  }
}

function main() {
  const dolly = new Sheep("Dolly");

  dolly.talk();
  dolly.shear();
  dolly.talk();
}
