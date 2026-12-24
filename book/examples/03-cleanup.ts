class Connection {
  constructor(public name: string) {}

  [Symbol.dispose]() {
    console.log("closing", this.name);
  }
}

function main() {
  using db = new Connection("db");
  {
    using cache = new Connection("cache");
    console.log("using", cache.name);
  }
  const log = new Connection("log");
  drop(log);
  console.log("end of main", db.name);
}
