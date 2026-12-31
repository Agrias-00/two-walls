#!/usr/bin/env node
// Fail if any GenRank API key (grk_...) or secret env file appears inside app source or built output.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SKIP_DIRS = new Set(['node_modules', '.git']);
const KEY_PATTERN = /\bgrk_[A-Za-z0-9_-]{12,}\b/;

let hits = 0;
let scanned = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
      continue;
    }
    if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) {
      console.error(`FORBIDDEN ENV FILE: ${relative(ROOT, full)}`);
      hits += 1;
      continue;
    }
    if (!/\.(mjs|js|ts|json|html|css|md|yml|yaml|txt|xml|py)$/i.test(name)) continue;
    scanned += 1;
    const txt = readFileSync(full, 'utf8');
    if (KEY_PATTERN.test(txt)) {
      console.error(`API KEY LEAK: ${relative(ROOT, full)}`);
      hits += 1;
    }
  }
}

walk(ROOT);
if (hits > 0) {
  console.error(`check:keys FAILED (${hits} issue(s) in ${scanned} files)`);
  process.exit(1);
}
console.log(`check:keys OK (${scanned} files scanned, 0 leaks)`);
