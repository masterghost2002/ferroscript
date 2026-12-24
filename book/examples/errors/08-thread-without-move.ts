const counter = Arc.new(Mutex.new<i32>(0));
const mine = Arc.clone(counter);
const job = spawn(() => {
  let n = mine.lock();
  n += 1;
});
job.join();
