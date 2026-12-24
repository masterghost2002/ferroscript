interface User { name: string; age: u32 }
function rename(u: Ref<User>) {
  u.name = "x";
}
