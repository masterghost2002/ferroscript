function main() {
  const anInteger: u32 = 1;
  const aBoolean = true;
  const unit: void = undefined;

  // copy `anInteger` into `copiedInteger`
  const copiedInteger = anInteger;

  console.log(`An integer: ${copiedInteger}`);
  console.log(`A boolean: ${aBoolean}`);
  console.log(`Meet the unit value: ${unit}`);

  // An underscore prefix marks a variable as unused on purpose
  const _unusedVariable: u32 = 3;

  const noisyUnusedVariable: u32 = 2;
}
