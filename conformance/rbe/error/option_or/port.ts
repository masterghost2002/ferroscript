type Fruit = "Apple" | "Orange" | "Banana" | "Kiwi" | "Lemon";

function main() {
  const apple: Option<Fruit> = "Apple";
  const orange: Option<Fruit> = "Orange";
  const noFruit: Option<Fruit> = null;

  const firstAvailableFruit = noFruit ?? orange ?? apple;
  console.log("first_available_fruit:", firstAvailableFruit);
  // first_available_fruit: Some(Orange)
}
