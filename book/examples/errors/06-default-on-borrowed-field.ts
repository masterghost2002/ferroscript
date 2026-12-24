interface User { name: string; email?: string }
function contact(u: Ref<User>): string { return u.email ?? "no email"; }
console.log(contact({ name: "a" }));
