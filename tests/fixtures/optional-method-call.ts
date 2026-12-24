// `?.` calls on built-in types must use the Rust method names (toUpperCase → to_uppercase).
interface Contact { name: string; email?: string }

function main() {
  const asha: Contact = { name: "Asha", email: "asha@example.com" };
  const ravi: Contact = { name: "Ravi" };
  console.log(asha.email?.toUpperCase(), ravi.email?.toUpperCase());
  console.log(asha.email?.startsWith("asha"));
}
