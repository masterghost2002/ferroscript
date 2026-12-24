type LinkedList =
  // Next: a node with an element and a pointer to the next node
  | { kind: "next"; head: u32; tail: Box<LinkedList> }
  // End: a node that signifies the end of the linked list
  | { kind: "end" };

// Create an empty list
function newList(): LinkedList {
  return { kind: "end" };
}

// Consume a list, and return the same list with a new element at its front
function prepend(list: LinkedList, elem: u32): LinkedList {
  return { kind: "next", head: elem, tail: list };
}

// Return the length of the list
function len(list: Ref<LinkedList>): u32 {
  switch (list.kind) {
    case "next":
      return 1 + len(list.tail);
    case "end":
      return 0;
  }
}

// Return representation of the list as a (heap allocated) string
function stringify(list: Ref<LinkedList>): string {
  switch (list.kind) {
    case "next":
      return `(${list.head}, ${stringify(list.tail)})`;
    case "end":
      return "End";
  }
}

function main() {
  // Create an empty linked list
  let list = newList();

  // Prepend some elements
  list = prepend(list, 1);
  list = prepend(list, 2);
  list = prepend(list, 3);

  // Show the final state of the list
  console.log(`linked list has length: ${len(list)}`);
  console.log(stringify(list));
}
