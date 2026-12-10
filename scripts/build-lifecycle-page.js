#!/usr/bin/env node
// Builds docs/index.html, the visual lifecycle page, from the standard.
//
//   node scripts/build-lifecycle-page.js           write the page
//   node scripts/build-lifecycle-page.js --check   exit 1 when the committed page is stale
//
// The page is generated for the same reason journeys take their clauses by generation: a
// picture retyped from the standard drifts from it, and nothing announces the drift.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel } from './lifecycle-page/model.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PAGE = 'docs/index.html';

/** The page as it should be for the repository at `root`. */
export function renderPage(root = ROOT) {
  const template = readFileSync(join(root, 'scripts/lifecycle-page/template.html'), 'utf8');
  // "<" is escaped so no sentence from a document can close the script element it sits in.
  const json = JSON.stringify(buildModel(root), null, 1).replace(/</g, '\\u003c');
  // A function replacement, so "$" in a quoted sentence is never read as a pattern.
  return template.replace('__MODEL__', () => json);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fresh = renderPage();
  if (process.argv.includes('--check')) {
    let committed = '';
    try {
      committed = readFileSync(join(ROOT, PAGE), 'utf8');
    } catch {
      // A missing page is a stale page.
    }
    if (committed !== fresh) {
      console.error(`${PAGE} does not match the standard. Run: npm run page`);
      process.exit(1);
    }
    console.log(`${PAGE} matches the standard.`);
  } else {
    writeFileSync(join(ROOT, PAGE), fresh);
    console.log(`wrote ${PAGE}`);
  }
}
