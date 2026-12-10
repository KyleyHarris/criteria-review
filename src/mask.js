// Masking JavaScript and TypeScript source so it can be searched as code.
//
// The audit (audit.js) asks questions like "is there an assertion inside this branch" and
// "which string keys does this object have". Asked of raw text, the first is answered wrongly
// by a comment that mentions `expect(` and the second by a brace inside a string. A parser
// would answer both, and this package has no dependencies and no build step on purpose. So
// the source is masked instead: comments and the insides of strings are replaced by spaces,
// every character keeps its position, and brackets can then be matched by counting.

/**
 * Blank out comments and the insides of strings, keeping every character position and
 * every newline, and report where the comments and strings were.
 *
 * The point of keeping positions is that a match in the masked text is at the same line
 * as in the file, and a string's original content can still be read back by its span
 * (the clause keys of a journey are strings, and they are what a finding names).
 *
 * Template literals are followed into `${ }` so code inside an interpolation is still
 * read as code. Regular expression literals are recognised by what precedes them, which
 * is the usual heuristic and is enough here: a miss costs one mismatched quote inside a
 * rare regex, not a wrong answer about a whole file's structure, because strings do not
 * cross a line end.
 */
export function maskSource(text) {
  const out = text.split('');
  const comments = [];
  const strings = [];
  const n = text.length;
  // One entry per open template interpolation, holding the brace depth inside it.
  const interpolations = [];
  let last = '';
  let lastWord = '';
  let i = 0;

  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ';
  };

  // Scans template text from `from` (just past the backtick or a closing brace of an
  // interpolation). Returns the index to resume code scanning at.
  const template = (from) => {
    let k = from;
    while (k < n) {
      const c = text[k];
      if (c === '\\') {
        k += 2;
        continue;
      }
      if (c === '`') {
        blank(from, k);
        return k + 1;
      }
      if (c === '$' && text[k + 1] === '{') {
        blank(from, k);
        interpolations.push(0);
        return k + 2;
      }
      k++;
    }
    blank(from, n);
    return n;
  };

  const regexMayStart = () =>
    last === '' || '(,=:[!&|?{};+-*%<>~^'.includes(last) || /^(?:return|typeof|case|in|of|void)$/.test(lastWord);

  while (i < n) {
    const c = text[i];
    const d = text[i + 1];

    if (c === '/' && d === '/') {
      let e = text.indexOf('\n', i);
      if (e === -1) e = n;
      comments.push({ start: i, end: e, text: text.slice(i + 2, e) });
      blank(i, e);
      i = e;
      continue;
    }
    if (c === '/' && d === '*') {
      let e = text.indexOf('*/', i + 2);
      e = e === -1 ? n : e + 2;
      comments.push({ start: i, end: e, text: text.slice(i + 2, e) });
      blank(i, e);
      i = e;
      continue;
    }
    if (c === "'" || c === '"') {
      let k = i + 1;
      while (k < n && text[k] !== c && text[k] !== '\n') k += text[k] === '\\' ? 2 : 1;
      const end = Math.min(k, n - 1);
      strings.push({ start: i, end, text: text.slice(i + 1, k) });
      blank(i + 1, k);
      i = k + 1;
      last = c;
      lastWord = '';
      continue;
    }
    if (c === '`') {
      i = template(i + 1);
      last = '`';
      lastWord = '';
      continue;
    }
    if (c === '/' && regexMayStart()) {
      let k = i + 1;
      let inClass = false;
      while (k < n && text[k] !== '\n') {
        if (text[k] === '\\') {
          k += 2;
          continue;
        }
        if (text[k] === '[') inClass = true;
        else if (text[k] === ']') inClass = false;
        else if (text[k] === '/' && !inClass) break;
        k++;
      }
      if (text[k] === '/') {
        blank(i + 1, k);
        i = k + 1;
        last = '/';
        lastWord = '';
        continue;
      }
      // Not a regex after all (a division at the end of a line): fall through as code.
    }
    if (interpolations.length) {
      if (c === '{') interpolations[interpolations.length - 1]++;
      else if (c === '}') {
        if (interpolations[interpolations.length - 1] === 0) {
          interpolations.pop();
          // The brace that closes an interpolation belongs to the template, not the code.
          out[i] = ' ';
          i = template(i + 1);
          last = '`';
          lastWord = '';
          continue;
        }
        interpolations[interpolations.length - 1]--;
      }
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[\w$]/.test(c)) {
      let k = i;
      while (k < n && /[\w$]/.test(text[k])) k++;
      lastWord = text.slice(i, k);
      last = 'a';
      i = k;
      continue;
    }
    last = c;
    lastWord = '';
    i++;
  }

  return { masked: out.join(''), comments, strings };
}

/** Line starts, so a character position can be turned into a 1-based line. */
export function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

export function lineAt(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

const CLOSERS = { '(': ')', '{': '}', '[': ']' };

/** The index of the bracket that closes the one at `open`, or -1 when it never closes. */
export function closeOf(masked, open) {
  let depth = 0;
  for (let k = open; k < masked.length; k++) {
    const c = masked[k];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') {
      depth--;
      if (depth === 0) return masked[k] === CLOSERS[masked[open]] ? k : -1;
    }
  }
  return -1;
}

export function skipSpace(masked, from) {
  let k = from;
  while (k < masked.length && /\s/.test(masked[k])) k++;
  return k;
}
