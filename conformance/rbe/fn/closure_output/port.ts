function createFn(): () => void {
  const text = "Fn";
  return move(() => console.log(`This is a: ${text}`));
}

function createFnmut(): FnMut<() => void> {
  const text = "FnMut";
  return move(() => console.log(`This is a: ${text}`));
}

function createFnonce(): () => void {
  const text = "FnOnce";
  return move(() => console.log(`This is a: ${text}`));
}

function main() {
  const fnPlain = createFn();
  const fnMut = createFnmut();
  const fnOnce = createFnonce();

  fnPlain();
  fnMut();
  fnOnce();
}
