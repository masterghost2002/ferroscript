type Temperature =
  | { kind: "celsius"; degrees: i32 }
  | { kind: "fahrenheit"; degrees: i32 };

function main() {
  const temperature = { kind: "celsius", degrees: 35 } as Temperature;

  switch (temperature.kind) {
    case "celsius":
      if (temperature.degrees > 30) {
        console.log(`${temperature.degrees}C is above 30 Celsius`);
      } else {
        console.log(`${temperature.degrees}C is equal to or below 30 Celsius`);
      }
      break;
    case "fahrenheit":
      if (temperature.degrees > 86) {
        console.log(`${temperature.degrees}F is above 86 Fahrenheit`);
      } else {
        console.log(`${temperature.degrees}F is equal to or below 86 Fahrenheit`);
      }
      break;
  }
}
