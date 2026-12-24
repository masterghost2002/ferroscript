function main() {
  const names = ["Bob", "Frank", "Ferris"];

  for (const name of names) {
    switch (name) {
      case "Ferris":
        console.log("There is a rustacean among us!");
        break;
      default:
        console.log(`Hello ${name}`);
    }
  }

  console.log("names:", names);
}
