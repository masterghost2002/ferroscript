# 8. Closures, pointers and threads

Arrow functions become Rust closures. Rust cares about one thing TypeScript doesn't: what a closure does with the variables it captures. Does it read them, change them, or take them? For data that many places share, Rust has **smart pointers**. `Rc` and `Arc` let a value have many owners. `RefCell` and `Mutex` let those owners change it. And `spawn` runs a closure on another thread.

## Closures

| You write | Rust gets | Meaning |
|---|---|---|
| a parameter `f: (n: i32) => i32` | `f: impl Fn(i32) -> i32` | may only read what it captures |
| a parameter `f: FnMut<(n: i32) => void>` | `mut f: impl FnMut(i32)` | may change what it captures |
| `move(() => ...)` | `move \|\| ...` | takes ownership of what it uses |
| a return type `Box<(x: i32) => i32>` | `Box<dyn Fn(i32) -> i32>` | a closure as a value |

[`examples/08-closures.ts`](examples/08-closures.ts):

```ts
function apply(f: (n: i32) => i32, n: i32): i32 {
  return f(n);
}

function repeat(times: i32, f: FnMut<(i: i32) => void>) {
  for (let i: i32 = 0; i < times; i++) f(i);
}

function makeAdder(n: i32): Box<(x: i32) => i32> {
  return move((x: i32) => x + n);
}

function main() {
  const double = (n: i32): i32 => n * 2;
  const bonus: i32 = 10;
  console.log(apply(double, 4), apply(n => n + bonus, 1));

  let total: i32 = 0;
  repeat(4, i => { total += i; });
  console.log("total", total);

  const add5 = makeAdder(5);
  console.log(add5(1), makeAdder(100)(1));
}
```

```rust
pub fn apply(f: impl Fn(i32) -> i32, n: i32) -> i32 {
    f(n)
}

pub fn repeat(times: i32, mut f: impl FnMut(i32)) {
    for i in 0..times {
        f(i);
    }
}

pub fn make_adder(n: i32) -> Box<dyn Fn(i32) -> i32> {
    Box::new(move |x: i32| x + n)
}

pub fn main() {
    let double = |n: i32| -> i32 { n * 2 };
    let bonus: i32 = 10;
    println!("{} {}", apply(double, 4), apply(|n| n + bonus, 1));
    let mut total: i32 = 0;
    repeat(4, |i| {
        total += i;
    });
    println!("total {}", total);
    let add5 = make_adder(5);
    println!("{} {}", add5(1), (make_adder(100))(1));
}
```

Output: `8 11`, `total 6`, `6 101`.

`makeAdder` needs `move`. Its closure uses `n`, but `n` belongs to `makeAdder` and is gone when it returns. `move` makes the closure take its own copy of `n` along.

## Smart pointers

| Type | Owners | Can change? | Use it for |
|---|---|---|---|
| `Box<T>` | one | like a normal value | recursive types, lists of a trait |
| `Rc<T>` | many, one thread | no | shared data, like a tree's nodes |
| `Rc<RefCell<T>>` | many, one thread | yes | shared state in one thread |
| `Arc<T>` | many, any thread | no | shared data between threads |
| `Arc<Mutex<T>>` | many, any thread | yes | counters, caches between threads |

[`examples/08-sharing.ts`](examples/08-sharing.ts):

```ts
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
```

```rust
pub fn main() {
    let log = std::rc::Rc::new(std::cell::RefCell::new(vec![]));
    let writer = std::rc::Rc::clone(&log);
    writer.borrow_mut().push(Note { text: "first".to_string() });
    log.borrow_mut().push(Note { text: "second".to_string() });
    println!("{} {}", log.borrow().len(), std::rc::Rc::strong_count(&log));
    let counter = std::sync::Arc::new(std::sync::Mutex::new(0));
    let mut jobs: Vec<std::thread::JoinHandle<()>> = vec![];
    for id in (1..5) {
        let mine = std::sync::Arc::clone(&counter);
        jobs.push(std::thread::spawn(move || {
            let mut n = mine.lock().unwrap();
            *n += id;
        }));
    }
    loop {
        let job = jobs.pop();
        let Some(job) = job else {
            break;
        };
        job.join().unwrap();
    }
    println!("counter {}", *counter.lock().unwrap());
    let answer = std::thread::spawn(|| 6.0 * 7.0);
    println!("from a thread {}", answer.join().unwrap());
}
```

Output: `2 2`, `counter 10`, `from a thread 42`.

What to notice:

