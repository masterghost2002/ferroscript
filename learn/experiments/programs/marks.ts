// Used by learn/03 and learn/04. Each variable shows one prelude idea.
interface User { name: string }
const plain = 1.5;
const small: u8 = 7;
const text: str = "hi";
const owned: string = "hi";
const maybe: Option<i32> = null;
const boxed: Box<i32> = Box.new(3);
function show(u: Ref<User>) { console.log(u.name); }
show({ name: "Asha" });
