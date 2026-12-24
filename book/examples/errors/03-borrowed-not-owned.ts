interface User { name: string; age: u32 }
function keep(u: Ref<User>): User {
  return u;
}
console.log(keep({ name: "Asha", age: 30 }));
