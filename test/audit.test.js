import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { maskSource } from '../src/mask.js';
import { auditTestFile, auditProject, isTestFile, scorecard, blocking, CHECKS } from '../src/audit.js';
import { renderAudit } from '../src/audit-report.js';
import { loadSettings } from '../src/config.js';

// What these guard: the audit exists to find tests that report safety that does not exist,
// so it has the same duty itself. Each check is shown finding its pattern AND staying quiet
// on the nearest harmless thing, because a check that fires on everything is ignored within
// a week, and a check that fires on nothing passes its own suite.

const ids = (text) => auditTestFile(text, 'tests/x.spec.ts').map((f) => f.check);
const only = (text, check) => auditTestFile(text, 'tests/x.spec.ts').filter((f) => f.check === check);

test('masking blanks comments and string contents and keeps every position', () => {
  const src = "const a = 'if (x) expect(1)'; // expect(true)\nconst b = `t ${a ? 'y' : \"n\"} /* no */`;\n";
  const { masked, comments, strings } = maskSource(src);

  // Catches: a shifted position, which would put every finding on the wrong line.
  assert.equal(masked.length, src.length);
  assert.equal(masked.split('\n').length, src.split('\n').length);
  // Catches: a pattern matching inside a string or a comment.
  assert.ok(!masked.includes('expect'));
  assert.equal(comments.length, 1);
  assert.equal(strings[0].text, 'if (x) expect(1)');
  // Catches: code inside a template interpolation being blanked with the template.
  assert.ok(masked.includes('a ?'));
});

test('a regular expression holding a quote does not swallow the code after it', () => {
  const src = "const re = /it's/;\nawait page.waitForTimeout(500);\n";
  // Catches: the quote opening a string that runs to the end of the line and beyond.
  assert.deepEqual(ids(src), ['fixed-sleep']);
});

test('a pause is found in the runner form and the hand-written form, on its own line', () => {
  const src = [
    'await page.click();',
    'await page.waitForTimeout(300);',
    'await new Promise((resolve) => setTimeout(resolve, 250));',
    'await new Promise<void>((done) => { setTimeout(done, 400); });',
  ].join('\n');
  const found = only(src, 'fixed-sleep');
  assert.deepEqual(found.map((f) => f.line), [2, 3, 4]);
});

test('a zero delay and a pause named in a comment are not pauses', () => {
  const src = [
    '// we used to call waitForTimeout(500) here',
    'await new Promise((resolve) => setTimeout(resolve, 0));',
    'await new Promise((resolve) => setTimeout(resolve));',
    "const label = 'waitForTimeout(1)';",
  ].join('\n');
  // Catches: flagging the event-loop yield every unit test of an async component uses.
  assert.deepEqual(ids(src), []);
});

test('an assertion behind a condition that reads the running software is the banned form', () => {
  const src = [
    'if (await banner.isVisible()) {',
    '  await expect(banner).toHaveText("Saved");',
    '}',
  ].join('\n');
  const [f] = only(src, 'conditional-assertion');
  assert.equal(f.line, 1);
  assert.equal(f.endLine, 3);
});

test('an assertion in an else, and one with no braces, are both seen', () => {
  assert.deepEqual(ids('if (await a.count()) { await a.click(); } else { expect(b).toBe(1); }'), [
    'conditional-assertion',
  ]);
  assert.deepEqual(ids('if (await a.isVisible()) expect(a).toBeTruthy();'), ['conditional-assertion']);
});

test('a branch that only arranges state is not a finding', () => {
  const src = [
    'if (await dialog.isVisible()) {',
    '  await dialog.getByRole("button", { name: "Close" }).click();',
    '}',
    'await expect(page.getByRole("heading")).toHaveText("Till");',
  ].join('\n');
  // Catches: failing every test that adapts its setup and then asserts one outcome.
  assert.deepEqual(ids(src), []);
});

test('a branch on a value the test already holds is a question, not the banned form', () => {
  const src = 'for (const c of cases) {\n  if (c.allowed) {\n    expect(run(c)).toBe(true);\n  }\n}';
  // Catches: a table of cases failing --strict. It is asked about, because a case that
  // takes the other branch may assert nothing.
  assert.deepEqual(ids(src), ['assertion-in-branch']);
});

test('nested conditions report once, at the outermost', () => {
  const src = 'if (await a.isVisible()) {\n  if (b) {\n    expect(c).toBe(1);\n  }\n}';
  assert.equal(auditTestFile(src, 'tests/x.spec.ts').length, 1);
});

