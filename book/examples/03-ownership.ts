interface User { name: string; age: u32 }

function show(user: Ref<User>) {
  console.log(`${user.name} is ${user.age}`);
}

function birthday(user: Mut<User>) {
  user.age += 1;
}

function archive(user: User): string {
  return `archived ${user.name}`;
}

function addOne(n: Mut<i32>) {
  n += 1;
}

function main() {
  const asha: User = { name: "Asha", age: 30 };
  show(asha);
  birthday(asha);
  show(asha);

  console.log(archive(clone(asha)));
  show(asha);
  console.log(archive(asha));

  let count: i32 = 1;
  addOne(count);
  const copy = count;
  console.log(count, copy);
}
