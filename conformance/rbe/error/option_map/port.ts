type Food = "Apple" | "Carrot" | "Potato";

@Tuple
class Peeled {
  constructor(public food: Food) {}
}
@Tuple
class Chopped {
  constructor(public food: Food) {}
}
@Tuple
class Cooked {
  constructor(public food: Food) {}
}

// Peeling food. If there isn't any, then return `null`.
// Otherwise, return the peeled food.
function peel(food: Option<Food>): Option<Peeled> {
  if (food === null) {
    return null;
  }
  return new Peeled(food);
}

// Chopping food. If there isn't any, then return `null`.
// Otherwise, return the chopped food.
function chop(peeled: Option<Peeled>): Option<Chopped> {
  if (peeled === null) {
    return null;
  }
  return new Chopped(peeled.food);
}

// Cooking food. A shorter way to handle the empty case.
function cook(chopped: Option<Chopped>): Option<Cooked> {
  return chopped === null ? null : new Cooked(chopped.food);
}

// A function to peel, chop, and cook food all in sequence.
function process(food: Option<Food>): Option<Cooked> {
  if (food === null) {
    return null;
  }
  const peeled = new Peeled(food);
  const chopped = new Chopped(peeled.food);
  return new Cooked(chopped.food);
}

// Check whether there's food or not before trying to eat it!
function eat(food: Option<Cooked>) {
  if (food !== null) {
    console.log("Mmm. I love", food);
  } else {
    console.log("Oh no! It wasn't edible.");
  }
}

function main() {
  const apple: Option<Food> = "Apple";
  const carrot: Option<Food> = "Carrot";
  const potato: Option<Food> = null;

  const cookedApple = cook(chop(peel(apple)));
  const cookedCarrot = cook(chop(peel(carrot)));
  // Let's try the simpler looking `process()` now.
  const cookedPotato = process(potato);

  eat(cookedApple);
  eat(cookedCarrot);
  eat(cookedPotato);
}