const JOURNEY = (bodies) =>
  [
    '// Proved red by removing the guard: failed on the "still open" assertion.',
    "journey('LOCK-001', { useCase: 'u', context: 'c' }, {",
    "  'Given the register is locked': async ({ page }) => { await lock(page); },",
    "  'When the cashier enters their PIN': async ({ page }) => { await pin(page); },",
    `  'Then they are returned to the till': async ({ page }) => { ${bodies.then} },`,
    `  'And the same shift is still open': async ({ page }) => { ${bodies.and} },`,
    '});',
  ].join('\n');

test('an outcome clause with no assertion is found and named by its clause', () => {
  const src = JOURNEY({ then: 'await expect(till(page)).toBeVisible();', and: 'await page.reload();' });
  const [f] = only(src, 'clause-without-assertion');
  assert.equal(f.clause, 'And the same shift is still open');
  assert.equal(f.line, 6);
  assert.equal(only(src, 'clause-without-assertion').length, 1);
});

test('a Given or a When needs no assertion, and a wait on a named condition counts as one', () => {
  const src = JOURNEY({
    then: 'await page.waitForURL(/till/);',
    and: 'expect(await shift(page)).toBe(before);',
  });
  // Catches: asking every arranging clause to assert, and refusing a body whose wait on the
  // outcome is what fails when the outcome never comes.
  assert.deepEqual(only(src, 'clause-without-assertion'), []);
});

test('a timed pause in an outcome clause does not count as its assertion', () => {
  const src = JOURNEY({ then: 'await page.waitForTimeout(500);', and: 'expect(1).toBe(1);' });
  assert.equal(only(src, 'clause-without-assertion')[0].clause, 'Then they are returned to the till');
});

test('a clause after a second When is judged by the Then that follows it', () => {
  const src = [
    '// Proved red by ...',
    "journey('A-1', brief, {",
    "  'Then the total is shown': async () => { expect(a).toBe(1); },",
    "  'When the cashier voids the line': async () => { await voidLine(); },",
    "  'And confirms': async () => { await confirm(); },",
    "  'Then the total is zero': async () => { expect(b).toBe(0); },",
    '});',
  ].join('\n');
  // Catches: "And confirms" being read as an outcome because a Then came earlier.
  assert.deepEqual(only(src, 'clause-without-assertion'), []);
});

test('a journey file with no failure record is found; the definition of journey is not a journey', () => {
  const journeyOnly = JOURNEY({ then: 'expect(a).toBe(1);', and: 'expect(b).toBe(1);' })
    .split('\n')
    .slice(1)
    .join('\n');
  assert.deepEqual(ids(journeyOnly), ['no-failure-record']);
  assert.deepEqual(ids('export function journey(key, brief, steps) { test(key, () => {}); }'), []);
});

const ONE = (id, record) =>
  [
    ...(record ? [record] : []),
    `journey('${id}', brief, {`,
    "  'When the cashier voids the line': async () => { await voidLine(); },",
    "  'Then the total is zero': async () => { expect(total).toBe(0); },",
    '});',
    '',
  ].join('\n');
const RECORD = '// Proved red by removing the recalculation in the void handler: failed on the total.';

test('the failure record is asked of each journey, directly above it', () => {
  // Guards: one record at the top of a file admitting every journey added beneath it.
  const two = ONE('A-1', RECORD) + ONE('A-2');
  const found = only(two, 'no-failure-record');
  assert.equal(found.length, 1);
  assert.match(found[0].excerpt, /A-2/);

  // A statement between the record and the journey means the record is not this journey's.
  assert.equal(only(RECORD + "\nimport { x } from './x';\n" + ONE('A-1'), 'no-failure-record').length, 1);
  // Its own await, a blank line and a second comment do not separate them.
  assert.equal(only(RECORD + '\n// Seeded through the API.\n\nawait ' + ONE('A-1'), 'no-failure-record').length, 0);
});

test('a record that does not say what was broken is not a record', () => {
  // Guards: a tick in a box. Only a named mutation can be replayed by a reviewer.
  for (const bare of ['// Proved red', '// Proved red by ...', '// Proved red: yes', '// proved able to fail.']) {
    assert.equal(only(ONE('A-1', bare), 'no-failure-record').length, 1, bare);
  }
  const block = '/**\n * PROVED ABLE TO FAIL. Removing the same-shift guard turns this red\n * on the shift assertion.\n */';
  assert.equal(only(ONE('A-1', block), 'no-failure-record').length, 0);
  const wrapped = '// Proved red by\n// removing the guard in the unlock handler.';
  assert.equal(only(ONE('A-1', wrapped), 'no-failure-record').length, 0);
});

