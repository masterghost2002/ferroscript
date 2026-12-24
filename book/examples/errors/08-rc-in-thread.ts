const shared = Rc.new(RefCell.new<i32>(0));
const mine = Rc.clone(shared);
const job = spawn(move(() => {
  let n = mine.borrowMut();
  n += 1;
}));
job.join();
