function main() {
  const names = ["Bob", "Frank", "Ferris"];

  for (let i = 0; i < names.length; i++) {
    names[i] = names[i] === "Ferris" ? "There is a rustacean among us!" : "Hello";
  }

  console.log("names:", names);
}
