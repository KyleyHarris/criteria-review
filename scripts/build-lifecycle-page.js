#!/usr/bin/env node
// Builds the site in docs/ from the standard: the front page, the poster and the lifecycle
// reference.
//
//   node scripts/build-lifecycle-page.js           write the pages
//   node scripts/build-lifecycle-page.js --check   exit 1 when a committed page is stale
//
// The pages are generated for the same reason journeys take their clauses by generation: a
// picture retyped from the standard drifts from it, and nothing announces the drift.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel } from './lifecycle-page/model.js';
import { renderLanding } from './lifecycle-page/landing.js';
import { renderPoster } from './lifecycle-page/poster.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The front page: the case for the standard, with pictures drawn from it (D-021). */
export const LANDING = 'docs/index.html';
/** The poster: the whole standard on one sheet, every line of it read from the standard (D-022). */
export const POSTER = 'docs/poster.html';
/** The reference: only what the standard says, in the standard's words (D-018). */
export const LIFECYCLE = 'docs/lifecycle.html';

/** Every page as it should be for the repository at `root`, keyed by the path it is written to. */
export function renderPages(root = ROOT) {
  const model = buildModel(root);
  const part = (name) => readFileSync(join(root, 'scripts/lifecycle-page', name), 'utf8');
  const css = part('base.css').trimEnd();
  // "<" is escaped so no sentence from a document can close the script element it sits in.
  const json = JSON.stringify(model, null, 1).replace(/</g, '\\u003c');
  return {
    [LANDING]: renderLanding(root, model, css),
    [POSTER]: renderPoster(root, model, css),
    // Function replacements, so "$" in a quoted sentence is never read as a pattern.
    [LIFECYCLE]: part('lifecycle.html')
      .replace('/*__BASE_CSS__*/', () => css)
      .replace('__MODEL__', () => json),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pages = renderPages();
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [path, fresh] of Object.entries(pages)) {
    if (!check) {
      writeFileSync(join(ROOT, path), fresh);
      console.log(`wrote ${path}`);
      continue;
    }
    let committed = '';
    try {
      committed = readFileSync(join(ROOT, path), 'utf8');
    } catch {
      // A missing page is a stale page.
    }
    if (committed === fresh) console.log(`${path} matches the standard.`);
    else {
      console.error(`${path} does not match the standard. Run: npm run page`);
      stale++;
    }
  }
  if (stale) process.exit(1);
}
