import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

const FORBIDDEN = [
  new RegExp(`\\b${"repair"}[\\s_-]*${"cafe"}\\b`, "i"),
  new RegExp(`\\b${"delilah"}\\b`, "i"),
  new RegExp(`\\b${"faber"}\\b`, "i"),
  new RegExp(`\\b${"maple"}\\s+${"grove"}\\b`, "i"),
  new RegExp(`\\b${"spruce"}\\s+${"creek"}\\b`, "i"),
  new RegExp(`\\b${"fixed"}\\s+to\\s+${"death"}\\b`, "i"),
  new RegExp(`\\b${"fair"}\\s+${"sabotage"}\\b`, "i"),
  new RegExp(`\\b${"dead"}\\s+${"short"}\\b`, "i"),
  new RegExp(`\\b${"john"}\\s+${"tanner"}\\b`, "i"),
  new RegExp(`\\b${"ferrule"}\\b`, "i"),
  // Competitor methodology / trademark / terminology hygiene
  new RegExp(`\\b${"story"}[\\s_-]*${"grid"}\\b`, "i"),
  new RegExp(`\\b${"series"}[\\s_-]*${"grid"}\\b`, "i"),
  new RegExp(`\\b${"five"}[\\s_-]*${"commandments"}\\b`, "i"),
  new RegExp(`\\b${"command"}ments?\\b`, "i"),
  new RegExp(`\\b${"fool"}scap\\b`, "i"),
  new RegExp(`\\b${"obligatory"}[\\s_-]*(scene|moment)s?\\b`, "i"),
  new RegExp(`\\b${"objects"}[\\s_-]*of[\\s_-]*${"desire"}\\b`, "i"),
  new RegExp(`\\b${"controlling"}[\\s_-]*${"idea"}\\b`, "i"),
  new RegExp(`\\b${"best"}[\\s_-]*${"bad"}\\b`, "i"),
  new RegExp(`\\b${"irrec"}oncilable\\b`, "i"),
  new RegExp(`\\b${"progressive"}[\\s_-]*${"complication"}\\b`, "i"),
  new RegExp(`\\b${"beginning"}[\\s_-]*${"hook"}\\b`, "i"),
  new RegExp(`\\b${"middle"}[\\s_-]*${"build"}\\b`, "i"),
  new RegExp(`\\b${"ending"}[\\s_-]*${"payoff"}\\b`, "i"),
  new RegExp(`\\b${"shawn"}[\\s_-]*${"coyne"}\\b`, "i"),
  new RegExp(`\\b${"story"}[\\s_-]*${"law"}\\b`, "i"),
  new RegExp(`\\b${"value"}[\\s_-]*${"shift"}s?\\b`, "i"),
  new RegExp(`\\b${"global"}[\\s_-]+${"story"}\\b`, "i"),
  new RegExp(`\\b${"frac"}tal\\b`, "i"),
  new RegExp(`\\b${"fate"}\\s+worse\\s+than\\s+${"death"}\\b`, "i"),
  new RegExp(`\\b${"world"}view\\b`, "i"),
  new RegExp(`\\b${"tyr"}anny\\b`, "i"),
  new RegExp(`\\b${"pol"}arity\\b`, "i"),
  new RegExp(`\\b${"arch"}plot\\b`, "i"),
  new RegExp(`\\b${"Genre"}\\s+${"Laws"}?\\b`, "i"),
  new RegExp(`\\b${"SG"}-[A-Z0-9_-]+\\b`),
  new RegExp(`\\b${"5"}C\\b`),
];

const TEXT_EXTS = new Set([".mjs", ".js", ".json", ".md", ".sql", ".html", ".css", ".template", ".txt"]);
const SKIP_DIRS = new Set([".git", "node_modules", ".wrangler", "tmp"]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

test("zero personal or third-party IP exists in plotlint-press", () => {
  const selfPath = fileURLToPath(import.meta.url);
  const offenses = [];
  for (const file of walk(ROOT)) {
    if (path.resolve(file) === path.resolve(selfPath)) continue;
    const ext = path.extname(file).toLowerCase();
    if (!TEXT_EXTS.has(ext)) continue;
    const content = fs.readFileSync(file, "utf8");
    for (const rx of FORBIDDEN) {
      const m = rx.exec(content);
      if (m) offenses.push(`${path.relative(ROOT, file)}: matched '${m[0]}'`);
    }
  }
  assert.deepEqual(offenses, []);
});
