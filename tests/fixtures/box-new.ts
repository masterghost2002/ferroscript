// Box.new(x) passed where a Box<T> is expected must not be boxed a second time.
class Pair {
  constructor(public first: Box<i32>, public second: Box<i32>) {}
}

function main() {
  const pair = new Pair(Box.new(1), Box.new(2));
  const three: Box<i32> = Box.new(3);
  console.log(pair.first, pair.second, three);
}
