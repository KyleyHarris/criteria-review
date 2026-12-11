// The content of the site's pages, read out of the standard, the skills and the CLI.
//
// Why this exists: the lifecycle page is a picture of the standard, and a picture drawn by hand is a
// second copy that goes stale (D-001: the standard is the one source). So nothing the page
// says about the process is typed here. Tables are read from the documents, and every
// sentence the page shows is a quote that must still be found, word for word, in the file it
// names. A table that has moved or a sentence that was reworded throws, which fails the build
// of the page and the test that compares the committed page against a fresh build.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKS } from '../../src/audit.js';
import { parseDocument } from '../../src/parse.js';
import { STANDARD_VERSION } from '../../src/version.js';

/** Markdown reduced to the words a reader sees: links, emphasis and code marks removed. */
export function plain(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Text flattened for finding a quote: quote markers and line wraps do not count. */
function flat(text) {
  return plain(text.replace(/^\s*>\s?/gm, ''));
}

/**
 * The body rows of the markdown table whose header row starts with the given cells.
 * Throws when the table is gone: a silent empty table would draw an empty view.
 */
export function table(text, file, ...header) {
  const lines = text.split('\n');
  const want = header.map((h) => h.toLowerCase());
  const at = lines.findIndex((line) => {
    if (!line.startsWith('|')) return false;
    const cells = cellsOf(line).map((c) => c.toLowerCase());
    return want.every((h, i) => cells[i] === h);
  });
  if (at < 0) throw new Error(`${file}: no table headed "${header.join(' | ')}"`);
  const rows = [];
  // at + 1 is the |---| rule under the header.
  for (let i = at + 2; i < lines.length && lines[i].startsWith('|'); i++) rows.push(cellsOf(lines[i]));
  if (!rows.length) throw new Error(`${file}: the table headed "${header.join(' | ')}" has no rows`);
  return rows;
}

/**
 * The bullets of the list that follows the first line starting with `anchor`, each as plain
 * text on one line. Throws when the anchor or the list has gone.
 */
export function bullets(text, file, anchor) {
  const lines = text.split('\n');
  let i = lines.findIndex((l) => l.startsWith(anchor));
  if (i < 0) throw new Error(`${file}: no line starting "${anchor}"`);
  i++;
  while (lines[i] === '') i++;
  const items = [];
  for (; i < lines.length && /^(- |  \S)/.test(lines[i]); i++) {
    if (lines[i].startsWith('- ')) items.push(lines[i].slice(2));
    else items[items.length - 1] += ' ' + lines[i].trim();
  }
  if (!items.length) throw new Error(`${file}: no list follows "${anchor}"`);
  return items;
}

/** Text up to the end of its first sentence. */
function firstSentence(text) {
  const m = /^(.*?[.!?])(?=\s|$)/.exec(text.trim());
  return m ? m[1] : text.trim();
}

/**
 * A rule written as a bold lead and the sentences after it, as a title and the first of
 * those sentences. The poster shows rules this way, and takes both halves from the document.
 */
function lead(item, file) {
  const m = /^\*\*(.+?)\*\*[,:]?\s*(.*)$/.exec(item);
  if (!m) throw new Error(`${file}: a rule no longer opens with its bold lead: "${item.slice(0, 60)}"`);
  return { title: plain(m[1]).replace(/^\d+\. /, '').replace(/[.:]$/, ''), body: firstSentence(plain(m[2])) };
}

function cellsOf(line) {
  return line.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map(plain);
}

/**
 * What the page adds that no single table states: which skill and which command serve each
 * stage, and which sentence of the standard each view leads with. Names here are checked
 * against the skills folder and the CLI usage; sentences are checked against their file.
 */
const STAGE_TOOLS = {
  0: { skills: ['criteria-plan'], commands: ['plan set', 'plan show'] },
  1: { skills: ['criteria-architect', 'criteria-backfill', 'criteria-lookup'], commands: ['queue', 'show <ID>'] },
  2: { skills: ['criteria-develop'], commands: ['plan next'] },
  3: { skills: ['criteria-develop'], commands: [] },
  4: { skills: [], commands: ['plan check', 'audit --since <ref>'] },
  5: { skills: ['criteria-test'], commands: ['generate --out <path>', 'generate --check', 'audit --since <ref>'] },
  6: { skills: ['criteria-bundle'], commands: ['manifest'] },
  '6a': { skills: ['criteria-present'], commands: ['present check', 'present place <ID>'] },
  7: { skills: ['criteria-lookup'], commands: ['verify <ID>', 'accept <ID>', 'reject <ID>'] },
};

const STD = 'docs/standard/';
const HELP = 'agents/skills/claude-code/criteria-help/SKILL.md';
const AGENTS = 'AGENTS.md';
const BIN = 'bin/criteria-review.js';

const QUOTES = {
  idea: [STD + 'README.md', 'A test citing a requirement nobody confirmed proves the test runs. It does not prove the requirement is right.'],
  everyStage: [STD + '08-definition-of-done.md', 'Every stage has an artefact and a gate that cannot be satisfied by assertion.'],
  stageOne: [STD + '08-definition-of-done.md', 'Both tiers get enumerated before anyone has an interest in the list being short, and tier 2 comes from a catalogue rather than from imagination.'],
  feedback: [STD + '08-definition-of-done.md', 'Anything the sweep finds that planning missed is fed back into how stage 1 is done, so the next item plans better.'],
  adequacy: [STD + '08-definition-of-done.md', 'A clean walk means well formed, and the citations resolve. It never means the coverage is sufficient.'],
  oneCommand: [STD + '08-definition-of-done.md', 'Can one command, at the end of a piece of work, produce the evidence bundle?'],
  ownershipTest: [STD + '00-roles-and-ownership.md', 'does the decision stay the same if you swapped the implementers for a different, equally skilled team?'],
  intentFirst: [STD + '00-roles-and-ownership.md', 'Confirm the intent with whoever owns it before the technical edge-casing, not after.'],
  loop: [STD + '00-roles-and-ownership.md', 'The loop runs through the architect, not around it.'],
  loopDetail: [STD + '00-roles-and-ownership.md', 'The anomaly comes back up, it is re-solutioned, and an amended criterion or brief flows back down.'],
  forward: [HELP, 'somebody wanted something and the software does not exist yet. Intent comes first, criteria are written from it, tests prove them, code satisfies them.'],
  forwardFail: [HELP, 'A test here that disagrees with its criterion is a defect in the software.'],
  reverse: [HELP, 'the software exists and nobody wrote down what it promises. Behaviour comes first, criteria are derived from it, intent is inferred and unconfirmed.'],
  reverseFail: [HELP, 'A test here that disagrees with its criterion means you observed it wrongly.'],
  sameArtefacts: [HELP, 'Same artefacts, opposite meaning.'],
  gap: [STD + '01-qa-approach.md', 'The gap between derived and accepted is where defects hide, and making it visible is most of the value.'],
  derivedProves: [STD + '01-qa-approach.md', 'A test citing a derived scenario proves the test runs, not that the requirement is right.'],
  queueDrop: [STD + '01-qa-approach.md', 'accepted items drop out of the review queue entirely, so what stays visible is precisely the unsettled surface.'],
  compileCatches: [STD + '01-qa-approach.md', 'a cited id that does not exist, an orphaned citation after a rename, a missing clause, and a step the document does not contain.'],
  neverTrue: [STD + '01-qa-approach.md', 'It never verifies that the answers are true.'],
  diffQuestions: [STD + '08-definition-of-done.md', 'Five questions derived from the diff beat fifty rules, because each one is answerable and none can be satisfied by nodding along.'],
  auditWhat: [STD + '08-definition-of-done.md', 'It lists what the change added that the compiler cannot see, each as a question beside a named line, and leaves what was already there alone.'],
  termsWhat: [BIN, 'what spells a term instead of naming it'],
  presentWhat: [STD + '08-definition-of-done.md', 'Every new scenario placed in the walkthroughs, or excluded with a reason'],
  manifestWhat: [BIN, 'evidence index: scenarios, clips, and the work item'],
  verifyWhat: [BIN, 'you watched it happen'],
  acceptWhat: [BIN, 'confirm it is what the software SHOULD do'],
  rejectWhat: [BIN, 'send it back to derived'],
  checkable: [STD + '01-qa-approach.md', 'Every artefact must be checkable in less time than it took to produce.'],
  oneCopy: [STD + '04-playwright-journeys.md', 'Reword a Then in the document and the spec stops compiling: the old key no longer exists, and the new one is missing.'],
  noSkip: [STD + '04-playwright-journeys.md', "Otherwise a journey can quietly prove three of a scenario's five clauses and report green."],
};

/** The folders under the skills directory: the skills that exist. */
export function skillFolders(root) {
  return readdirSync(join(root, 'agents/skills/claude-code'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

/** Every command word the CLI's own usage text lists. */
export function commandWords(root) {
  const usage = new Set(
    [...readFileSync(join(root, BIN), 'utf8').matchAll(/^\s{2}criteria-review (\w+)/gm)].map((m) => m[1]),
  );
  if (!usage.has('generate')) throw new Error(`${BIN}: the usage text could not be read for its commands`);
  return usage;
}

/**
 * The worked scenario and the worked journey that proves it, read from the standard's own
 * two example files, for the picture of a test bound to its document.
 *
 * It throws unless the journey's step keys are the scenario's clauses, word for word and in
 * order. That is the promise the picture illustrates, so a picture that showed two examples
 * which had drifted apart would be showing the opposite of what it claims.
 */
function exampleBinding(std) {
  const id = 'LOCK-OPEN-001';
  const doc = '03-example-acceptance-document.md';
  const spec = '05-example-journey.spec.ts';
  const scenario = parseDocument(std(doc), doc).find((s) => s.id === id);
  if (!scenario) throw new Error(`${doc}: the worked scenario ${id} is gone`);

  const text = std(spec);
  const at = text.indexOf(`journey(\n  '${id}'`);
  if (at < 0) throw new Error(`${spec}: no journey cites ${id}`);
  const next = text.indexOf('\njourney(', at + 1);
  const body = text.slice(at, next < 0 ? undefined : next);
  const keys = [...body.matchAll(/^\s+(['"])((?:Given|When|Then|And|But) .+?)\1: async/gm)].map((m) => m[2]);
  if (keys.join('\n') !== scenario.steps.join('\n')) {
    throw new Error(`${spec}: the journey for ${id} no longer carries the clauses ${doc} holds`);
  }

  // The failure record is the comment directly above the journey (D-019).
  const above = text.slice(0, at).trimEnd().split('\n');
  const record = [];
  while (above.length && above[above.length - 1].startsWith('//')) record.unshift(above.pop().replace(/^\/\/\s?/, ''));
  if (!record.length) throw new Error(`${spec}: the journey for ${id} has no failure record above it`);

  return {
    id,
    tagLine: scenario.tagLine,
    title: scenario.title,
    steps: scenario.steps,
    record: record.join(' '),
    doc: STD + doc,
    spec: STD + spec,
  };
}

/** The numbered obligations of the catalogue: each "### O<n>. <name>" heading. */
function headings(text, file) {
  const found = [...text.matchAll(/^### (O\d+)\. (.+)$/gm)].map((m) => ({ id: m[1], name: plain(m[2]) }));
  if (!found.length) throw new Error(`${file}: the catalogue of obligations could not be read`);
  return found;
}

/** The numbered rules an assistant is given: each paragraph that opens "**<n>. <rule>**". */
function assistantRules(text) {
  const found = text
    .split(/\n{2,}/)
    .filter((para) => /^\*\*\d+\. /.test(para))
    .map((para) => lead(para.replace(/\s+/g, ' '), AGENTS));
  if (!found.length) throw new Error(`${AGENTS}: the numbered rules could not be read`);
  return found;
}

/** Build the whole model from the repository at `root`. Throws on anything that no longer matches. */
export function buildModel(root) {
  const cache = new Map();
  const read = (file) => {
    if (!cache.has(file)) cache.set(file, readFileSync(join(root, file), 'utf8'));
    return cache.get(file);
  };
  const std = (name) => read(STD + name);

  const stages = table(std('08-definition-of-done.md'), '08-definition-of-done.md', '#', 'stage').map(
    ([n, stage, artefact, gate]) => ({ n, stage, artefact, gate }),
  );

  const skillDirs = skillFolders(root);
  const usage = commandWords(root);

  const tools = {};
  for (const s of stages) {
    const t = STAGE_TOOLS[s.n];
    if (!t) throw new Error(`stage ${s.n} (${s.stage}) is in the standard and has no entry in STAGE_TOOLS`);
    for (const skill of t.skills) {
      if (!skillDirs.includes(skill)) throw new Error(`stage ${s.n} names the skill ${skill}, which does not exist`);
    }
    for (const c of t.commands) {
      if (!usage.has(c.split(' ')[0])) throw new Error(`stage ${s.n} names the command "${c}", which the CLI does not list`);
    }
    tools[s.n] = t;
  }
  for (const n of Object.keys(STAGE_TOOLS)) {
    if (!stages.some((s) => s.n === n)) throw new Error(`STAGE_TOOLS has stage ${n}, which the standard no longer has`);
  }

  const help = read(HELP);
  const skills = table(help, HELP, 'skill', 'use it when').map(([name, when, wont]) => ({ name, when, wont }));
  const listed = skills.map((s) => s.name).sort();
  // The help skill routes to the others, so it is the one folder its own table leaves out.
  const expected = skillDirs.filter((d) => d !== 'criteria-help');
  if (listed.join() !== expected.join()) {
    throw new Error(`${HELP}: its table lists [${listed}] and the skills folder holds [${expected}]`);
  }
  const router = [...help.matchAll(/^\d+\s{2}(.+?)\s+->\s+(criteria-[a-z-]+)\s*$/gm)].map((m) => ({
    situation: m[1].trim(),
    skill: m[2],
  }));
  if (router.length !== skills.length) {
    throw new Error(`${HELP}: the router lists ${router.length} situations for ${skills.length} skills`);
  }

  const quotes = {};
  for (const [key, [file, text]] of Object.entries(QUOTES)) {
    if (!flat(read(file)).includes(text)) throw new Error(`${file} no longer says: "${text}"`);
    quotes[key] = { text, file };
  }

  const roles = '00-roles-and-ownership.md';
  const pkg = JSON.parse(read('package.json'));
  const repo = pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');
  const node = /^>=(\d+)$/.exec(pkg.engines?.node ?? '');
  if (!node) throw new Error('package.json: engines.node is no longer of the form ">=N"');

  return {
    source: repo + '/blob/main/',
    // What the front page states about the package, read from the package itself so a
    // release cannot leave the page naming the last one.
    facts: {
      name: pkg.name,
      version: pkg.version,
      standard: STANDARD_VERSION,
      node: node[1],
      licence: pkg.license,
      dependencies: Object.keys(pkg.dependencies ?? {}).length,
      repo,
    },
    example: exampleBinding(std),
    // The rule lists the standard already holds as bold-led bullets, for the one-sheet poster.
    writing: bullets(std('02-writing-acceptance-criteria.md'), '02-writing-acceptance-criteria.md', '## Writing the clauses').map((b) =>
      lead(b, '02-writing-acceptance-criteria.md'),
    ),
    guarantees: bullets(std('04-playwright-journeys.md'), '04-playwright-journeys.md', 'What that makes structural').map((b) =>
      lead(b, '04-playwright-journeys.md'),
    ),
    obligations: headings(std('06-engineering-obligations.md'), '06-engineering-obligations.md'),
    notDone: bullets(std('08-definition-of-done.md'), '08-definition-of-done.md', '## What "done" is not').map((b) => {
      const text = plain(b);
      const title = firstSentence(text);
      return { title: title.replace(/\.$/, ''), body: firstSentence(text.slice(title.length)) };
    }),
    assistantRules: assistantRules(read(AGENTS)),
    stages,
    tools,
    roles: table(std(roles), roles, 'stage', 'the product owner').map(([stage, owner, architect, team]) => ({
      stage,
      owner,
      architect,
      team,
    })),
    owns: table(std(roles), roles, 'the architect owns').map(([architect, team]) => ({ architect, team })),
    levels: table(std(roles), roles, 'level', 'builds').map(([level, builds, against]) => ({ level, builds, against })),
    statuses: table(std('01-qa-approach.md'), '01-qa-approach.md', 'status', 'meaning').map(([status, meaning]) => ({
      status,
      meaning,
    })),
    skills,
    router,
    checks: CHECKS.map(({ id, kind, title, question }) => ({ id, kind, title, question })),
    reading: table(std('README.md'), 'README.md', 'file', 'what it is').map(([file, what]) => ({ file, what })),
    quotes,
  };
}
