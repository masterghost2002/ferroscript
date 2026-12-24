import * as path from "path";

function main() {
  // Create a path from a string
  const start = ".";

  // Join paths, adding the OS separator
  let newPath = path.join(start, "a", "b");

  // Add more parts to the path
  newPath = path.join(newPath, "c", "myfile.tar.gz");

  // Replace the file name
  newPath = path.join(path.dirname(newPath), "package.tgz");

  console.log(`new path is ${newPath}`);
}
