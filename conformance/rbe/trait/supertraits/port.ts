interface Person {
  name(): string;
}

// Person is a super-interface of Student.
// Implementing Student requires you to also implement Person.
interface Student extends Person {
  university(): string;
}

interface Programmer {
  favLanguage(): string;
}

// CompSciStudent (computer science student) extends both Programmer
// and Student. Implementing CompSciStudent requires you to implement both.
interface CompSciStudent extends Programmer, Student {
  gitUsername(): string;
}

function compSciStudentGreeting(student: Ref<CompSciStudent>): string {
  return `My name is ${student.name()} and I attend ${student.university()}. My favorite language is ${student.favLanguage()}. My Git username is ${student.gitUsername()}`;
}

class CSStudent implements CompSciStudent {
  constructor(
    private _name: string,
    private _university: string,
    private _favLanguage: string,
    private _gitUsername: string,
  ) {}

  favLanguage(): string {
    return clone(this._favLanguage);
  }

  university(): string {
    return clone(this._university);
  }

  name(): string {
    return clone(this._name);
  }

  gitUsername(): string {
    return clone(this._gitUsername);
  }
}

function main() {
  const student = new CSStudent("Alice", "MIT", "Rust", "alice_codes");

  const greeting = compSciStudentGreeting(student);
  console.log(greeting);
}
