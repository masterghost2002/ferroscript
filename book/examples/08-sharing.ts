interface Note { text: string }

function main() {
  const log = Rc.new(RefCell.new<Note[]>([]));
  const writer = Rc.clone(log);
  writer.borrowMut().push({ text: "first" });
  log.borrowMut().push({ text: "second" });
  console.log(log.borrow().length, Rc.strongCount(log));

  const counter = Arc.new(Mutex.new<i32>(0));
  const jobs: JoinHandle<void>[] = [];
  for (const id of range(1, 5)) {
    const mine = Arc.clone(counter);
    jobs.push(spawn(move(() => {
      let n = mine.lock();
      n += id;
    })));
  }
  while (true) {
    const job = jobs.pop();
    if (job === null) break;
    job.join();
  }
  console.log("counter", counter.lock());

  const answer = spawn(() => 6 * 7);
  console.log("from a thread", answer.join());
}
