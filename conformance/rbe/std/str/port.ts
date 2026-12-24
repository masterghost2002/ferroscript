function main() {
  const pangram = "the quick brown fox jumps over the lazy dog";
  console.log(`Pangram: ${pangram}`);

  // Iterate over words in reverse
  console.log("Words in reverse");
  for (const word of pangram.split(" ").reverse()) {
    console.log(`> ${word}`);
  }

  // Copy chars into an array, sort and remove duplicates
  const chars = pangram.chars();
  chars.sort();
  const unique = [...new Set(chars)];

  // Create an empty and growable string
  let string = "";
  for (const c of unique) {
    // Insert a char at the end of string
    string += c;
    // Insert a string at the end of string
    string += ", ";
  }

  // Trim spaces and commas from both ends
  const trimmedStr = string.replace(/^[ ,]+|[ ,]+$/g, "");
  console.log(`Used characters: ${trimmedStr}`);

  const alice = "I like dogs";
  const bob = alice.replace("dog", "cat");

  console.log(`Alice says: ${alice}`);
  console.log(`Bob says: ${bob}`);
}