test('casts past the type, mocks and constant assertions are found', () => {
  const src = [
    'const page = el as unknown as { handleSave(): void };',
    'const x = y as any;',
    "vi.mock('../store');",
    'expect(true).toBe(true);',
    'const fine = z as Product;',
  ].join('\n');
  assert.deepEqual(ids(src), ['cast-past-type', 'cast-past-type', 'mock-in-test', 'tautology']);
});

test('code run in the page and an event sent by hand are each a question', () => {
  // Guards: a helper that sends a control's own event while the control is disabled or
  // busy, and a journey that calls a handler through the page; neither is a cast or a click.
  const src = [
    "await page.evaluate(() => document.querySelector('x-page').handleSave());",
    "await page.locator('x-bar').evaluate((el) => el.save());",
    "await page.$eval('x-bar', (el) => el.open());",
    "bar.dispatchEvent(new CustomEvent('action', { detail: { id: 'retire' } }));",
    "await bar.getByRole('button', { name: 'Retire' }).click();",
    'const evaluate = score(x);',
  ].join('\n');
  assert.deepEqual(ids(src), ['call-past-interface', 'call-past-interface', 'call-past-interface', 'dispatched-event']);
  for (const id of ['call-past-interface', 'dispatched-event']) assert.equal(CHECKS.find((c) => c.id === id).kind, 'question');
  // A stated reason is carried, so a deliberate one is read once and not asked again.
  const stated = "// audit: dispatched-event - the test environment has no keyboard; this is how it types\ninput.dispatchEvent(new Event('input'));";
  assert.match(only(stated, 'dispatched-event')[0].reason, /no keyboard/);
});

test('an assertion on any written constant is a tautology, and one on a value is not', () => {
  // Guards: a check that knew only true and false let `expect(1).toBe(1)` through.
  assert.equal(only('expect(1).toBe(1);\nexpect( -2.5 ).toBeLessThan(0);', 'tautology').length, 2);
  assert.equal(only('expect(null).toBeNull();\nexpect(undefined).toBeUndefined();', 'tautology').length, 2);
  assert.deepEqual(ids('expect(count).toBe(1);\nexpect(rows.length).toBe(2);\nexpect(nullable).toBeNull();'), []);
  assert.deepEqual(ids('expect(1 + offset).toBe(2);'), []);
});

test('a reason on the line above is carried on the finding, and only for its own check', () => {
  const src = [
    '// audit: fixed-sleep - leaves room for a late resize to show',
    'await page.waitForTimeout(300);',
    '// audit: cast-past-type - wrong check named',
    'await page.waitForTimeout(300);',
    'await page.waitForTimeout(300);',
  ].join('\n');
  const found = only(src, 'fixed-sleep');
  assert.equal(found[0].reason, 'leaves room for a late resize to show');
  // Catches: any comment naming any check excusing the line, and a reason leaking down to
  // the next occurrence.
  assert.equal(found[1].reason, null);
  assert.equal(found[2].reason, null);
});

test('a reason with nothing after the dash is not a reason', () => {
  const src = '// audit: fixed-sleep - \nawait page.waitForTimeout(300);';
  assert.equal(only(src, 'fixed-sleep')[0].reason, null);
});

test('test code is found by name and by directory; generated and declaration files are not', () => {
  assert.ok(isTestFile('src/pages/till.spec.ts'));
  assert.ok(isTestFile('tests/e2e/support/helpers.ts'));
  assert.ok(isTestFile('test/parse.test.js'));
  assert.ok(!isTestFile('src/pages/till.ts'));
  assert.ok(!isTestFile('tests/e2e/support/scenarios.generated.ts'));
  assert.ok(!isTestFile('tests/types.d.ts'));
  assert.ok(!isTestFile('tests/notes.md'));
});

// A real repository, because "what did this change add" is a question about git and a
// stub of git would prove the stub.
async function repo(files) {
  const dir = await mkdtemp(join(tmpdir(), 'criteria-audit-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
      cwd: dir,
      stdio: 'pipe',
    });
  const write = async (name, body) => {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), body, 'utf8');
  };
  git('init', '-q', '-b', 'main');
  for (const [name, body] of Object.entries(files)) await write(name, body);
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  git('switch', '-q', '-c', 'work');
  return { dir, git, write };
}

