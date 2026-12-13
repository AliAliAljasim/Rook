// Scans over the text of the vault's notes: links, tags, dates, the map's graph and workflows.
// Everything here works on strings, so it is tested without a vault (test/vaultscan.test.js).

const FENCE = /^\s*(```|~~~)/;
const baseKey = (rel) => rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/i, '').toLowerCase();

// Calls fn(line, index) for every line that is not inside a fenced code block.
function eachLine(text, fn) {
  let fence = null;
  String(text).split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    const f = FENCE.exec(line);
    if (f) { fence = fence ? (line.trim().startsWith(fence) ? null : fence) : f[1]; return; }
    if (!fence) fn(line, i);
  });
}

// ---- links ---------------------------------------------------------------------------
// Resolves a [[link]] to a note the way Obsidian does: full path first, then the name, shortest path winning.
function noteIndex(files) {
  const byBase = new Map(), byPath = new Map();
  for (const f of files) {
    byPath.set(f.rel.replace(/\.md$/i, '').toLowerCase(), f.rel);
    const k = baseKey(f.rel), cur = byBase.get(k);
    if (!cur || f.rel.length < cur.length) byBase.set(k, f.rel);
  }
  return (name) => {
    const n = String(name).split('#')[0].split('|')[0].trim().replace(/\\/g, '/').replace(/\.md$/i, '').toLowerCase();
    if (!n) return null;
    return byPath.get(n) || byBase.get(n.slice(n.lastIndexOf('/') + 1)) || null;
  };
}

// The [[targets]] a note links to, with the line each is on. Code is skipped, and so are links to a
// heading in the same note ([[#Heading]]) and template placeholders ([[{{date}}]]).
function linksIn(text) {
  const out = [];
  eachLine(text, (line, i) => {
    const re = /\[\[([^\]\n]+)\]\]/g, plain = line.replace(/`[^`]*`/g, (c) => ' '.repeat(c.length));
    let m;
    while ((m = re.exec(plain))) {
      const target = m[1].split('|')[0].split('#')[0].trim();
      if (target && !target.includes('{{')) out.push({ target, line: i });
    }
  });
  return out;
}

