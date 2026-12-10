// The lifecycle page is a picture of the standard. These tests are what make it fail, rather
// than quietly go stale, when the standard, the skills or the CLI move underneath it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE, renderPage } from '../scripts/build-lifecycle-page.js';
import { buildModel, table } from '../scripts/lifecycle-page/model.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** A copy of the files the page reads, so a test can change one without touching the repo. */
function copyOfRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'lifecycle-page-'));
  for (const part of ['docs/standard', 'agents', 'bin', 'src', 'scripts', 'package.json']) {
    cpSync(join(ROOT, part), join(dir, part), { recursive: true });
  }
  return dir;
}

function edit(dir, file, from, to) {
  const path = join(dir, file);
  const text = readFileSync(path, 'utf8');
  assert.ok(text.includes(from), `fixture: ${file} should contain "${from}"`);
  writeFileSync(path, text.replace(from, to));
}

test('the committed page is what the standard generates today', () => {
  // Guards: a change to the standard, a skill, a command or a check that leaves the page
  // showing the old one. Fix with "npm run page".
  assert.equal(readFileSync(join(ROOT, PAGE), 'utf8'), renderPage(ROOT), 'run: npm run page');
});

test('the page carries every stage, status, skill and check the sources hold', () => {
  const m = buildModel(ROOT);
  const page = readFileSync(join(ROOT, PAGE), 'utf8');
  assert.deepEqual(m.stages.map((s) => s.n), ['0', '1', '2', '3', '4', '5', '6', '6a', '7']);
  assert.deepEqual(m.statuses.map((s) => s.status), ['proposed', 'derived', 'verified', 'accepted']);
  assert.equal(m.checks.length, 10);
  for (const c of m.checks) assert.ok(page.includes(`"${c.id}"`), `${c.id} is on the page`);
  for (const s of m.skills) assert.ok(page.includes(`"${s.name}"`), `${s.name} is on the page`);
});

test('a reworded sentence in the standard fails the build, naming the file', () => {
  const dir = copyOfRepo();
  try {
    edit(dir, 'docs/standard/01-qa-approach.md', 'It never verifies that the answers are true.', 'It rarely verifies the answers.');
    assert.throws(() => buildModel(dir), /01-qa-approach\.md no longer says: "It never verifies/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a stage added to the standard fails the build until the page places it', () => {
  const dir = copyOfRepo();
  try {
    edit(dir, 'docs/standard/08-definition-of-done.md', '| 7 | Sign off |', '| 8 | Retire | Nothing | None |\n| 7 | Sign off |');
    assert.throws(() => buildModel(dir), /stage 8 \(Retire\) is in the standard and has no entry/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a command the CLI no longer lists fails the build', () => {
  const dir = copyOfRepo();
  try {
    edit(dir, 'bin/criteria-review.js', '  criteria-review manifest ', '  criteria-review evidence ');
    assert.throws(() => buildModel(dir), /names the command "manifest", which the CLI does not list/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a skill folder the help table does not list fails the build', () => {
  const dir = copyOfRepo();
  try {
    cpSync(join(dir, 'agents/skills/claude-code/criteria-plan'), join(dir, 'agents/skills/claude-code/criteria-new'), { recursive: true });
    assert.throws(() => buildModel(dir), /its table lists .* and the skills folder holds .*criteria-new/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a table that is gone or empty throws instead of drawing an empty view', () => {
  assert.throws(() => table('no table here', 'x.md', 'stage'), /x\.md: no table headed "stage"/);
  assert.throws(() => table('| Stage | A |\n|---|---|\n\ntext', 'x.md', 'stage'), /has no rows/);
});

test('a sentence from a document cannot close the script element that holds the model', () => {
  const dir = copyOfRepo();
  try {
    edit(dir, 'docs/standard/08-definition-of-done.md', '| Pickup |', '| Pickup </script><b> |');
    const page = renderPage(dir);
    assert.equal(page.split('</script>').length, 3, 'only the two real script elements close');
    assert.ok(page.includes('Pickup \\u003c/script>'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