const OLD_SLEEP = "test('a', async () => {\n  await page.waitForTimeout(100);\n  expect(a).toBe(1);\n});\n";

test('only what the change added is marked added; what was there is counted and never fails', async () => {
  const { dir, git, write } = await repo({ 'tests/old.spec.ts': OLD_SLEEP });
  await write('tests/old.spec.ts', OLD_SLEEP + "test('b', async () => {\n  await page.waitForTimeout(200);\n});\n");
  git('commit', '-qam', 'more');
  // Uncommitted and untracked on purpose: the audit is run before the commit exists.
  await write('tests/new.spec.ts', 'expect(true).toBe(true);\n');

  const result = await auditProject(dir, { since: 'main' });
  const sleeps = result.findings.filter((f) => f.check === 'fixed-sleep');
  assert.deepEqual(sleeps.map((f) => [f.line, f.added]), [[2, false], [6, true]]);
  // Catches: an existing pause failing the change that happened to touch its file.
  assert.deepEqual(blocking(result.findings).map((f) => `${f.file}:${f.line}`), [
    'tests/new.spec.ts:1',
    'tests/old.spec.ts:6',
  ]);

  const card = scorecard(result.findings).find((r) => r.check === 'fixed-sleep');
  assert.deepEqual([card.total, card.added, card.addedUnstated], [2, 1, 1]);
  await rm(dir, { recursive: true, force: true });
});

test('a stated reason stops an added finding from blocking; a question never blocks', async () => {
  const { dir, write } = await repo({ 'tests/a.spec.ts': 'expect(a).toBe(1);\n' });
  await write(
    'tests/a.spec.ts',
    [
      'expect(a).toBe(1);',
      '// audit: fixed-sleep - nothing may redraw in this window',
      'await page.waitForTimeout(300);',
      'const p = el as unknown as { save(): void };',
      '',
    ].join('\n')
  );
  const result = await auditProject(dir, { since: 'main' });
  assert.equal(result.findings.filter((f) => f.added).length, 2);
  assert.deepEqual(blocking(result.findings), []);
  await rm(dir, { recursive: true, force: true });
});

test('a journey added without its record blocks, even in a file that already holds one', async () => {
  const { dir, write } = await repo({ 'tests/a.spec.ts': ONE('A-1', RECORD) });
  await write('tests/a.spec.ts', ONE('A-1', RECORD) + ONE('A-2'));
  let result = await auditProject(dir, { since: 'main' });
  assert.deepEqual(blocking(result.findings).map((f) => [f.check, f.line]), [['no-failure-record', 6]]);

  await write('tests/a.spec.ts', ONE('A-1', RECORD) + ONE('A-2', RECORD));
  result = await auditProject(dir, { since: 'main' });
  assert.deepEqual(result.findings.filter((f) => f.added), []);
});

test('an old journey with no record is counted and does not block when its body changes', async () => {
  // Guards: the rule reaching back into a suite written before it and failing unrelated work.
  const { dir, write } = await repo({ 'tests/a.spec.ts': ONE('A-1') });
  await write('tests/a.spec.ts', ONE('A-1').replace('toBe(0)', 'toBe(1)'));
  const result = await auditProject(dir, { since: 'main' });
  assert.deepEqual(result.findings.map((f) => [f.check, f.added]), [['no-failure-record', false]]);
});

test('a journey changed under an unchanged record is a question; changed with it, or untouched, is not', async () => {
  const base = ONE('A-1', RECORD) + ONE('A-2', RECORD);
  const { dir, write } = await repo({ 'tests/a.spec.ts': base });
  const stale = async () =>
    (await auditProject(dir, { since: 'main' })).findings.filter((f) => f.check === 'failure-record-unchanged');

  assert.deepEqual(await stale(), [], 'nothing changed');

  await write('tests/a.spec.ts', base.replace("expect(total).toBe(0); },\n});\n//", "expect(total).toBe(1); },\n});\n//"));
  let found = await stale();
  assert.deepEqual(found.map((f) => [f.line, f.added]), [[2, true]], 'only the journey that changed');
  assert.deepEqual(blocking(found), [], 'a question never blocks');

  await write(
    'tests/a.spec.ts',
    base
      .replace("expect(total).toBe(0); },\n});\n//", "expect(total).toBe(1); },\n});\n//")
      .replace('removing the recalculation', 'zeroing the recalculation'),
  );
  found = await stale();
  assert.deepEqual(found, [], 'the record was rewritten with the journey');

  // With no base there is no change to ask about, so it is not counted in a tree either.
  assert.deepEqual((await auditProject(dir)).findings, []);
});

