type Color =
  // These 3 are specified solely by their name.
  | { kind: "red" }
  | { kind: "blue" }
  | { kind: "green" }
  // These likewise tie numbers to names. Different color models.
  | { kind: "rgb"; r: u32; g: u32; b: u32 }
  | { kind: "hsv"; h: u32; s: u32; v: u32 }
  | { kind: "hsl"; h: u32; s: u32; l: u32 }
  | { kind: "cmy"; c: u32; m: u32; y: u32 }
  | { kind: "cmyk"; c: u32; m: u32; y: u32; k: u32 };

function main() {
  const color = { kind: "rgb", r: 122, g: 17, b: 40 } as Color;

  console.log("What color is it?");
  switch (color.kind) {
    case "red":
      console.log("The color is Red!");
      break;
    case "blue":
      console.log("The color is Blue!");
      break;
    case "green":
      console.log("The color is Green!");
      break;
    case "rgb":
      console.log(`Red: ${color.r}, green: ${color.g}, and blue: ${color.b}!`);
      break;
    case "hsv":
      console.log(`Hue: ${color.h}, saturation: ${color.s}, value: ${color.v}!`);
      break;
    case "hsl":
      console.log(`Hue: ${color.h}, saturation: ${color.s}, lightness: ${color.l}!`);
      break;
    case "cmy":
      console.log(`Cyan: ${color.c}, magenta: ${color.m}, yellow: ${color.y}!`);
      break;
    case "cmyk":
      console.log(`Cyan: ${color.c}, magenta: ${color.m}, yellow: ${color.y}, key (black): ${color.k}!`);
      break;
  }
}
