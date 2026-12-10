// Reading test code for the ways a test stops being able to fail.
//
// WHY THIS EXISTS. Generating the clauses into the journeys makes a skipped, reworded or
// invented clause a compile error. It says nothing about what a clause's body does. A body
// can hold no assertion, assert only inside a condition that is false, sleep where it should
// wait, or reach past the type system to call something no person could press. Each of those
// leaves a test that is green and proves less than its name says, and none of them is visible
// to the compiler. See docs/standard/04-playwright-journeys.md section 11 and decisions D-017.
//
// WHAT IT IS NOT. It is not a linter and holds no opinion on style. Every check here names a
// way a test reports safety that does not exist, or a place where a reviewer should ask a
// question. It reads text, not types, so it finds CANDIDATES: a finding is a question with a
// file and a line, and the answer belongs to a person.
//
// IT NEVER BLOCKS BY DEFAULT. An existing suite holds hundreds of these on the day a team
// starts looking, and a check that fails everything on day one is a check that gets switched
// off. So the whole tree is only ever counted. What a change ADDS is listed, and only
// `--strict` makes an added, unexplained instance of something the standard bans outright
// fail. A stated reason beside the line is the way through, because some of these are
// right in context and only the author knows which.
//
// NO PARSER DEPENDENCY, on purpose: this package has none and is run from anywhere. The
// source is masked (see mask.js) so that a pattern never matches inside a string or a
// comment, and brackets can be matched by counting.

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { toPosixPath } from './scan.js';
import { maskSource, lineStarts, lineAt, closeOf, skipSpace } from './mask.js';

const run = promisify(execFile);

/**
 * The checks, in the order they are reported.
 *
 * `kind` is the whole severity model. A `rule` is something the standard already bans in
 * its own words; an added instance with no stated reason fails `--strict`. A `question` is
 * a place where the pattern is often harmless and sometimes the whole problem, so it is put
 * to the reviewer and never fails anything.
 */
export const CHECKS = [
  {
    id: 'clause-without-assertion',
    kind: 'rule',
    title: 'An outcome clause whose body asserts nothing',
    question:
      'This Then (or the And after it) has no assertion in its body, so the journey passes whatever the software did. ' +
      'Assert the outcome the clause names. If a helper asserts it, name the helper in the reason.',
  },
  {
    id: 'conditional-assertion',
    kind: 'rule',
    title: 'An assertion that only runs when the software is in one state',
    question:
      'The condition reads the running software, and the assertion inside the branch does not run when it is false, so the test passes when the thing it checks is absent. ' +
      'Assert the one outcome expected. If the state is genuinely optional, that is two scenarios.',
  },
  {
    id: 'fixed-sleep',
    kind: 'rule',
    title: 'A fixed pause',
    question:
      'What is this waiting for? Wait on that condition. ' +
      'If the pause leaves room for something that must NOT happen, the reason says what.',
  },
  {
    id: 'tautology',
    kind: 'rule',
    title: 'An assertion on a constant',
    question: 'This cannot fail. Assert something the software produced.',
  },
  {
    id: 'no-failure-record',
    kind: 'rule',
    title: 'A journey with no record of having been seen to fail',
    question:
      'No "Proved red by <what was broken>" comment directly above this journey. Break the behaviour it guards, watch it fail on its own assertion, restore, and record the mutation above the journey. ' +
      'A record that does not say what was broken cannot be replayed, and does not count.',
  },
  {
    id: 'cast-past-type',
    kind: 'question',
    title: 'A cast that switches the type system off',
    question:
      'What does this cast reach? If it calls or reads something a person could not press or see, drive the control instead: ' +
      'a test that calls the handler passes when the control is no longer wired to it. If it only shapes a fixture, say so.',
  },
  {
    id: 'assertion-in-branch',
    kind: 'question',
    title: 'An assertion inside a branch on a value the test holds',
    question:
      'Which cases reach this assertion, and does every case assert something? ' +
      'A case that takes the other branch and asserts nothing is a test that cannot fail for that case.',
  },
  {
    id: 'mock-in-test',
    kind: 'question',
    title: 'A module replaced with a mock',
    question:
      'Is the mocked module in the path this test is meant to prove? A test that mocks what it is testing proves the mock. ' +
      'Mock only what cannot run locally, and say why.',
  },
  {
    id: 'failure-record-unchanged',
    kind: 'question',
    // Exists only against a base: it is a property of a change, never of a tree.
    ofChange: true,
    title: 'A journey that changed under a failure record that did not',
    question:
      'Does the recorded mutation still turn this journey red after the change? Break it again and update the record, or say why the old proof still covers what changed.',
  },
  {
    id: 'large-file-growth',
    kind: 'question',
    ofChange: true,
    title: 'A large file that this change made larger',
    question:
      'Name what in this file could move out with this change, or say why it belongs together.',
  },
];

