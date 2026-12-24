class ToDrop {
  [Symbol.dispose]() {
    console.log("ToDrop is being dropped");
  }
}

function main() {
  using x = new ToDrop();
  console.log("Made a ToDrop!");
}
