// An enum variable that TypeScript narrowed to one value still prints with Debug ({:?}).
type Direction = "north" | "south";

function main() {
  const heading: Direction = "north";
  console.log(heading);
  const back: Direction = "south";
  console.log(back, heading === "north");
}
