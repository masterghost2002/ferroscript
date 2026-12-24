// Marker interfaces: no members.
interface Red {}
interface Blue {}

class Cardinal implements Red {}
class BlueJay implements Blue {}
class Turkey {}

// These functions are only valid for types which implement these
// interfaces. The fact that the interfaces are empty is irrelevant.
function red<T extends Red>(_: Ref<T>): string {
  return "red";
}
function blue<T extends Blue>(_: Ref<T>): string {
  return "blue";
}

function main() {
  const cardinal = new Cardinal();
  const blueJay = new BlueJay();
  const _turkey = new Turkey();

  console.log(`A cardinal is ${red(cardinal)}`);
  console.log(`A blue jay is ${blue(blueJay)}`);
}
