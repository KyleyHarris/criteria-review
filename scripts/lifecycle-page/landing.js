// Renders the site's front page: the case for the standard, and pictures of how it works.
//
// Why this is not held to the lifecycle page's rule: that page says only what the standard
// says, in the standard's words, and a page that explains why anyone would want the standard
// has to say things the standard has no sentence for. So the explanation in landing.html is
// written by hand (D-021). What a reader could act on is still not: every stage, role, status,
// check, skill, command, version and worked example on the page is drawn from the model here,
// and every command and skill the written copy names is checked against the tool. The copy can
// be unpersuasive; it cannot name something that does not exist.

import { DIRECTIONS, LOOP, chain, checkShared, esc, fill } from './page.js';

const TEMPLATE = 'scripts/lifecycle-page/landing.html';

/**
 * What the pictures add that no table states. Each entry is checked against the model when
 * the page is built, so a renamed stage, status or sentence fails the build here.
 */
// Which command moves a scenario to which status, and the usage line that says what it records.
const MOVES = [
  { command: 'verify', to: 'verified', quote: 'verifyWhat' },
  { command: 'accept', to: 'accepted', quote: 'acceptWhat' },
  { command: 'reject', to: 'derived', quote: 'rejectWhat' },
];
// The statuses the gap sentence names: the bracket in the picture spans from one to the other.
const GAP = { from: 'derived', to: 'accepted', quote: 'gap' };

function check(model) {
  checkShared(model);
  const status = (name) => model.statuses.findIndex((s) => s.status === name);
  for (const name of [...MOVES.map((m) => m.to), GAP.from, GAP.to]) {
    if (status(name) < 0) throw new Error(`the status ladder is drawn with "${name}", which is no longer a status`);
  }
  const gap = model.quotes[GAP.quote].text;
  if (!gap.includes(GAP.from) || !gap.includes(GAP.to) || status(GAP.from) >= status(GAP.to)) {
    throw new Error(`the gap is drawn from ${GAP.from} to ${GAP.to}, and the standard no longer says so`);
  }
}

