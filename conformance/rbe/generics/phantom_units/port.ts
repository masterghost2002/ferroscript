/// Create void enumerations to define unit types.
enum Inch {}
enum Mm {}

/// `Length` is a type with phantom type parameter `Unit`,
/// and is not generic over the length type (that is `f64`).
/** @derive Copy */
class Length<Unit> {
  constructor(public value: f64) {}

  // `add` defines the behavior of the `+` operator.
  add(rhs: Length<Unit>): Length<Unit> {
    return new Length<Unit>(this.value + rhs.value);
  }
}

function main() {
  // Specifies `oneFoot` to have phantom type parameter `Inch`.
  const oneFoot = new Length<Inch>(12);
  // `oneMeter` has phantom type parameter `Mm`.
  const oneMeter = new Length<Mm>(1000);

  // `+` calls the `add()` method we implemented for `Length<Unit>`.
  const twoFeet: Length<Inch> = oneFoot + oneFoot;
  const twoMeters: Length<Mm> = oneMeter + oneMeter;

  // Addition works.
  console.log(`one foot + one_foot = ${twoFeet.value.toFixed(1)} in`);
  console.log(`one meter + one_meter = ${twoMeters.value.toFixed(1)} mm`);
}
