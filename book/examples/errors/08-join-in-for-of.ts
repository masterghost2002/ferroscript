const jobs: JoinHandle<i32>[] = [spawn(() => 1 as i32), spawn(() => 2 as i32)];
for (const j of jobs) console.log(j.join());
