interface User { name: string; age: u32; email?: string }

function findUser(users: Ref<User[]>, name: str): Option<User> {
  for (const u of users) {
    if (u.name === name) return clone(u);
  }
  return null;
}

function greet(name: str, title?: string): string {
  return `Hello, ${title ?? "friend"} ${name}`;
}

function contact(u: Ref<User>): string {
  if (u.email !== undefined) return clone(u.email);
  return "no email";
}

function ageOf(users: Ref<User[]>, name: str): u32 {
  const found = findUser(users, name);
  if (found === null) return 0;
  return found.age;
}

function main() {
  const users: User[] = [
    { name: "Asha", age: 30, email: "asha@example.com" },
    { name: "Ravi", age: 25 },
  ];

  const ravi = findUser(users, "Ravi");
  if (ravi !== null) console.log("found", ravi.name);

  const nobody = findUser(users, "Zoe");
  console.log(nobody === null, nobody);

  const asha = findUser(users, "Asha")!;
  console.log(asha.email, contact(asha), contact(users[1]));
  console.log(greet("Asha"), "/", greet("Ravi", "Dr."));
  console.log(ageOf(users, "Asha"), ageOf(users, "Zoe"));

  const scores: i32[] = [7];
  const last = scores.pop();
  console.log(last, last! * 2, scores.pop() ?? -1);
}
