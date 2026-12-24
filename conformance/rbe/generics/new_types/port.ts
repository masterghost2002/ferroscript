class Miles {
  constructor(public value: f64) {}

  toKilometers(): Kilometers {
    return new Kilometers(this.value * 1.609344);
  }
}

class Kilometers {
  constructor(public value: f64) {}

  toMiles(): Miles {
    return new Miles(this.value / 1.609344);
  }
}

function isAMarathon(distance: Ref<Miles>): boolean {
  return distance.value >= 26.2;
}

function main() {
  const distance = new Miles(30);
  const distanceKm = distance.toKilometers();

  console.log(`Is a marathon? ${isAMarathon(distance)}`);
  console.log(`Is a marathon? ${isAMarathon(distanceKm.toMiles())}`);
}
