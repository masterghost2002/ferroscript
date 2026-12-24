class Sheep implements Animal {
  noise(): string {
    return "baaaaah!";
  }
}

class Cow implements Animal {
  noise(): string {
    return "moooooo!";
  }
}

// Animal interface
interface Animal {
  // Instance method signature
  noise(): string;
}

// Returns some object that implements Animal, but we don't know which one at compile time.
function randomAnimal(randomNumber: f64): Box<Animal> {
  if (randomNumber < 0.5) {
    return new Sheep();
  } else {
    return new Cow();
  }
}

function main() {
  const randomNumber = 0.234;
  const animal = randomAnimal(randomNumber);
  console.log(`You've randomly chosen an animal, and it says ${animal.noise()}`);
}