function renderers(model) {
  const { facts, example, quotes } = model;
  const link = (file, text) => `<a href="${esc(model.source + file)}">${esc(text ?? file.split('/').pop())}</a>`;
  const stageIndex = (n) => model.stages.findIndex((s) => s.n === n);
  const rules = model.checks.filter((c) => c.kind === 'rule');
  const questions = model.checks.filter((c) => c.kind === 'question');
  if (rules.length + questions.length !== model.checks.length) {
    throw new Error('a check is neither a rule nor a question, and the audit picture has no place for it');
  }

  return {
    // The numbers a reader sees first.
    stats: () =>
      [
        [model.stages.length, 'lifecycle stages, each with a gate'],
        [model.statuses.length, 'confirmation statuses'],
        [model.checks.length, 'audit checks on the test code'],
        [model.skills.length + 1, 'skills for an AI assistant'],
        [facts.dependencies, 'dependencies'],
      ]
        .map(([n, label]) => `<li><b>${esc(n)}</b><span>${esc(label)}</span></li>`)
        .join(''),

    // The worked scenario beside the worked journey: one clause, one key, row for row.
    binding: () => `
      <div class="bind">
        <div class="bind-head doc"><span class="tag">the acceptance document</span>
          <code>${esc(example.tagLine)}</code><code>Scenario: ${esc(example.title)}</code></div>
        <div class="bind-head mid" aria-hidden="true"></div>
        <div class="bind-head test"><span class="tag">the journey that proves it</span>
          <code class="rec">// ${esc(example.record.split(':')[0])}: ...</code><code>journey('${esc(example.id)}', {</code></div>
        ${example.steps
          .map((s) => {
            const [word, ...rest] = s.split(' ');
            const text = `<b>${esc(word)}</b> ${esc(rest.join(' '))}`;
            return `<div class="bind-row doc"><code>${text}</code></div><div class="bind-row mid" aria-hidden="true">=</div><div class="bind-row test"><code>'${text}': async () =&gt; { ... },</code></div>`;
          })
          .join('')}
      </div>
      <p class="fine">Read at build time from ${link(example.doc)} and ${link(example.spec)}. The build of this page fails if the two stop matching.</p>`,

    // The stages as a line down the page, with the loop the sweep feeds drawn beside it.
    flow: () => {
      const from = stageIndex(LOOP.from);
      const to = stageIndex(LOOP.to);
      return `
      <div class="track" style="--loop-start:${to + 1};--loop-end:${from + 1}">
        <div class="loop-arc" aria-hidden="true"></div>
        ${model.stages
          .map(
            (s) => `
        <div class="stop"><span class="dot">${esc(s.n)}</span></div>
        <div class="what"><b>${esc(s.stage)}</b></div>
        <div class="leaves"><span class="tag">leaves behind</span>${esc(s.artefact)}</div>
        <div class="gate"><span class="tag">gate</span>${esc(s.gate)}</div>`,
          )
          .join('')}
      </div>
      <p class="loop-note"><span aria-hidden="true">&#8630;</span> Stage ${esc(LOOP.from)} to stage ${esc(LOOP.to)}: ${esc(quotes[LOOP.quote].text)}</p>`;
    },

    // Who acts at each step, as three lanes.
    lanes: () => {
      const lanes = [
        ['The product owner', 'owner'],
        ['The architect', 'architect'],
        ['The team', 'team'],
      ];
      return `
      <div class="scroll"><div class="lanes" style="--steps:${model.roles.length}">
        <div class="lane-corner"></div>
        ${model.roles.map((r, i) => `<div class="lane-step${i ? ' after' : ''}">${esc(r.stage)}</div>`).join('')}
        ${lanes
          .map(
            ([label, key]) =>
              `<div class="lane-name">${esc(label)}</div>` +
              model.roles.map((r) => (r[key] ? `<div class="lane-cell">${esc(r[key])}</div>` : '<div class="lane-cell empty"></div>')).join(''),
          )
          .join('')}
      </div></div>`;
    },

    // The two directions work runs in, each as the order its own sentence gives.
    directions: () =>
      `<div class="two">${DIRECTIONS.map(
        (d) => `
        <div class="card">
          <h3>${esc(d.name)}</h3>
          ${chain(d.nodes.map((n, i) => esc(n) + (d.note && i === d.nodes.length - 1 ? `<small>${esc(d.note)}</small>` : '')), 'small')}
          <p>${esc(quotes[d.quote].text)}</p>
          <p class="verdict">${esc(quotes[d.verdict].text)}</p>
          <p class="fine">Skill: <code>${esc(d.skill)}</code></p>
        </div>`,
      ).join('')}</div>`,

    // The status ladder as steps, with the gap the standard names bracketed above them.
    ladder: () => {
      const at = (name) => model.statuses.findIndex((s) => s.status === name);
      return `
      <div class="ladder" style="--rungs:${model.statuses.length}">
        <div class="gap" style="grid-column:${at(GAP.from) + 1} / ${at(GAP.to) + 2}"><span>${esc(quotes[GAP.quote].text)}</span></div>
        ${model.statuses
          .map((s, i) => `<div class="rung ${esc(s.status)}" style="--up:${i}"><b>${esc(s.status)}</b><p>${esc(s.meaning)}</p></div>`)
          .join('')}
      </div>
      <ul class="moves">${MOVES.map(
        (m) => `<li><code>criteria-review ${esc(m.command)} &lt;ID&gt;</code><span>to <b>${esc(m.to)}</b>: ${esc(quotes[m.quote].text)}</span></li>`,
      ).join('')}</ul>`;
    },

    // What the audit does with a change: the two kinds of check, and what never fails.
    audit: () => {
      const list = (checks) => `<ul>${checks.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>`;
      return `
      <div class="split">
        <div class="split-in"><span class="tag">read</span><b>The lines a change added to the test code</b>
          <p>Everything already in the tree is counted and never fails.</p></div>
        <div class="split-arrows" aria-hidden="true"></div>
        <div class="split-out rule"><span class="badge rule">${rules.length} rules</span>
          <p>Fails the change under <code>--strict</code>, unless a reason is stated beside the line.</p>${list(rules)}</div>
        <div class="split-out question"><span class="badge question">${questions.length} questions</span>
          <p>Put to the reviewer beside the named line. Fails nothing.</p>${list(questions)}</div>
      </div>`;
    },

    // What a person is doing, and the skill that serves it.
    router: () =>
      `<ul class="router">${model.router
        .map((r) => `<li><span>${esc(r.situation)}</span><code>${esc(r.skill)}</code></li>`)
        .join('')}</ul>`,

    reading: () =>
      `<ol class="reading">${model.reading
        .map((r) => `<li>${link('docs/standard/' + r.file)}<span>${esc(r.what)}</span></li>`)
        .join('')}</ol>`,
  };
}

/** The front page for the repository at `root`, from a model `buildModel` returned for it. */
export function renderLanding(root, model, css) {
  check(model);
  return fill({ root, template: TEMPLATE, model, draw: renderers(model), css });
}
