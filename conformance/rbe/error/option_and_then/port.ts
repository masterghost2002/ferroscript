type Food = "CordonBleu" | "Steak" | "Sushi";
type Day = "Monday" | "Tuesday" | "Wednesday";

// We don't have the ingredients to make Sushi.
function haveIngredients(food: Food): Option<Food> {
  switch (food) {
    case "Sushi":
      return null;
    default:
      return food;
  }
}

// We have the recipe for everything except Cordon Bleu.
function haveRecipe(food: Food): Option<Food> {
  switch (food) {
    case "CordonBleu":
      return null;
    default:
      return food;
  }
}

// To make a dish, we need both the recipe and the ingredients.
function cookable(food: Food): Option<Food> {
  const withRecipe = haveRecipe(food);
  return withRecipe === null ? null : haveIngredients(withRecipe);
}

function eat(food: Food, day: Day) {
  const dish = cookable(food);
  if (dish !== null) {
    console.log(`Yay! On ${day} we get to eat ${dish}.`);
  } else {
    console.log(`Oh no. We don't get to eat on ${day}?`);
  }
}

function main() {
  const [cordonBleu, steak, sushi]: [Food, Food, Food] = ["CordonBleu", "Steak", "Sushi"];

  eat(cordonBleu, "Monday");
  eat(steak, "Tuesday");
  eat(sushi, "Wednesday");
}