test('a large file the change grew is a question; a large file left alone, or shrunk, is not', async () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n';
  const { dir, write } = await repo({
    'src/grown.ts': lines(30),
    'src/untouched.ts': lines(30),
    'src/shrunk.ts': lines(30),
    'src/small.ts': lines(3),
  });
  await write('src/grown.ts', lines(34));
  await write('src/shrunk.ts', lines(25));
  await write('src/small.ts', lines(6));

  const result = await auditProject(dir, { since: 'main', largeFile: 20 });
  const grown = result.findings.filter((f) => f.check === 'large-file-growth');
  assert.deepEqual(grown.map((f) => f.file), ['src/grown.ts']);
  assert.match(grown[0].excerpt, /4 more than before/);
  // Catches: file size becoming a gate. It is put to the reviewer and nothing more.
  assert.deepEqual(blocking(result.findings), []);
  await rm(dir, { recursive: true, force: true });
});

test('a base that cannot be compared against is refused, not read as a clean change', async () => {
  const { dir } = await repo({ 'tests/a.spec.ts': OLD_SLEEP });
  await assert.rejects(() => auditProject(dir, { since: 'no-such-ref' }), /cannot compare against "no-such-ref"/);
  await rm(dir, { recursive: true, force: true });
});

test('without a base nothing is marked added and nothing can block', async () => {
  const { dir } = await repo({ 'tests/a.spec.ts': OLD_SLEEP });
  const result = await auditProject(dir);
  assert.deepEqual(result.findings.map((f) => f.added), [null]);
  assert.deepEqual(blocking(result.findings), []);
  await rm(dir, { recursive: true, force: true });
});

test('the report puts the question beside the added line and says what a clean result does not mean', async () => {
  const { dir, write } = await repo({ 'tests/a.spec.ts': OLD_SLEEP });
  await write('tests/a.spec.ts', OLD_SLEEP + 'await page.waitForTimeout(900);\n');
  const text = renderAudit(await auditProject(dir, { since: 'main' }), 'shop');

  assert.match(text, /tests\/a\.spec\.ts:5 {2}await page\.waitForTimeout\(900\);/);
  assert.match(text, /What is this waiting for\?/);
  // Catches: the existing pause on line 2 being listed as if this change wrote it.
  assert.doesNotMatch(text, /a\.spec\.ts:2/);
  assert.match(text, /\s2 {2}fixed-sleep/);
  assert.match(text, /never\s+means the tests are adequate/);
  await rm(dir, { recursive: true, force: true });
});

test('every check states a question, and is either a rule or a question', () => {
  for (const c of CHECKS) {
    assert.ok(c.question.length > 20, c.id);
    assert.ok(['rule', 'question'].includes(c.kind), c.id);
  }
});

test('the large-file threshold is a project setting, and a bad one is refused by name', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'criteria-audit-cfg-'));
  assert.equal((await loadSettings(dir)).audit.largeFile, null);

  await writeFile(join(dir, 'criteria.json'), JSON.stringify({ audit: { largeFile: 900 } }));
  assert.equal((await loadSettings(dir)).audit.largeFile, 900);

  await writeFile(join(dir, 'criteria.json'), JSON.stringify({ audit: { largeFile: 'big' } }));
  await assert.rejects(() => loadSettings(dir), /audit\.largeFile/);

  // Catches: a check being switched off from a settings file. Only the threshold is settable.
  await writeFile(join(dir, 'criteria.json'), JSON.stringify({ audit: { ignore: ['fixed-sleep'] } }));
  await assert.rejects(() => loadSettings(dir), /takes only "largeFile", not ignore/);

  // Catches: one developer's machine asking fewer questions than the build.
  await writeFile(join(dir, 'criteria.json'), '{}');
  await writeFile(join(dir, 'criteria.local.json'), JSON.stringify({ audit: { largeFile: 5000 } }));
  await assert.rejects(() => loadSettings(dir), /"audit" is not settable here/);
  await rm(dir, { recursive: true, force: true });
});
