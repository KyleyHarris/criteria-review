// Renders the poster: the whole standard on one sheet, to read at a glance or to print.
//
// Why a poster: the standard is fifteen documents, and a newcomer needs to see the shape of
// all of it before reading any of it. Three columns answer three questions: what the process
// is, what one piece of work leaves behind as it passes through, and which rules matter most.
//
// The poster adds no rule of its own. Every line on it is a row of a table, a heading, a
// bold-led rule or a sentence that the model read out of the standard, so the sheet on the
// wall cannot say something the documents do not (D-022). Only the headings that say what a
// panel holds are written here.

import { DIRECTIONS, LOOP, chain, checkShared, esc, fill } from './page.js';

const TEMPLATE = 'scripts/lifecycle-page/poster.html';

/**
 * A small drawing for each stage, so a stage is recognised across the columns. Keyed by the
 * stage's number in the standard: a stage the standard adds has no drawing, and the build
 * says so instead of leaving a blank.
 */
const ICONS = {
  0: '<path d="M4 13l2-7h12l2 7v5H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>',
  1: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h1M4 12h1M4 18h1"/>',
  2: '<path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/>',
  3: '<path d="M9 3h6M10 3v6l-5 10a1 1 0 001 2h12a1 1 0 001-2l-5-10V3"/><path d="M8 15h8"/>',
  4: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  5: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3 3 0 000-6H9a3 3 0 010-6h7"/>',
  6: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3z"/>',
  '6a': '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M12 16v4M8 20h8"/>',
  7: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
};

// The sentences set as takeaways, in the order they are read.
const TAKEAWAYS = ['everyStage', 'intentFirst', 'derivedProves', 'stageOne', 'adequacy', 'loop'];
// What each command catches, as the reference page lists it.
const CATCHES = [
  ['criteria-review generate --check', 'compileCatches'],
  ['criteria-review audit --since <ref>', 'auditWhat'],
  ['criteria-review terms check', 'termsWhat'],
  ['criteria-review present check', 'presentWhat'],
  ['criteria-review manifest', 'manifestWhat'],
];

function renderers(model) {
  const { quotes } = model;
  for (const s of model.stages) {
    if (!ICONS[s.n]) throw new Error(`stage ${s.n} (${s.stage}) is in the standard and the poster has no drawing for it`);
  }
  for (const key of [...TAKEAWAYS, ...CATCHES.map(([, k]) => k)]) {
    if (!quotes[key]) throw new Error(`the poster sets the sentence "${key}", which the model no longer holds`);
  }
  const icon = (n) =>
    `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
  const rule = (r) => `<li><b>${esc(r.title)}</b><span>${esc(r.body)}</span></li>`;
  const rules = model.checks.filter((c) => c.kind === 'rule');
  const questions = model.checks.filter((c) => c.kind === 'question');

  return {
    // Column 1: the stages in order, each with the gate on leaving it.
    stages: () =>
      `<ol class="steps">${model.stages
        .map((s) => `<li>${icon(s.n)}<span class="n">${esc(s.n)}</span><b>${esc(s.stage)}</b><span class="gate">${esc(s.gate)}</span></li>`)
        .join('')}</ol>
      <p class="loop"><span aria-hidden="true">&#8630;</span> Stage ${esc(LOOP.from)} to stage ${esc(LOOP.to)}: ${esc(quotes[LOOP.quote].text)}</p>`,

    levels: () =>
      `<ul class="ticks dot">${model.levels
        .map((l) => `<li><b>${esc(l.level)}</b><span>${esc(l.builds)}. Against: ${esc(l.against)}.</span></li>`)
        .join('')}</ul>`,

    owns: () =>
      `<ul class="pairs">${model.owns
        .map((o) => `<li><span>${esc(o.architect)}</span><span>${esc(o.team)}</span></li>`)
        .join('')}</ul>`,

    assistant: () => `<ul class="rules">${model.assistantRules.map(rule).join('')}</ul>`,

    router: () =>
      `<ul class="router">${model.router.map((r) => `<li><span>${esc(r.situation)}</span><code>${esc(r.skill)}</code></li>`).join('')}</ul>`,

    // Column 2: what each stage leaves behind, and the skill and command that run it.
    walk: () =>
      `<ol class="cards">${model.stages
        .map((s) => {
          const t = model.tools[s.n];
          const tools = [...t.skills, ...t.commands.map((c) => `criteria-review ${c}`)];
          return `<li>${icon(s.n)}<b>${esc(s.n)}. ${esc(s.stage)}</b><span>${esc(s.artefact)}</span>${tools.map((x) => `<code>${esc(x)}</code>`).join('')}</li>`;
        })
        .join('')}</ol>`,

    takeaways: () => `<ul class="ticks">${TAKEAWAYS.map((k) => `<li><span>${esc(quotes[k].text)}</span></li>`).join('')}</ul>`,

    notDone: () => `<ul class="ticks no">${model.notDone.map(rule).join('')}</ul>`,

    // Column 3: the rules, as the standard's own bold-led lists.
    writing: () => `<ul class="rules">${model.writing.map(rule).join('')}</ul>`,
    guarantees: () => `<ul class="rules">${model.guarantees.map(rule).join('')}</ul>`,

    statuses: () =>
      `<ul class="status">${model.statuses.map((s) => `<li><code class="${esc(s.status)}">${esc(s.status)}</code><span>${esc(s.meaning)}</span></li>`).join('')}</ul>`,

    obligations: () =>
      `<ol class="obs">${model.obligations.map((o) => `<li><code>${esc(o.id)}</code>${esc(o.name)}</li>`).join('')}</ol>`,

    auditRules: () => `<ul class="plain small">${rules.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>`,
    auditQuestions: () => `<ul class="plain small">${questions.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>`,

    catches: () =>
      `<ul class="catches">${CATCHES.map(([command, key]) => `<li><code>${esc(command)}</code><span>${esc(quotes[key].text)}</span></li>`).join('')}</ul>`,

    // The strip along the bottom: the two directions work runs in.
    directions: () =>
      DIRECTIONS.map(
        (d) => `
        <div class="dir"><b>${esc(d.name)}</b>
          ${chain(d.nodes.map((n, i) => esc(n) + (d.note && i === d.nodes.length - 1 ? `<small>${esc(d.note)}</small>` : '')), 'small')}
          <span>${esc(quotes[d.verdict].text)}</span></div>`,
      ).join(''),
  };
}

/** The poster for the repository at `root`, from a model `buildModel` returned for it. */
export function renderPoster(root, model, css) {
  checkShared(model);
  return fill({ root, template: TEMPLATE, model, draw: renderers(model), css });
}
