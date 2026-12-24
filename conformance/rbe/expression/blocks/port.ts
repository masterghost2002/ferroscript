function main() {
  const x: u32 = 5;

  const y = (() => {
    const xSquared = x * x;
    const xCubed = xSquared * x;

    // This expression will be assigned to `y`
    return xCubed + xSquared + x;
  })();

  const z = (() => {
    // Nothing is returned, so `z` gets no value
    2 * x;
  })();

  console.log(`x is ${x}`);
  console.log(`y is ${y}`);
  console.log(`z is ${z}`);
}
