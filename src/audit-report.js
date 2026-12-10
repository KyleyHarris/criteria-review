// The audit's report, as a person or an assistant reads it at the end of a piece of work.
//
// THE ORDER IS THE DESIGN. What the change added comes first, each check stated once as a
// question with the places it applies beneath it, because a question about a named line is
// the one form of reminder that cannot be agreed with and moved past. The count over the
// whole tree comes last and is labelled as a count, so a large existing number never reads
// as a failure of the change in hand.

import { CHECKS, checkById, scorecard } from './audit.js';

const HEADINGS = {
  rule: 'ADDED, AND BANNED BY THE STANDARD - fix it, or state the reason beside the line:',
  question: 'ADDED, FOR THE REVIEWER - a question each, nothing fails on these:',
};

/** The whole report as text. `result` is what `auditProject` returned. */
export function renderAudit(result, name) {
  const { findings, since } = result;
  const out = [];
  out.push(`${name}: ${result.files} test file(s) read${since ? `, change measured since ${since}` : ''}`, '');

  if (since) {
    const added = findings.filter((f) => f.added);
    if (!added.length) out.push('This change added none of the patterns below.', '');

    for (const kind of ['rule', 'question']) {
      const mine = added.filter((f) => checkById(f.check).kind === kind);
      if (!mine.length) continue;
      out.push(HEADINGS[kind]);
      for (const check of CHECKS.filter((c) => c.kind === kind)) {
        const hits = mine.filter((f) => f.check === check.id);
        if (!hits.length) continue;
        out.push('', `  ${check.id} - ${check.title}`, `  ${check.question}`);
        for (const f of hits) {
          // A clause finding names the clause: that is the sentence a reviewer recognises.
          out.push(`    ${f.file}:${f.line}  ${f.clause ?? f.excerpt}`);
          if (f.reason) out.push(`        stated: ${f.reason}`);
        }
      }
      out.push('');
    }

    if (added.some((f) => !f.reason && checkById(f.check).kind === 'rule')) {
      out.push('A reason is a comment on the line above:  // audit: <check> - <why this one is right>', '');
    }
  }

  // Printed every time so the number is seen moving, and labelled so it is never read as
  // a pass or a fail.
  out.push(since ? 'In the whole tree (counted, never failed):' : 'In the whole tree:');
  for (const row of scorecard(findings)) {
    if (checkById(row.check).ofChange) continue; // a property of a change, not of a tree
    out.push(
      `  ${String(row.total).padStart(5)}  ${row.check}` +
        (row.stated ? `  (${row.stated} with a stated reason)` : '')
    );
  }
  if (!since) {
    out.push('', 'Pass --since <ref> to list what a change added, with the question each one raises.');
  }
  out.push(
    '',
    'This reads text, not behaviour. A clean result means these patterns are absent; it never',
    'means the tests are adequate, and a finding is a question, not a verdict.'
  );
  return out.join('\n');
}
