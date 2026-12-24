// Create a union to classify a web event.
type WebEvent =
  | { kind: "pageLoad" }
  | { kind: "pageUnload" }
  | { kind: "keyPress"; key: char }
  | { kind: "paste"; text: string }
  | { kind: "click"; x: i64; y: i64 };

// A function which takes a `WebEvent` and returns nothing.
function inspect(event: WebEvent) {
  switch (event.kind) {
    case "pageLoad":
      console.log("page loaded");
      break;
    case "pageUnload":
      console.log("page unloaded");
      break;
    case "keyPress":
      console.log(`pressed '${event.key}'.`);
      break;
    case "paste":
      console.log(`pasted "${event.text}".`);
      break;
    case "click":
      console.log(`clicked at x=${event.x}, y=${event.y}.`);
      break;
  }
}

function main() {
  const pressed: WebEvent = { kind: "keyPress", key: "x" };
  const pasted: WebEvent = { kind: "paste", text: "my text" };
  const click: WebEvent = { kind: "click", x: 20, y: 80 };
  const load: WebEvent = { kind: "pageLoad" };
  const unload: WebEvent = { kind: "pageUnload" };

  inspect(pressed);
  inspect(pasted);
  inspect(click);
  inspect(load);
  inspect(unload);
}
