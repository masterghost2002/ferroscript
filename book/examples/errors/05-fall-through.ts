function size(n: i32): string {
  let label = "";
  switch (n) {
    case 1:
      label = "one";
    case 2:
      label = "two";
      break;
    default:
      label = "many";
  }
  return label;
}