const BY_ID = new Map(CHECKS.map((c) => [c.id, c]));

/** What counts as an assertion when asking whether a branch holds one. */
const ASSERTION = /\bexpect\w*\s*[.(<]|\bassert\w*\s*[.(]/;

/**
 * What lets an outcome clause's body fail. Wider than ASSERTION by one thing: a wait on a
 * named condition (a URL, a selector, a response) fails when the condition never comes, so
 * a body that only waits for the outcome does prove it. A timed pause is not such a wait.
 */
const CAN_FAIL = new RegExp(`${ASSERTION.source}|\\bwaitFor(?!Timeout\\b)\\w*\\s*\\(`);

/** A stated reason: `audit: <check id> - <why>`, in a comment beside what it explains. */
const REASON = /audit:\s*([a-z-]+)\s+-\s+(\S.*)/i;

/** The record section 6 of the journeys standard asks for, in either of its two spellings. */
const FAILURE_RECORD = /proved\s+(?:red|able\s+to\s+fail)\b([\s\S]*)/i;

/**
 * Whether a comment holds a failure record that says what was broken.
 *
 * A bare "Proved red" is a tick in a box. The words after it are the mutation, which is what
 * lets a reviewer break the same thing and watch the journey fail, so at least two words of
 * substance must follow.
 */
function namesMutation(comment) {
  const m = FAILURE_RECORD.exec(comment.replace(/^\s*\*+\s?/gm, ''));
  if (!m) return false;
  const said = m[1].replace(/^[\s:.,-]*(?:by\b)?/i, '');
  return (said.match(/[A-Za-z]{3,}/g) ?? []).length >= 2;
}

// ---------------------------------------------------------------------------------------
// One test file

/**
 * Every finding in one test file.
 *
 * Each finding carries the line it starts on and the line it ends on. The range is what
 * "did this change add it" is asked of, and where a stated reason is looked for: on the
 * line directly above, or anywhere inside.
 */
export function auditTestFile(text, file) {
  const { masked, comments, strings } = maskSource(text);
  const starts = lineStarts(text);
  const lines = text.split('\n');
  const findings = [];

  const reasons = [];
  for (const c of comments) {
    for (const [offset, row] of c.text.split('\n').entries()) {
      const m = REASON.exec(row);
      if (!m) continue;
      reasons.push({
        check: m[1].toLowerCase(),
        reason: m[2].replace(/\*\/\s*$/, '').trim(),
        line: lineAt(starts, c.start) + offset,
      });
    }
  }
  const reasonFor = (check, from, to) =>
    reasons.find((r) => r.check === check && r.line >= from - 1 && r.line <= to)?.reason ?? null;

  const add = (check, from, to, extra = {}) => {
    const line = lineAt(starts, from);
    const endLine = lineAt(starts, to);
    findings.push({
      check,
      file,
      line,
      endLine,
      excerpt: (lines[line - 1] ?? '').trim().slice(0, 140),
      reason: reasonFor(check, line, endLine),
      ...extra,
    });
  };

  const each = (re, fn) => {
    for (const m of masked.matchAll(re)) fn(m);
  };

  // A cast through `unknown`, or to `any`, is the one way to call or read what the type
  // says is not there. Often it only shapes a partial fixture; sometimes it is a test
  // calling a private handler in place of pressing the control wired to it, which is the
  // case that hides a disconnected control. Text cannot tell the two apart, so: a question.
  each(/\bas\s+unknown\s+as\b|\bas\s+any\b/g, (m) => add('cast-past-type', m.index, m.index));

  each(/\b(?:vi|jest)\.(?:mock|doMock)\s*\(/g, (m) => add('mock-in-test', m.index, m.index));

  // The value under test is a constant the test wrote, so the matcher compares the test
  // with itself. A bare name is not matched: `expect(count)` may hold anything. A string
  // constant is not matched either, since string contents are blanked before this runs.
  each(/\bexpect\s*\(\s*(?:true|false|null|undefined|-?\d[\d_.]*)\s*\)/g, (m) =>
    add('tautology', m.index, m.index),
  );

  // A pause by the test runner, and the same pause written by hand in the page or the
  // test. The hand-written form is the one a search for the runner's own call misses.
  // A zero delay is left alone: `setTimeout(resolve, 0)` hands control to the event loop
  // once so queued work runs, and it waits for no length of time.
  const zeroDelay = (open) => {
    const close = closeOf(masked, open);
    return close !== -1 && /(?:^|,)\s*0?\s*$/.test(masked.slice(open + 1, close).replace(/^[^,]*/, ''));
  };
  each(/\bwaitForTimeout\s*\(/g, (m) => add('fixed-sleep', m.index, m.index));
  each(/\bnew\s+Promise\b[^;{]*?=>\s*\{?\s*setTimeout\s*\(/g, (m) => {
    if (!zeroDelay(m.index + m[0].length - 1)) add('fixed-sleep', m.index, m.index + m[0].length);
  });

  // `if (...) { ... expect(...) ... }`, with or without braces, and its plain `else`.
  // A branch that only arranges state is not a finding: the test still asserts one thing
  // afterwards. Only an assertion INSIDE a branch can be skipped by the condition.
  let coveredTo = -1;
  each(/\bif\s*\(/g, (m) => {
    // Inside a branch already reported: one finding per outermost condition is enough.
    if (m.index < coveredTo) return;
    const open = m.index + m[0].length - 1;
    const close = closeOf(masked, open);
    if (close === -1) return;
    const branch = (from) => {
      const at = skipSpace(masked, from);
      if (masked[at] === '{') {
        const end = closeOf(masked, at);
        return end === -1 ? null : { start: at, end };
      }
      const semi = masked.indexOf(';', at);
      return semi === -1 ? null : { start: at, end: semi };
    };
    const then = branch(close + 1);
    if (!then) return;
    const branches = [then];
    const after = skipSpace(masked, then.end + 1);
    if (/^else\b/.test(masked.slice(after, after + 5))) {
      const next = skipSpace(masked, after + 4);
      // `else if` is reached by this same loop as its own condition.
      if (!/^if\b/.test(masked.slice(next, next + 3))) {
        const otherwise = branch(next);
        if (otherwise) branches.push(otherwise);
      }
    }
    if (!branches.some((b) => ASSERTION.test(masked.slice(b.start, b.end + 1)))) return;
    const end = branches[branches.length - 1].end;
    coveredTo = end;
    // A condition that awaits is reading the running software to decide whether to assert,
    // which is the banned form. A condition on a value the test already holds (a loop
    // counter, a row of a table of cases) is usually one test written for several cases;
    // it can still hide a case that never asserts, so it is asked about and never failed.
    const readsLiveState = /\bawait\b/.test(masked.slice(open, close));
    add(readsLiveState ? 'conditional-assertion' : 'assertion-in-branch', m.index, end);
  });

  // journey('<ID>', brief, { '<clause>': body, ... }). The clause keys are the scenario's
  // own Given / When / Then wording, so which bodies must assert can be read from the keys:
  // a Then, and every And or But after it until the next Given or When.
  each(/\bjourney\s*(?:<[^>(]*>)?\s*\(/g, (m) => {
    // The binding's own definition (`function journey(`) is not a journey.
    if (/\bfunction\s+$/.test(masked.slice(Math.max(0, m.index - 16), m.index))) return;
    const open = m.index + m[0].length - 1;
    const close = closeOf(masked, open);
    if (close === -1) return;

    // The last top-level object argument is the clause map.
    let object = null;
    for (let k = open + 1; k < close; k++) {
      const c = masked[k];
      if (c === '(' || c === '[' || c === '{') {
        const end = closeOf(masked, k);
        if (end === -1) return;
        if (c === '{') object = { start: k, end };
        k = end;
      }
    }
    if (!object) return;

    const keys = [];
    for (let k = object.start + 1; k < object.end; k++) {
      const c = masked[k];
      if (c === '(' || c === '[' || c === '{') {
        const end = closeOf(masked, k);
        if (end === -1) return;
        k = end;
        continue;
      }
      if (c !== "'" && c !== '"') continue;
      const s = strings.find((x) => x.start === k);
      if (!s) continue;
      if (masked[skipSpace(masked, s.end + 1)] === ':' && /^(?:Given|When|Then|And|But)\b/.test(s.text)) {
        keys.push(s);
      }
      k = s.end;
    }
    // Not the clause-keyed shape (a project's own helper of the same name): nothing to say.
    if (!keys.length) return;

    // The record belongs to one journey, so it is looked for in one place: the comments
    // directly above the call, with nothing but space (or the call's own `await`) between.
    // A record at the top of the file proves something about the journey written with it
    // and nothing about one added later.
    const above = [];
    let edge = m.index;
    for (let c = comments.length - 1; c >= 0; c--) {
      const comment = comments[c];
      if (comment.end > edge) continue;
      const gap = masked.slice(comment.end, edge);
      if (!(above.length ? /^\s*$/ : /^\s*(?:(?:await|void)\s+)?$/).test(gap)) break;
      above.unshift(comment);
      edge = comment.start;
    }
    if (namesMutation(above.map((c) => c.text).join('\n'))) {
      // Kept only when a change touched the journey and left these lines alone.
      const recordLines = [];
      for (let l = lineAt(starts, above[0].start); l <= lineAt(starts, above.at(-1).end); l++) recordLines.push(l);
      add('failure-record-unchanged', m.index, close, { recordLines });
    } else {
      add('no-failure-record', m.index, m.index);
    }

    let outcome = false;
    keys.forEach((key, index) => {
      if (/^(?:Given|When)\b/.test(key.text)) outcome = false;
      else if (/^Then\b/.test(key.text)) outcome = true;
      if (!outcome) return;
      const bodyEnd = index + 1 < keys.length ? keys[index + 1].start - 1 : object.end;
      if (CAN_FAIL.test(masked.slice(key.end + 1, bodyEnd))) return;
      add('clause-without-assertion', key.start, bodyEnd - 1, { clause: key.text });
    });
  });

  return findings.sort((a, b) => a.line - b.line);
}

// ---------------------------------------------------------------------------------------
// Which files

const SCRIPT = /\.[cm]?[jt]sx?$/;
const TEST_NAME = /\.(?:spec|test)\.[cm]?[jt]sx?$/;
const TEST_DIRS = new Set(['test', 'tests', 'e2e', 'journeys', '__tests__', 'spec', 'specs']);

/** Source a line count means something for. Not data, not markup, not lock files. */
const SOURCE = /\.(?:[cm]?[jt]sx?|cs|go|py|rb|java|kt|swift|rs|php|vue|svelte)$/;

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'bin',
  'obj',
  'coverage',
  'test-results',
  'playwright-report',
  'vendor',
]);

function isGenerated(path) {
  return /\.generated\.|\.g\.[a-z]+$|\.d\.[cm]?ts$|\.min\.js$/.test(path);
}

/**
 * Whether a repo-relative path is test code this audit reads.
 *
 * By convention, like finding the acceptance documents: a test-named file anywhere, or a
 * script under a directory named for tests. Support code under such a directory counts,
 * because a shared helper is where a sleep or a cast is written once and used fifty times.
 */
export function isTestFile(path) {
  if (!SCRIPT.test(path) || isGenerated(path)) return false;
  if (TEST_NAME.test(path)) return true;
  return path.split('/').slice(0, -1).some((part) => TEST_DIRS.has(part));
}

async function* walk(dir, depth = 0) {
  if (depth > 14) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) yield* walk(full, depth + 1);
    } else if (e.isFile()) yield full;
  }
}

// ---------------------------------------------------------------------------------------
// What a change added

/**
 * The lines a working tree has added since it left `base`, by file.
 *
 * Measured from the merge base to the WORKING TREE, not to the last commit: the question
 * is asked while the work is still uncommitted, and work that has not been committed yet
 * is exactly what a review is about to read. Untracked files count as added whole.
 *
 * Returns null when the diff cannot be taken, so the caller says so. Reporting "nothing
 * added" for a ref that does not exist would read as a clean change.
 */
export async function addedSince(root, base) {
  const git = async (...args) =>
    (await run('git', ['-c', 'core.quotePath=false', ...args], { cwd: root, maxBuffer: 256 * 1024 * 1024 }))
      .stdout;
  try {
    const from = (await git('merge-base', base, 'HEAD')).trim();
    const added = new Map();
    const net = new Map();

    let current = null;
    for (const row of (await git('diff', '-U0', '--no-color', '--no-ext-diff', '--no-renames', '--relative', from)).split('\n')) {
      if (row.startsWith('+++ ')) {
        current = row === '+++ /dev/null' ? null : toPosixPath(row.slice(6));
        if (current) added.set(current, new Set());
        continue;
      }
      const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(row);
      if (!hunk || !current) continue;
      const first = Number(hunk[1]);
      const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
      for (let k = 0; k < count; k++) added.get(current).add(first + k);
    }

    for (const row of (await git('diff', '--numstat', '--no-renames', '--relative', from)).split('\n')) {
      const m = /^(\d+)\t(\d+)\t(.+)$/.exec(row);
      if (m) net.set(toPosixPath(m[3]), Number(m[1]) - Number(m[2]));
    }

    for (const path of (await git('ls-files', '--others', '--exclude-standard')).split('\n')) {
      if (!path) continue;
      added.set(toPosixPath(path), 'all');
      net.set(toPosixPath(path), null);
    }
    return { from, added, net };
  } catch {
    return null;
  }
}

function touches(added, finding) {
  const lines = added.get(finding.file);
  if (!lines) return false;
  if (lines === 'all') return true;
  for (let l = finding.line; l <= finding.endLine; l++) if (lines.has(l)) return true;
  return false;
}

// ---------------------------------------------------------------------------------------
// One project

export const DEFAULT_LARGE_FILE = 600;

/**
 * Audit one project's test code, and, given a base, say which findings the change added.
 *
 * Without a base every finding is `added: null`: there is no change to ask about, only a
 * tree to count. `large-file-growth` exists only with a base, because growth is a property
 * of a change and a file being large is not by itself a finding.
 */
export async function auditProject(root, options = {}) {
  const largeFile = options.largeFile ?? DEFAULT_LARGE_FILE;
  const findings = [];
  let files = 0;

  for await (const full of walk(root)) {
    const rel = toPosixPath(relative(root, full));
    if (!isTestFile(rel)) continue;
    files++;
    findings.push(...auditTestFile(await readFile(full, 'utf8'), rel));
  }

  let diff = null;
  if (options.since) {
    diff = await addedSince(root, options.since);
    if (!diff) {
      throw new Error(
        `cannot compare against "${options.since}": not a git checkout, or no such ref. ` +
          `Nothing was audited as added, because "nothing added" would read as a clean change.`
      );
    }
    for (const f of findings) f.added = touches(diff.added, f);

    // A record is stale only when the change edited the journey and not the record. A
    // journey that is wholly new arrives with its record, so there is nothing to ask.
    for (let i = findings.length - 1; i >= 0; i--) {
      const f = findings[i];
      if (f.check !== 'failure-record-unchanged') continue;
      const lines = diff.added.get(f.file);
      const stale = f.added && lines !== 'all' && !f.recordLines.some((l) => lines.has(l));
      if (!stale) findings.splice(i, 1);
    }

    for (const [path, net] of diff.net) {
      if (!SOURCE.test(path) || isGenerated(path)) continue;
      if (net !== null && net <= 0) continue;
      let text;
      try {
        text = await readFile(join(root, path), 'utf8');
      } catch {
        continue; // deleted in the working tree
      }
      const count = text.split('\n').length;
      if (count <= largeFile) continue;
      findings.push({
        check: 'large-file-growth',
        file: path,
        line: 1,
        endLine: 1,
        excerpt: `${count} lines, ${net === null ? 'new in this change' : `${net} more than before this change`}`,
        reason: null,
        added: true,
      });
    }
  } else {
    // With no base there is no change, so nothing can be said about a record being stale.
    for (let i = findings.length - 1; i >= 0; i--) {
      if (findings[i].check === 'failure-record-unchanged') findings.splice(i, 1);
      else findings[i].added = null;
    }
  }

  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { files, findings, since: options.since ?? null, from: diff?.from ?? null, largeFile };
}

/**
 * Counts per check: everything in the tree, how many carry a stated reason, and how many
 * the change added. The tree total is the number to watch over time; it is never a gate.
 */
export function scorecard(findings) {
  return CHECKS.map((check) => {
    const mine = findings.filter((f) => f.check === check.id);
    const added = mine.filter((f) => f.added);
    return {
      check: check.id,
      kind: check.kind,
      total: mine.length,
      stated: mine.filter((f) => f.reason).length,
      added: added.length,
      addedUnstated: added.filter((f) => !f.reason).length,
    };
  });
}

/** What `--strict` fails on: an added instance of a banned pattern, with no reason beside it. */
export function blocking(findings) {
  return findings.filter((f) => f.added && !f.reason && BY_ID.get(f.check)?.kind === 'rule');
}

export function checkById(id) {
  return BY_ID.get(id);
}