// ---- tags: #inline ones and those in frontmatter ("tags: [a, b]", "tags: a, b" or a "- a" list) -------
// Lower-cased and without the #. Code, headings and #123-style numbers are not tags.
function tagsIn(text) {
  const out = new Set(), src = String(text || '');
  const add = (t) => { t = String(t).trim().replace(/^#/, '').replace(/^["']|["']$/g, '').toLowerCase(); if (t && !/^\d+$/.test(t) && !/\s/.test(t)) out.add(t); };
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(src);
  if (fm) {
    const lines = fm[1].split(/\r?\n/);
    lines.forEach((l, i) => {
      const m = /^(tags?|aliases)?\s*:\s*(.*)$/i.exec(l);
      if (!m || !/^tags?$/i.test(m[1] || '')) return;
      if (m[2].trim()) m[2].replace(/^\[|\]$/g, '').split(',').forEach(add);
      else for (let k = i + 1; k < lines.length && /^\s*-\s+/.test(lines[k]); k++) add(lines[k].replace(/^\s*-\s+/, ''));
    });
  }
  eachLine(fm ? src.slice(fm[0].length) : src, (line) => {
    const plain = line.replace(/`[^`]*`/g, ' ').replace(/\[\[[^\]]*\]\]/g, ' ').replace(/\]\([^)]*\)/g, ' ');
    for (const m of plain.matchAll(/(?:^|[\s(,])#([\p{L}\p{N}_\/-]+)/gu)) add(m[1]);
  });
  return [...out];
}

// ---- when a note is from, for the map's dated forms -----------------------------------
// In order: a YYYY-MM-DD in the file name (daily notes), a created:/date: field in the frontmatter, then the file's
// own times (birth, else last change). Dates without a time are local midnight. Returns ms, or null.
function noteDate(rel, text, birthtimeMs, mtimeMs) {
  const day = (y, m, d) => { const t = new Date(+y, +m - 1, +d); return t.getMonth() === +m - 1 ? t.getTime() : null; };
  const name = /(\d{4})-(\d{2})-(\d{2})[^/]*$/.exec(String(rel).replace(/\.md$/i, ''));
  const fromName = name && day(name[1], name[2], name[3]);
  if (fromName != null) return fromName;
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || ''));
  if (fm) {
    for (const key of ['created', 'date']) {
      const m = new RegExp('^' + key + '\\s*:\\s*["\']?(\\d{4})-(\\d{2})-(\\d{2})(?:[T ](\\d{2}):(\\d{2}))?', 'im').exec(fm[1]);
      const t = m && day(m[1], m[2], m[3]);
      if (t != null) return t + (m[4] ? (+m[4] * 60 + +m[5]) * 60000 : 0);
    }
  }
  return birthtimeMs > 0 ? birthtimeMs : mtimeMs > 0 ? mtimeMs : null;
}
// A daily-note pattern ("Daily/{YYYY}/{YYYY}-{MM}-{DD}.md", see schedule.dailyRel) as a test for a note's path.
function dailyTest(pattern) {
  if (!pattern) return () => false;
  const tok = { '{YYYY}': '\\d{4}', '{MM}': '\\d{2}', '{DD}': '\\d{2}' };
  const src = String(pattern).split(/(\{YYYY\}|\{MM\}|\{DD\})/).map((p) => tok[p] || p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
  const re = new RegExp('^' + src + '$', 'i');
  return (rel) => re.test(rel);
}

// ---- the map: notes, plus what Obsidian also links to but is not a note -----------------
// notes: [{ rel, text }], others: non-note files (rel paths). Every note is a node (kind 'note'). A link to an
// attachment (![[cover.png]], [[plan.pdf]]) adds that file as kind 'file'; a link nothing answers adds kind 'missing'.
// Each #tag becomes kind 'tag', joined to the notes that use it; each folder becomes kind 'folder', joined to the
// notes directly in it and to its parent folder. The page decides which kinds to show; edges are [i, j] index pairs, each pair once.
// Notes may carry { birthtimeMs, mtimeMs, size }; note nodes then also get t (see noteDate), len (characters, or the
// file size when the text was too big to read) and daily (true when the path fits opts.dailyPattern).
function graph(notes, others = [], opts = {}) {
  const isDaily = dailyTest(opts.dailyPattern);
  const resolve = noteIndex(notes);
  const fileBy = new Map();
  for (const rel of others) {
    const r = rel.replace(/\\/g, '/'), k = r.toLowerCase();
    fileBy.set(k, r);
    const b = k.slice(k.lastIndexOf('/') + 1);
    if (!fileBy.has(b) || r.length < fileBy.get(b).length) fileBy.set(b, r);
  }
  const nodes = notes.map((n) => {
    const i = n.rel.lastIndexOf('/');
    return { id: n.rel, title: n.rel.slice(i + 1).replace(/\.md$/i, ''), folder: i < 0 ? '' : n.rel.slice(0, i + 1), kind: 'note',
      t: noteDate(n.rel, n.text, n.birthtimeMs, n.mtimeMs), len: n.text != null ? n.text.length : n.size || 0, daily: isDaily(n.rel) };
  });
  const idx = new Map(nodes.map((d, i) => [d.id, i]));
  const extra = (id, title, folder, kind) => { if (!idx.has(id)) { idx.set(id, nodes.length); nodes.push({ id, title, folder, kind }); } return idx.get(id); };
  const seen = new Set(), edges = [];
  const join = (i, j) => {
    if (j === i || j == null) return;
    const key = i < j ? i + ':' + j : j + ':' + i;
    if (!seen.has(key)) { seen.add(key); edges.push([i, j]); }
  };
  notes.forEach((n, i) => {
    if (n.text == null) return;
    for (const { target } of linksIn(n.text)) {
      const t = target.replace(/\\/g, '/').trim();
      let j;
      const note = resolve(t);
      if (note) j = idx.get(note);
      else {
        const k = t.toLowerCase(), file = fileBy.get(k) || fileBy.get(k.slice(k.lastIndexOf('/') + 1));
        if (file) { const s = file.lastIndexOf('/'); j = extra(file, file.slice(s + 1), s < 0 ? '' : file.slice(0, s + 1), 'file'); }
        else if (/\.[a-z0-9]{2,5}$/i.test(t) && !/\.md$/i.test(t)) continue; // a missing attachment is not a ghost note
        else { const name = t.slice(t.lastIndexOf('/') + 1).replace(/\.md$/i, ''); j = extra('missing:' + name.toLowerCase(), name, '', 'missing'); }
      }
      join(i, j);
    }
  });
  notes.forEach((n, i) => { if (n.text != null) for (const t of tagsIn(n.text)) join(i, extra('tag:' + t, '#' + t, '', 'tag')); });
  const folderNode = (dir) => { // dir ends with '/'
    const name = dir.slice(0, -1), s = name.lastIndexOf('/');
    const known = idx.has('folder:' + dir), j = extra('folder:' + dir, name.slice(s + 1), name.slice(0, s + 1), 'folder');
    if (!known && s >= 0) join(j, folderNode(name.slice(0, s + 1)));
    return j;
  };
  notes.forEach((n, i) => { if (nodes[i].folder) join(i, folderNode(nodes[i].folder)); });
  return { nodes, edges };
}

// ---- the user's workflows, from the vault's CLAUDE.md ----------------------------------
// Under a "## Workflows" heading, each "### "Trigger" / "Other trigger"" heading is one workflow. Its label and the
// prompt it sends are the first quoted phrase (or the heading itself); the description is the first line under it.
// A phrase with a blank in it ("What do I think about ___?") is not sent at once: `fill` is what goes in the ask box.
function workflowsIn(md) {
  const lines = String(md).replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /^##\s+workflows?\b/i.test(l));
  if (start < 0) return [];
  const out = [];
  let cur = null;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (/^##\s/.test(l)) break;
    const hm = /^###\s+(.+)$/.exec(l);
    if (hm) {
      const quoted = [...hm[1].matchAll(/["“]([^"”]+)["”]/g)].map((m) => m[1].trim());
      const label = (quoted[0] || hm[1].replace(/[*_`#]/g, '')).trim();
      const gap = /_{2,}|…|\.\.\./.exec(label);
      cur = { label, prompt: label, fill: gap ? label.slice(0, gap.index).trimEnd() + ' ' : '', desc: '' };
      out.push(cur);
    } else if (cur && !cur.desc && l.trim() && !/^```/.test(l.trim())) {
      cur.desc = l.trim().replace(/^(\d+[.)]|[-*])\s+/, '').replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1').replace(/[*_`]/g, '').slice(0, 140);
    }
  }
  return out.slice(0, 12);
}

module.exports = { noteDate, dailyTest, tagsIn, noteIndex, linksIn, baseKey, graph, workflowsIn };
