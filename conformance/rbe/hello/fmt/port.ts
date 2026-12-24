class City {
  constructor(public name: string, public lat: f32, public lon: f32) {}

  toString(): string {
    const latC = this.lat >= 0 ? "N" : "S";
    const lonC = this.lon >= 0 ? "E" : "W";
    return `${this.name}: ${Math.abs(this.lat).toFixed(3)}°${latC} ${Math.abs(this.lon).toFixed(3)}°${lonC}`;
  }
}

interface Color {
  red: u8;
  green: u8;
  blue: u8;
}

function main() {
  const cities = [
    new City("Dublin", 53.347778, -6.259722),
    new City("Oslo", 59.95, 10.75),
    new City("Vancouver", 49.25, -123.1),
  ];
  for (const city of cities) {
    console.log(`${city}`);
  }

  const colors: Color[] = [
    { red: 128, green: 255, blue: 90 },
    { red: 0, green: 3, blue: 254 },
    { red: 0, green: 0, blue: 0 },
  ];
  for (const color of colors) {
    console.log(color);
  }
}
