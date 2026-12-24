/**
 * Running rustc on the generated code and reading its errors.
 *
 * With `--error-format=json`, rustc prints one JSON object per line on stderr. Each has a
 * message, a level ("error", "warning"...), an error code like E0382, and "spans": the places
 * in the Rust file it's about. One span is "primary" (where the error is); others add context
 * ("value moved here"). We map every span's Rust line back to a TS line with the line map.
 */
import { spawnSync } from "node:child_process";

/** The parts of rustc's JSON diagnostic that we use. */
export interface RustDiagnostic {
  message: string;
  level: string;
  code: { code: string } | null;
  spans: RustSpan[];
}

export interface RustSpan {
  /** The .rs file, as rustc names it (a path built from the one it was given). */
  file_name: string;
  line_start: number;
  is_primary: boolean;
  label: string | null;
}

export interface RustcResult {
  /** False when rustc couldn't be started at all (not installed). */
  started: boolean;
  ok: boolean;
  errors: RustDiagnostic[];
}

/** The rustc command line for compiling `rsFile` into the program `bin`. */
export function rustcArgs(rsFile: string, bin: string, crateName: string): string[] {
  // overflow-checks: numbers that get too big stop the program instead of silently wrapping
  return ["--edition", "2021", "-O", "-C", "overflow-checks=on", "--error-format=json", "--crate-name", crateName, "-o", bin, rsFile];
}

/** Compile `rsFile` into the program `bin`. */
export function runRustc(rsFile: string, bin: string, crateName: string): RustcResult {
  const result = spawnSync("rustc", rustcArgs(rsFile, bin, crateName), { encoding: "utf8", maxBuffer: 1e8 });
  if (result.error) return { started: false, ok: false, errors: [] };
  return { started: true, ok: result.status === 0, errors: parseRustcErrors(result.stderr) };
}

/** The error diagnostics in rustc's JSON stderr (warnings and notes are dropped). Some have no spans. */
export function parseRustcErrors(stderr: string): RustDiagnostic[] {
  const errors: RustDiagnostic[] = [];
  for (const line of stderr.split("\n")) {
    let d: RustDiagnostic;
    try {
      d = JSON.parse(line) as RustDiagnostic;
    } catch {
      continue; // not a JSON line
    }
    // rustc ends with "aborting due to N previous errors", which says nothing new.
    if (d.level === "error" && !d.message.startsWith("aborting due to")) errors.push(d);
  }
  return errors;
}
