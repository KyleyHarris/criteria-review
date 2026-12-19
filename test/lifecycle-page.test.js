// The site's two pages are pictures of the standard. These tests are what make them fail,
// rather than quietly go stale, when the standard, the skills or the CLI move underneath them.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANDING, LIFECYCLE, POSTER, renderPages } from '../scripts/build-lifecycle-page.js';
import { buildModel, table } from '../scripts/lifecycle-page/model.js';
import { renderLanding } from '../scripts/lifecycle-page/landing.js';
import { renderPoster } from '../scripts/lifecycle-page/poster.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** A copy of the files the page reads, so a test can change one without touching the repo. */
function copyOfRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'lifecycle-page-'));
  for (const part of ['docs/standard', 'agents', 'bin', 'src', 'scripts', 'package.json', 'AGENTS.md']) {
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

test('each committed page is what the standard generates today', () => {
  // Guards: a change to the standard, a skill, a command, a check or the package version
  // that leaves a page showing the old one. Fix with "npm run page".
  const pages = renderPages(ROOT);
  assert.deepEqual(Object.keys(pages), [LANDING, POSTER, LIFECYCLE]);
  for (const [path, fresh] of Object.entries(pages)) {
    assert.equal(readFileSync(join(ROOT, path), 'utf8'), fresh, `${path} is stale. Run: npm run page`);
  }
});

test('the page carries every stage, status, skill and check the sources hold', () => {
  const m = buildModel(ROOT);
  const page = readFileSync(join(ROOT, LIFECYCLE), 'utf8');
  assert.deepEqual(m.stages.map((s) => s.n), ['0', '1', '2', '3', '4', '5', '6', '6a', '7']);
  assert.deepEqual(m.statuses.map((s) => s.status), ['proposed', 'derived', 'verified', 'accepted']);
  assert.equal(m.checks.length, 12);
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
    const page = renderPages(dir)[LIFECYCLE];
    assert.equal(page.split('</script>').length, 3, 'only the two real script elements close');
    assert.ok(page.includes('Pickup \\u003c/script>'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The front page (D-021). Its explanation is written by hand; these hold everything on it
// that a reader could act on to the standard and the tool.

const landing = (dir = ROOT) => renderPages(dir)[LANDING];

test('the front page draws every stage, role step, status, check and skill from the sources', () => {
  const m = buildModel(ROOT);
  const page = landing();
  for (const s of m.stages) assert.ok(page.includes(`<b>${s.stage}</b>`), `stage ${s.stage}`);
  for (const r of m.roles) assert.ok(page.includes(`>${r.stage}</div>`), `role step ${r.stage}`);
  for (const s of m.statuses) assert.ok(page.includes(`<b>${s.status}</b>`), `status ${s.status}`);
  for (const c of m.checks) assert.ok(page.includes(`<li>${c.title}</li>`), `check ${c.id}`);
  for (const r of m.router) assert.ok(page.includes(`<code>${r.skill}</code>`), `skill ${r.skill}`);
  assert.ok(!/\{\{|__[A-Z_]+__/.test(page), 'nothing is left unfilled');
});

test('the front page states the version the package holds', () => {
  const dir = copyOfRepo();
  try {
    edit(dir, 'package.json', /"version": "[^"]+"/.exec(readFileSync(join(dir, 'package.json'), 'utf8'))[0], '"version": "9.8.7"');
    assert.ok(landing(dir).includes('criteria-review 9.8.7 / standard'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the worked example fails the build when the journey and its document stop matching', () => {
  // The picture claims a journey carries its scenario's clauses word for word. If the two
  // example files drifted, the page would be showing that claim broken.
  const dir = copyOfRepo();
  try {
    edit(dir, 'docs/standard/03-example-acceptance-document.md', 'Then they are returned to the till\n  And the same shift', 'Then they see the till again\n  And the same shift');
    assert.throws(() => buildModel(dir), /the journey for LOCK-OPEN-001 no longer carries the clauses/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('written copy that names a command or a skill that does not exist fails the build', () => {
  const dir = copyOfRepo();
  try {
    const template = 'scripts/lifecycle-page/landing.html';
    edit(dir, template, '<code>criteria-review guide</code>', '<code>criteria-review explain</code>');
    assert.throws(() => landing(dir), /names the command "criteria-review explain", which the CLI does not list/);
    edit(dir, template, '<code>criteria-review explain</code>', 'the criteria-wizard skill');
    assert.throws(() => landing(dir), /names the skill criteria-wizard, which does not exist/);
    edit(dir, template, 'the criteria-wizard skill', '{{say:noSuchSentence}}');
    assert.throws(() => landing(dir), /nothing fills \{\{say:noSuchSentence\}\}/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a picture drawn from a sentence fails the build when the sentence stops saying it', () => {
  // The forward direction is drawn Intent, Criteria, Tests, Code from one sentence, and the
  // loop from the sweep's stage back to planning. A quotation that was reworded in step with
  // its source still matches, so each picture is checked against the model on its own.
  const draw = (change) => {
    const m = buildModel(ROOT);
    change(m);
    return () => renderLanding(ROOT, m, '');
  };
  assert.throws(
    draw((m) => (m.quotes.forward.text = m.quotes.forward.text.replace('tests prove them', 'checks prove them'))),
    /the forward direction is drawn with "Tests", which its sentence no longer says/,
  );
  assert.throws(
    draw((m) => (m.stages.find((s) => s.n === '4').artefact = 'A review')),
    /the feedback loop is drawn from the sweep at stage 4 to stage 1, and the standard no longer says so/,
  );
  assert.throws(
    draw((m) => (m.statuses = m.statuses.filter((s) => s.status !== 'verified'))),
    /the status ladder is drawn with "verified", which is no longer a status/,
  );
});

// The poster (D-022): the whole standard on one sheet. Nothing on it is written but the
// panel headings, so these hold every line to the documents.

test('the poster carries every stage, rule, obligation, status, check and skill the standard holds', () => {
  const m = buildModel(ROOT);
  const page = renderPages(ROOT)[POSTER];
  const has = (text, what) => assert.ok(page.includes(text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')), `${what}: ${text}`);
  for (const s of m.stages) {
    has(`<b>${s.n}. ${s.stage}</b>`, 'stage');
    has(s.gate, 'gate');
    has(s.artefact, 'artefact');
  }
  for (const list of ['writing', 'guarantees', 'assistantRules', 'notDone']) {
    assert.ok(m[list].length >= 4, `${list} was read`);
    for (const r of m[list]) has(`<b>${r.title}</b>`, list);
  }
  assert.equal(m.obligations.length, 11);
  for (const o of m.obligations) has(`<code>${o.id}</code>${o.name}`, 'obligation');
  for (const s of m.statuses) has(s.meaning, 'status');
  for (const c of m.checks) has(`<li>${c.title}</li>`, 'check');
  for (const r of m.router) has(`<code>${r.skill}</code>`, 'skill');
  assert.ok(!/\{\{/.test(page), 'nothing is left unfilled');
});

test('a rule added to the standard appears on the poster, and a rule list that has gone fails the build', () => {
  const dir = copyOfRepo();
  try {
    const doc = 'docs/standard/02-writing-acceptance-criteria.md';
    edit(dir, doc, '- **One actor, in their language.**', '- **Name the till.** Every scenario says which till.\n- **One actor, in their language.**');
    assert.ok(renderPages(dir)[POSTER].includes('<b>Name the till</b><span>Every scenario says which till.</span>'));
    edit(dir, doc, '## Writing the clauses', '## Clauses');
    assert.throws(() => buildModel(dir), /02-writing-acceptance-criteria\.md: no line starting "## Writing the clauses"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a rule that loses its bold lead fails the build instead of printing half a rule', () => {
  const dir = copyOfRepo();
  try {
    edit(dir, 'docs/standard/04-playwright-journeys.md', '- **A clause cannot be skipped.**', '- A clause cannot be skipped.');
    assert.throws(() => buildModel(dir), /04-playwright-journeys\.md: a rule no longer opens with its bold lead/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a stage with no drawing fails the poster instead of leaving a blank', () => {
  const m = buildModel(ROOT);
  m.stages.push({ n: '8', stage: 'Retire', artefact: 'Nothing', gate: 'None' });
  m.tools['8'] = { skills: [], commands: [] };
  assert.throws(() => renderPoster(ROOT, m, ''), /stage 8 \(Retire\) is in the standard and the poster has no drawing for it/);
});

test('every page of the site links to every other page', () => {
  // Guards: a page added or renamed that a reader can reach but cannot leave, or cannot find.
  const pages = renderPages(ROOT);
  const file = (path) => path.split('/').pop();
  for (const [from, html] of Object.entries(pages)) {
    for (const to of Object.keys(pages)) {
      if (to === from) continue;
      const href = to === LANDING ? '(?:\\./|index\\.html)' : file(to).replace('.', '\\.');
      assert.match(html, new RegExp(`<a [^>]*href="${href}"`), `${file(from)} links to ${file(to)}`);
    }
  }
});

test('the poster lays the obligations in two columns only where each has room for its words', () => {
  // Guards: the obligations list going back to a fixed count of two columns. Between 1240px and
  // about 1500px wide the panel is too narrow for two, and a fixed count let "Idempotency" and
  // "Authorisation" run over the neighbouring column. This reads the rule's text, which is all a
  // suite without a browser can do: it proves the rule states a least column width, and it does
  // not prove how any browser lays the list out. That was read by eye at 1250, 1500 and 1720px.
  const rule = /\.obs \{([^}]*)\}/.exec(renderPages(ROOT)[POSTER]);
  assert.ok(rule, 'the poster has a rule for the obligations list');
  assert.match(rule[1], /columns:\s*\d+px\s+2\s*;/);
});
