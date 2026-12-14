/* ═══════════════ Editor: which text is a comment ═══════════════ */

// Comment colouring (2026-12-14, grilled Q1–Q10): the mirror paints `#`
// comments and own-line triple-quoted docstrings grey. Everything else stays
// code, other strings included, so a `#` inside a string is code and an
// assigned `x = """..."""` is data. Each line becomes [text, isComment]
// pieces that join back to the line exactly: the textarea's caret sits on
// these letters, so not one character may move.

// A docstring starts its own line: indent, an optional r prefix, then """ or '''.
// shortcut: brackets are not tracked, so a """ that starts its own line inside
// print( ... ) is greyed too; and an f-string that reuses its own quote inside
// {...} (Python 3.12+) ends early. Track bracket depth and f-string {...} if
// either shows up in real code.
const DOC_START = /^(\s*)([rR]?)("""|''')/;

// Index just past the closing `delim` at or after `from`, or -1 if the line
// has none, or -2 if a final backslash carries the string to the next line.
// A backslash escapes the next character, so \" never closes.
function closeAt(line, delim, from) {
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') {
      if (i === line.length - 1) return -2;
      i++;
    } else if (line.startsWith(delim, i)) return i + delim.length;
  }
  return -1;
}

export function commentParts(lines) {
  let open = null;   // a triple-quoted string left open by an earlier line: { delim, doc }
  return lines.map((line) => {
    const parts = [];
    const add = (text, isComment) => {
      if (!text) return;
      const last = parts[parts.length - 1];
      if (last && last[1] === isComment) last[0] += text;
      else parts.push([text, isComment]);
    };
    let i = 0;
    if (open) {
      const end = closeAt(line, open.delim, 0);
      add(end < 0 ? line : line.slice(0, end), open.doc);
      if (end < 0) {
        if (end === -1 && open.delim.length === 1) open = null;   // "..." without \ ends with its line
        return parts;
      }
      open = null;
      i = end;
    } else {
      const m = DOC_START.exec(line);
      if (m) {
        add(m[1], false);
        const start = m[1].length;
        const end = closeAt(line, m[3], start + m[2].length + 3);
        add(line.slice(start, end < 0 ? line.length : end), true);
        if (end < 0) { open = { delim: m[3], doc: true }; return parts; }
        i = end;
      }
    }
    // Code from here: step over strings, so only a # outside them starts a comment.
    const from = i;
    while (i < line.length) {
      const ch = line[i];
      if (ch === '#') {
        add(line.slice(from, i), false);
        add(line.slice(i), true);
        return parts;
      }
      if (ch === '"' || ch === "'") {
        const triple = ch.repeat(3);
        const delim = line.startsWith(triple, i) ? triple : ch;
        const end = closeAt(line, delim, i + delim.length);
        if (end === -2 || (end < 0 && delim === triple)) open = { delim, doc: false };
        i = end < 0 ? line.length : end;   // an unclosed "..." runs to the end of its line
        continue;
      }
      i++;
    }
    add(line.slice(from), false);
    return parts;
  });
}