- `Rc.clone(log)` doesn't copy the notes. It adds a second owner, so `strongCount` is `2`. The notes are freed when the last owner is gone.
- `borrowMut()` gives you a `Mut<T>` to change the inside, and `borrow()` gives a `Ref<T>`.
- `lock()` waits until no other thread holds the lock, then gives you a `Mut<T>`. The lock is released at the end of the block.
- `spawn` starts a thread, and `join()` waits for it and gives back what the closure returned.
- Each thread gets its own `Arc.clone(counter)`, moved in with `move`.

## Why Rust needs this

In TypeScript every object is shared, and the garbage collector frees it when nobody points at it any more. Rust's one-owner rule from chapter 3 still applies here. `Rc` and `Arc` are the way out: they count owners, and the last one frees the value. That is reference counting, without a garbage collector.

The "many readers or one writer" rule still applies too. `RefCell` and `Mutex` check it **while the program runs** instead of at compile time. If you break it, for example by calling `borrowMut()` twice at once, the program stops with `RefCell already borrowed`.

`Rc` and `RefCell` are faster but not safe between threads. `Arc` and `Mutex` are. Rust checks this for you: you can't send an `Rc` to another thread by accident.

## Common mistakes

**A thread without `move`** ([`errors/08-thread-without-move.ts`](examples/errors/08-thread-without-move.ts)):

```ts
const mine = Arc.clone(counter);
const job = spawn(() => {
  let n = mine.lock();
  n += 1;
});
```

```
error: closure may outlive the current function, but it borrows `mine`, which is owned by the current function (may outlive borrowed value `mine`)
  line 4: `mine` is borrowed here
  errors/08-thread-without-move.ts:3
    3 | const job = spawn(() => {
  fix: the closure may live longer than this variable. Wrap it: move(() => ...).
```

A thread can outlive the code that started it, so it must own what it uses: `spawn(move(() => { ... }))`.

**A closure that changes things, passed as `Fn`** ([`errors/08-missing-fnmut.ts`](examples/errors/08-missing-fnmut.ts)):

```ts
function repeat(times: i32, f: (i: i32) => void) {
  for (let i: i32 = 0; i < times; i++) f(i);
}
let total: i32 = 0;
repeat(3, i => { total += i; });
```

```
error: cannot assign to `total`, as it is a captured variable in a `Fn` closure (cannot assign)
  line 1: change this to accept `FnMut` instead of `Fn`
  line 5: expects `Fn` instead of `FnMut`
  line 5: in this closure
  errors/08-missing-fnmut.ts:5
    5 | repeat(3, i => { total += i; });
```

Write the parameter as `f: FnMut<(i: i32) => void>`.

**`Rc` in a thread** ([`errors/08-rc-in-thread.ts`](examples/errors/08-rc-in-thread.ts)):

```ts
const shared = Rc.new(RefCell.new<i32>(0));
const mine = Rc.clone(shared);
const job = spawn(move(() => {
  let n = mine.borrowMut();
  n += 1;
}));
```

```
error: `Rc<RefCell<i32>>` cannot be sent between threads safely (`Rc<RefCell<i32>>` cannot be sent between threads safely)
  line 3: within this `{closure@08-rc-in-thread.rs:6:34}`
  line 3: required by a bound introduced by this call
  errors/08-rc-in-thread.ts:3
    3 | const job = spawn(move(() => {
```

Use `Arc.new(Mutex.new<i32>(0))` and `lock()`.

**Joining threads in a `for...of`** ([`errors/08-join-in-for-of.ts`](examples/errors/08-join-in-for-of.ts)):

```ts
for (const j of jobs) console.log(j.join());
```

```
error: cannot move out of `*j` which is behind a shared reference (move occurs because `*j` has type `JoinHandle<i32>`, which does not implement the `Copy` trait)
  line 2: `*j` moved due to this method call
  errors/08-join-in-for-of.ts:2
    2 | for (const j of jobs) console.log(j.join());
  fix: you can't take a value out of something borrowed. Use clone(...).
```

`join()` uses up the handle, but the loop only borrows each one. A handle can't be cloned, so ignore the tip here. Take them out of the array one by one with `pop()`, like `08-sharing.ts` does.

## Try it

1. Write `compose(f: (n: i32) => i32, g: (n: i32) => i32, n: i32): i32` that returns `g(f(n))`.
2. Start 3 threads that each push their number into an `Arc.new(Mutex.new<i32[]>([]))`. Join them, then sort and print the list.
3. Call `borrowMut()` twice on the same `RefCell`, keeping both. Run it and read the message.
