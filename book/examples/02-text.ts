function shout(word: str): string {
  return word.toUpperCase() + "!";
}

function initials(first: str, last: str): string {
  const a = first.chars()[0];
  const b = last.chars()[0];
  return `${a}.${b}.`;
}

function longer(a: str, b: str): str {
  return a.length >= b.length ? a : b;
}

function main() {
  let name: string = "Asha";
  name += " Rao";
  console.log(shout(name), initials("Asha", "Rao"));

  const city = "Pune";
  console.log(city.length, "héllo".length, city.repeat(2), city.startsWith("Pu"));
  console.log(longer(city, "Mumbai"));

  const line = "  red, green ,blue ";
  const parts = line.trim().split(",");
  console.log(parts.length, parts);
  for (const p of parts) console.log(`[${p.trim()}]`);

  const tidy = line.replaceAll(" ", "").toLowerCase();
  console.log(tidy, tidy.includes("green"), tidy.isEmpty());
}
