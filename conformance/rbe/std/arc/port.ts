function main() {
  // This variable declaration is where its value is specified.
  const apple = Arc.new("the same apple");
  const handles: JoinHandle<void>[] = [];

  for (let i = 0; i < 10; i++) {
    // Here there is no value specification as it is a pointer to a
    // reference in the memory heap.
    const myApple = Arc.clone(apple);

    handles.push(spawn(move(() => {
      // As Arc was used, threads can be spawned using the value allocated
      // in the Arc variable pointer's location.
      console.log(JSON.stringify(myApple));
    })));
  }

  // Make sure all Arc instances are printed from spawned threads.
  for (const handle of handles) {
    handle.join();
  }
}
