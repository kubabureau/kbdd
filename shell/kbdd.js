#!/usr/bin/env node
/* The command's entry: the node version, checked before any TypeScript loads.
 *
 * Plain JavaScript, and the one file of the shell that is: node below the
 * version the package names strips no types, so `cli.ts` named as the entry
 * fails to load with `ERR_UNKNOWN_FILE_EXTENSION` and a stack trace before a
 * line of it runs. This file parses on any node that runs ES modules, says
 * which version is wanted, and only then loads the command.
 *
 * The version is read from `engines` in the package's manifest, one folder up
 * in the working copy and in the built package alike, so the floor is written
 * in one place.
 */
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const floor = manifest.engines.node.replace(/^>=/, "");
const wanted = floor.split(".").map(Number);
const running = process.versions.node.split(".").map(Number);
/* The first part that differs decides; equal parts all through is the floor itself. */
const at = wanted.findIndex((part, i) => (running[i] ?? 0) !== part);
if (at >= 0 && (running[at] ?? 0) < wanted[at]){
  process.stderr.write(`kbdd needs node ${floor} or newer; this is node ${process.versions.node}\n`);
  process.exit(2);
}
await import("./cli.ts");
