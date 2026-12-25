// Scans all workspace TypeScript sources for patterns banned by the project rules:
// explicit `any` usage and TypeScript suppression comments.
// Exits with code 1 if any violation is found.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const scanRoots = ['shared/src', 'server/src', 'client/src'];
const skipDirs = new Set(['node_modules', 'dist', '.git']);
const extensions = new Set(['.ts', '.tsx', '.mts', '.cts']);

/** @type {{ name: string; regex: RegExp }[]} */
const rules = [
  { name: 'explicit any annotation', regex: /:\s*any\b(?![\w$])/ },
  { name: 'any assertion', regex: /\bas\s+any\b/ },
  { name: 'any generic argument', regex: /[<,]\s*any\s*[>,\]]/ },
  { name: 'any array', regex: /\bany\s*\[\s*\]/ },
  { name: '@ts-ignore', regex: /@ts-ignore/ },
  { name: '@ts-nocheck', regex: /@ts-nocheck/ },
  { name: '@ts-expect-error', regex: /@ts-expect-error/ },
];

/** @param {string} dir @returns {string[]} */
function collect(dir) {
  /** @type {string[]} */
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (skipDirs.has(entry)) continue;
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) {
      out.push(...collect(full));
    } else if (extensions.has(extname(entry)) && !entry.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

let violations = 0;
let scanned = 0;

for (const scanRoot of scanRoots) {
  for (const file of collect(join(root, scanRoot))) {
    scanned += 1;
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.regex.test(line)) {
          violations += 1;
          console.error(`${relative(root, file)}:${index + 1}  [${rule.name}]  ${line.trim()}`);
        }
      }
    });
  }
}

if (violations > 0) {
  console.error(`\ncheck-forbidden: ${violations} violation(s) in ${scanned} file(s).`);
  process.exit(1);
}

console.log(`check-forbidden: OK (${scanned} file(s) scanned, 0 violations).`);
