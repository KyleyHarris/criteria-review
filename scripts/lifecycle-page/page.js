// What the hand-written pages of the site share: filling a template from the model, and
// holding whatever the written copy names to what exists.
//
// A template is HTML with {{name}} marks. Nothing else reaches the page, so a mark the model
// cannot fill is an error, never an empty space a reader would take for a fact.
//
//   {{css}}          the colours and body type every page shares
//   {{version}}      a fact about the package (see `values` below)
//   {{draw:flow}}    a picture or a list, drawn from the model by the page's own renderer
//   {{say:gap}}      a sentence of the standard, inline
//   {{quote:gap}}    the same sentence set as a quotation, with the file it comes from

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { commandWords, skillFolders } from './model.js';

export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A row of boxes joined by arrows. It turns into a column, with the arrows pointing down, on a narrow screen. */
export function chain(nodes, cls = '') {
  const items = nodes
    .map((n, i) => `${i ? '<li class="arrow" aria-hidden="true"></li>' : ''}<li class="node">${n}</li>`)
    .join('');
  return `<ol class="chain ${cls}">${items}</ol>`;
}

/**
 * The order of things in each direction work runs in. Both hand-written pages draw it, so it
 * is stated once. Every label must be a word of the sentence it draws.
 */
export const DIRECTIONS = [
  { name: 'Forward', quote: 'forward', verdict: 'forwardFail', skill: 'criteria-architect', nodes: ['Intent', 'Criteria', 'Tests', 'Code'] },
  { name: 'Reverse', quote: 'reverse', verdict: 'reverseFail', skill: 'criteria-backfill', nodes: ['Behaviour', 'Criteria', 'Intent'], note: 'inferred and unconfirmed' },
];
/** The sweep at one stage feeds what it finds back into an earlier one. */
export const LOOP = { from: '4', to: '1', quote: 'feedback' };

/** Throws when a picture both pages draw is no longer what the standard says. */
export function checkShared(model) {
  const stage = (n) => model.stages.findIndex((s) => s.n === n);
  if (stage(LOOP.from) < 0 || stage(LOOP.to) < 0 || stage(LOOP.to) >= stage(LOOP.from)) {
    throw new Error(`the feedback loop runs from stage ${LOOP.from} to stage ${LOOP.to}, and the standard no longer has them in that order`);
  }
  if (!/sweep/i.test(model.stages[stage(LOOP.from)].artefact) || !model.quotes[LOOP.quote].text.includes(`stage ${LOOP.to}`)) {
    throw new Error(`the feedback loop is drawn from the sweep at stage ${LOOP.from} to stage ${LOOP.to}, and the standard no longer says so`);
  }
  for (const d of DIRECTIONS) {
    const sentence = model.quotes[d.quote].text.toLowerCase();
    for (const word of [...d.nodes, d.note ?? '']) {
      if (!sentence.includes(word.toLowerCase())) {
        throw new Error(`the ${d.name.toLowerCase()} direction is drawn with "${word}", which its sentence no longer says`);
      }
    }
  }
}

/** The page built from `template` (a path under the repository at `root`), or an error naming what is wrong with it. */
export function fill({ root, template, model, draw, css }) {
  const { facts, quotes } = model;
  const values = {
    version: facts.version,
    standard: facts.standard,
    node: facts.node,
    licence: facts.licence,
    repo: facts.repo,
    source: model.source,
    npm: `https://www.npmjs.com/package/${facts.name}`,
    rules: model.checks.filter((c) => c.kind === 'rule').length,
    questions: model.checks.filter((c) => c.kind === 'question').length,
    checks: model.checks.length,
    stages: model.stages.length,
    documents: model.reading.length,
  };

  const page = readFileSync(join(root, template), 'utf8').replace(/\{\{([a-zA-Z]+)(?::([a-zA-Z]+))?\}\}/g, (whole, kind, key) => {
    if (kind === 'css' && !key) return css;
    if (kind === 'draw' && draw[key]) return draw[key]();
    if (kind === 'quote' && quotes[key]) {
      const q = quotes[key];
      return `<blockquote>${esc(q.text)}<cite><a href="${esc(model.source + q.file)}">${esc(q.file.split('/').pop())}</a></cite></blockquote>`;
    }
    if (kind === 'say' && quotes[key]) return esc(quotes[key].text);
    if (!key && kind in values) return esc(values[kind]);
    throw new Error(`${template}: nothing fills ${whole}`);
  });

  // The page may name a command or a skill, in its written copy or in what was drawn. Each must exist.
  const commands = commandWords(root);
  const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  for (const [, block] of page.matchAll(/<(?:code|pre)\b[^>]*>([\s\S]*?)<\/(?:code|pre)>/g)) {
    for (const [, word] of text(block).matchAll(/\bcriteria-review ([a-z]+)/g)) {
      if (!commands.has(word)) throw new Error(`${template}: names the command "criteria-review ${word}", which the CLI does not list`);
    }
  }
  const skills = skillFolders(root);
  for (const [name] of text(page.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')).matchAll(/\bcriteria-(?!review\b)[a-z]+(?:-[a-z]+)*/g)) {
    if (!skills.includes(name)) throw new Error(`${template}: names the skill ${name}, which does not exist`);
  }
  return page;
}
