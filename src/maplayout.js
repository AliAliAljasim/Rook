// Layouts for the map's forms (3D: Planet, Shells, Mind; flat: Wheel, Calendar, Clusters) and the Lens's numbers.
// Pure: no DOM, so it runs under node for the tests and in the page as window.RookLayout. Positions are unit-ish
// 3D coordinates (the planet's radius is 0.82) in Float32Arrays of n * 3; the renderer projects and scales them.
// Randomness is seeded, so the same vault always takes the same shape.
(function (root) {
  const DAY = 864e5;

  // ---- colours -------------------------------------------------------------------------
  // One warm family around Rook's amber, each step also differing in lightness. Folders get them by note count; the
  // folder that holds the daily notes always gets the daily colour. The light theme uses darker steps, so the points
  // read on the light background without glow.
  const PALETTE = {
    dark: { c0: '#E0A458', c1: '#D9693A', c2: '#F4D9A6', c3: '#A8957C', c4: '#C2452F', c5: '#E8998A', daily: '#E8998A', other: '#6E675E', home: '#F6F1EA' },
    light: { c0: '#B5781F', c1: '#B44F1E', c2: '#9A7A3C', c3: '#7B6A54', c4: '#9E321F', c5: '#BE6556', daily: '#BE6556', other: '#A0978A', home: '#2A2622' }
  };
  const SLOTS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'];
  const palette = (theme) => PALETTE[theme === 'light' ? 'light' : 'dark'];

  // A seeded random source (mulberry32) and a normal sample from it.
  function rng(seed) {
    let a = seed >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    r.gauss = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    return r;
  }
  const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const kindOf = (d) => d.kind || 'note';

  // The top-level folder a node belongs to: '' for notes at the vault's root, '~' for tags and missing notes.
  function topOf(d) {
    const k = kindOf(d);
    if (k === 'tag' || k === 'missing') return '~';
    const path = k === 'folder' ? String(d.id).replace(/^folder:/, '') : d.folder || '';
    return path.split('/')[0] || '';
  }

  // ---- groups: top-level folders, by note count ---------------------------------------
  // Returns { list: [{ key, label, slot, n, daily }], of: Int32Array (node -> list index) }. Up to six folders get
  // their own colour; the rest fold into "Other folders". Notes at the root are "Vault"; tags and missing notes come last.
  function groups(nodes) {
    const count = new Map(), dailyIn = new Map();
    nodes.forEach((d) => {
      const g = topOf(d);
      if (g === '' || g === '~' || kindOf(d) !== 'note') return;
      count.set(g, (count.get(g) || 0) + 1);
      if (d.daily) dailyIn.set(g, (dailyIn.get(g) || 0) + 1);
    });
    let dailyKey = null;
    for (const [g, k] of dailyIn) if (!dailyKey || k > dailyIn.get(dailyKey)) dailyKey = g;
    const ranked = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b));
    // Folders that hold only folders (no notes directly or below) still have a key, from their folder node.
    nodes.forEach((d) => { const g = topOf(d); if (g && g !== '~' && !count.has(g)) { count.set(g, 0); ranked.push(g); } });
    const own = dailyKey ? ranked.filter((g) => g !== dailyKey).slice(0, 5) : ranked.slice(0, 6);
    const list = [];
    let slot = 0;
    for (const g of ranked) if (g === dailyKey || own.includes(g)) list.push({ key: g, label: g, slot: g === dailyKey ? 'daily' : SLOTS[slot++], n: 0, daily: g === dailyKey });
    // keep the coloured folders in count order, with the daily folder where its count puts it
    const at = new Map(list.map((x, i) => [x.key, i]));
    const otherKeys = ranked.filter((g) => !at.has(g));
    const extra = (key, label, s) => { at.set(key, list.length); list.push({ key, label, slot: s, n: 0, daily: false }); return at.get(key); };
    const of = new Int32Array(nodes.length);
    nodes.forEach((d, i) => {
      const g = topOf(d);
      let gi = at.get(g);
      if (gi == null) gi = g === '' ? extra('', 'Vault', 'home') : g === '~' ? extra('~', 'Tags and missing notes', 'other') : (at.has('~other') ? at.get('~other') : extra('~other', 'Other folders', 'other'));
      of[i] = gi;
      if (kindOf(d) === 'note') list[gi].n++;
    });
    if (otherKeys.length && at.has('~other')) list[at.get('~other')].folders = otherKeys;
    // the order the Lens lists them in: coloured folders by size, then the catch-alls
    const order = list.map((x, i) => i).sort((a, b) => rank(list[a]) - rank(list[b]) || list[b].n - list[a].n);
    const remap = new Int32Array(list.length); order.forEach((old, i) => { remap[old] = i; });
    return { list: order.map((i) => list[i]), of: of.map((g) => remap[g]) };
  }
  const rank = (x) => (x.key === '~other' ? 1 : x.key === '' ? 2 : x.key === '~' ? 3 : 0);

  // ---- roles and hubs --------------------------------------------------------------
  // daily: a dated daily note (rings, the spine). loose: root notes, other folders, tags and missing notes (they
  // drift or float). topic: everything else, in its folder's continent, shell or lobe.
  function roles(nodes, G) {
    return nodes.map((d, i) => {
      if (d.daily && d.t != null) return 'daily';
      const g = G.list[G.of[i]];
      return g.slot === 'other' || g.slot === 'home' ? 'loose' : 'topic';
    });
  }
  // The most linked notes get names on the map: a handful, more in a bigger vault. Only links between notes count,
  // so a folder or tag (joined to every note in it) does not crowd out the notes the user links to most.
  function hubs(nodes, edges) {
    const deg = new Int32Array(nodes.length);
    for (const [a, b] of edges) if (kindOf(nodes[a]) === 'note' && kindOf(nodes[b]) === 'note') { deg[a]++; deg[b]++; }
    const want = Math.max(6, Math.min(16, Math.round(nodes.length / 40)));
    const idx = nodes.map((_, i) => i).filter((i) => deg[i] >= 3).sort((a, b) => deg[b] - deg[a] || a - b).slice(0, want);
    const out = new Uint8Array(nodes.length); idx.forEach((i) => { out[i] = 1; });
    return out;
  }
  function degrees(n, edges) { const deg = new Int32Array(n); for (const [a, b] of edges) { deg[a]++; deg[b]++; } return deg; }

  // Evenly spread directions for k continents or lobes (a Fibonacci sphere), turned so the first faces the viewer.
  function directions(k) {
    const out = [];
    for (let i = 0; i < k; i++) {
      const y = k === 1 ? 0.3 : 1 - (i + 0.5) / k * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963 + 1.2;
      out.push([Math.cos(a) * r, y * 0.8, Math.sin(a) * r]);
    }
    return out;
  }

  // ---- the forms ---------------------------------------------------------------------
  const PR = 0.82; // the planet's radius

  function planet(nodes, ctx) {
    const { G, role, hub } = ctx, r = rng(101), P = new Float32Array(nodes.length * 3);
    const put = (i, x, y, z) => { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; };
    const topicGroups = [...new Set(nodes.map((_, i) => (role[i] === 'topic' ? G.of[i] : -1)).filter((g) => g >= 0))].sort((a, b) => a - b);
    const dir = new Map(directions(topicGroups.length).map((v, k) => [topicGroups[k], v]));
    const years = ctx.years, y0 = years[0], step = Math.min(0.17, 0.55 / Math.max(1, years.length - 1));
    nodes.forEach((d, i) => {
      if (role[i] === 'daily') {
        const dt = new Date(d.t), y = dt.getFullYear(), doy = (d.t - new Date(y, 0, 1).getTime()) / DAY;
        const a = doy / 365.25 * Math.PI * 2, rr = 1.2 + (y - y0) * step + (r() - 0.5) * 0.05, x = Math.cos(a) * rr, z = Math.sin(a) * rr, tilt = 0.38;
        return put(i, x, -Math.sin(tilt) * z + (r() - 0.5) * 0.02, Math.cos(tilt) * z);
      }
      if (role[i] === 'loose') { const [x, y, z] = norm(r.gauss(), r.gauss(), r.gauss()), rr = 1.85 + r() * 0.3; return put(i, x * rr, y * rr, z * rr); }
      const c = dir.get(G.of[i]), s = hub[i] ? 0.12 : 0.34;
      const [x, y, z] = norm(c[0] + r.gauss() * s, c[1] + r.gauss() * s, c[2] + r.gauss() * s), rr = PR * (hub[i] ? 1.05 : 1 + r() * 0.02);
      put(i, x * rr, y * rr, z * rr);
    });
    return P;
  }

  // One sphere per folder, the smallest at the core; daily notes outside them, loose notes outermost.
  function shells(nodes, ctx) {
    const { G, role } = ctx, P = new Float32Array(nodes.length * 3);
    const shellOf = nodes.map((_, i) => (role[i] === 'loose' ? 'loose' : role[i] === 'daily' ? 'daily' : G.list[G.of[i]].daily ? 'daily' : G.of[i]));
    const members = new Map();
    shellOf.forEach((s, i) => { if (!members.has(s)) members.set(s, []); members.get(s).push(i); });
    const topics = [...members.keys()].filter((s) => typeof s === 'number').sort((a, b) => members.get(a).length - members.get(b).length || a - b);
    const order = [...topics, ...(members.has('daily') ? ['daily'] : []), ...(members.has('loose') ? ['loose'] : [])];
    const radii = order.map((_, k) => (order.length === 1 ? 0.8 : 0.32 + k * (1.42 - 0.32) / (order.length - 1)));
    const list = order.map((s, k) => ({ r: radii[k], slot: s === 'daily' ? 'daily' : s === 'loose' ? 'other' : G.list[s].slot, group: typeof s === 'number' ? s : s === 'daily' ? G.list.findIndex((g) => g.daily) : -1, n: members.get(s).filter((i) => kindOf(nodes[i]) === 'note').length }));
    order.forEach((s, k) => {
      const m = members.get(s), rr = radii[k];
      m.forEach((i, j) => {
        const y = 1 - (j + 0.5) / m.length * 2, rad = Math.sqrt(1 - y * y), a = j * 2.399963;
        P[i * 3] = Math.cos(a) * rad * rr; P[i * 3 + 1] = y * rr; P[i * 3 + 2] = Math.sin(a) * rad * rr;
      });
    });
    return { P, list };
  }

  // Topic folders are lobes of two hemispheres; daily notes run down a spine, newest at the top; a folder of
  // clippings branches off the spine like nerves; loose notes float around.
  const LOBES = [[0, 0.2, 1], [0, 1, -0.1], [0, 0.1, -1], [1, -0.55, 0.2], [0.4, 0.6, 0.7], [0.4, 0.6, -0.7]];
  const SPINE_TOP = 0.12, SPINE_LEN = 1.55;
  const spineAt = (u) => { const y = SPINE_TOP - u * SPINE_LEN; return [Math.sin(y * 2.2) * 0.06, y, -0.1 + Math.sin(y * 3.1) * 0.05]; }; // u: 0 top, 1 bottom
  function mind(nodes, ctx) {
    const { G, role, hub } = ctx, r = rng(202), P = new Float32Array(nodes.length * 3);
    const put = (i, x, y, z) => { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; };
    const BC = [0, 0.6, 0], ER = [0.78, 0.56, 0.72];
    const nerve = (gi) => /clip/i.test(G.list[gi].label);
    const topicGroups = [...new Set(nodes.map((_, i) => (role[i] === 'topic' && !nerve(G.of[i]) ? G.of[i] : -1)).filter((g) => g >= 0))].sort((a, b) => a - b);
    const lobe = new Map(topicGroups.map((g, k) => [g, LOBES[k % LOBES.length]]));
    const daily = nodes.map((_, i) => i).filter((i) => role[i] === 'daily').sort((a, b) => nodes[a].t - nodes[b].t || a - b);
    nodes.forEach((d, i) => {
      if (role[i] === 'daily') return;
      if (role[i] === 'loose') { const [x, y, z] = norm(r.gauss(), r.gauss() * 0.6, r.gauss()), rr = 0.95 + r() * 0.35; return put(i, x * rr, BC[1] + y * rr, z * rr); }
      if (nerve(G.of[i])) {
        const u = 0.1 + r() * 0.85, [x, y, z] = spineAt(u), a = r() * Math.PI * 2, len = 0.18 + r() * 0.42;
        return put(i, x + Math.cos(a) * len, y - len * 0.35, z + Math.sin(a) * len);
      }
      const L = lobe.get(G.of[i]), side = r() < 0.5 ? -1 : 1;
      let [x, y, z] = norm(L[0] * side + r.gauss() * 0.5 + side * 0.35, L[1] + r.gauss() * 0.45, L[2] + r.gauss() * 0.45);
      const depth = hub[i] ? 0.55 : 0.8 + r() * 0.2;
      x = x * ER[0] * depth; y = y * ER[1] * depth; z = z * ER[2] * depth;
      x += Math.sign(x || side) * 0.035; // the gap between the hemispheres
      y += Math.sin(x * 14 + z * 9) * 0.025; // folds
      put(i, BC[0] + x, BC[1] + y, BC[2] + z);
    });
    daily.forEach((i, k) => {
      const u = 1 - k / Math.max(1, daily.length - 1), [x, y, z] = spineAt(u), a = r() * Math.PI * 2, rr = 0.025 + Math.abs(r.gauss()) * 0.02;
      put(i, x + Math.cos(a) * rr, y, z + Math.sin(a) * rr);
    });
    return P;
  }

  // ---- specks: tiny points around each note, more for longer notes, so the forms read as dense clouds ----------
  const lenBucket = (len) => Math.min(15, Math.round(Math.log2(1 + (len || 0) / 80) * 2.2));
  function specks(nodes, cap = 4000) {
    const r = rng(303), want = nodes.map((d) => (kindOf(d) === 'note' ? Math.min(5, Math.ceil(lenBucket(d.len) / 3)) : 0));
    const total = want.reduce((a, b) => a + b, 0), k = total > cap ? cap / total : 1;
    const out = [];
    want.forEach((w, i) => { const m = Math.floor(w * k + (k < 1 ? r() : 0)); for (let j = 0; j < m; j++) out.push(i, r.gauss() * 0.018, r.gauss() * 0.018, r.gauss() * 0.018); });
    return new Float32Array(out.slice(0, cap * 4));
  }
  // Dust on the planet's surface.
  function dust(count = 1600) {
    const r = rng(404), out = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) { const [x, y, z] = norm(r.gauss(), r.gauss(), r.gauss()); out[k * 3] = x * PR * 0.995; out[k * 3 + 1] = y * PR * 0.995; out[k * 3 + 2] = z * PR * 0.995; }
    return out;
  }

  // ---- numbers for the Lens --------------------------------------------------------------
  const isNote = (d) => kindOf(d) === 'note';
  // Which nodes a list of targets means. A target is a group's key (a top-level folder, '' for the root), a folder
  // path ending in '/', or a note's path or name; case does not matter, and Rook may leave off the '/' or '.md'.
  function pick(nodes, G, targets) {
    const out = new Set(), want = (targets || []).map((t) => String(t).toLowerCase());
    if (!want.length) return out;
    const keys = new Set(G.list.map((g) => g.key.toLowerCase()));
    nodes.forEach((d, i) => {
      const key = G.list[G.of[i]].key.toLowerCase(), id = String(d.id).toLowerCase(), title = String(d.title || '').toLowerCase();
      const dir = (kindOf(d) === 'folder' ? id.replace(/^folder:/, '') : String(d.folder || '')).toLowerCase();
      const hit = want.some((t) => t === key || (t && (dir.startsWith(t.endsWith('/') ? t : t + '/') || (!keys.has(t) && isNote(d) && (id === t || id === t + '.md' || title === t)))));
      if (hit) out.add(d.id);
    });
    return out;
  }
  // Isolating groups: notes in them, links between two of them, and links from one of them to a note elsewhere.
  // Only links between notes count: tag and folder joins are drawn but are not the user's links.
  function isolation(nodes, edges, ids) {
    const inSet = (i) => ids.has(nodes[i].id);
    let n = 0, inner = 0, out = 0;
    nodes.forEach((d, i) => { if (isNote(d) && inSet(i)) n++; });
    for (const [a, b] of edges) {
      if (!isNote(nodes[a]) || !isNote(nodes[b])) continue;
      const ia = inSet(a), ib = inSet(b);
      if (ia && ib) inner++; else if (ia || ib) out++;
    }
    return { n, inner, out };
  }
  // The month of the year with the most notes (all years together).
  function busiestMonth(nodes) {
    const c = new Array(12).fill(0);
    for (const d of nodes) if (isNote(d) && d.t != null) c[new Date(d.t).getMonth()]++;
    let m = 0; for (let k = 1; k < 12; k++) if (c[k] > c[m]) m = k;
    return { month: m, n: c[m], byMonth: c };
  }
  // Days written: daily notes if the vault keeps them, else any dated note. The longest run of days in a row.
  const dayKey = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  function writingDays(nodes) {
    const daily = nodes.filter((d) => d.daily && d.t != null);
    const src = daily.length ? daily : nodes.filter((d) => isNote(d) && d.t != null);
    const days = [...new Set(src.map((d) => dayKey(d.t)))].sort((a, b) => a - b);
    let best = { len: 0, from: null, to: null }, start = 0;
    for (let k = 0; k < days.length; k++) {
      // the next calendar day, by date rather than by adding 24 hours, so clock changes do not break a run
      if (k > 0) { const p = new Date(days[k - 1]); if (new Date(p.getFullYear(), p.getMonth(), p.getDate() + 1).getTime() !== days[k]) start = k; }
      if (k - start + 1 > best.len) best = { len: k - start + 1, from: days[start], to: days[k] };
    }
    return { days: days.length, fromDaily: daily.length > 0, run: best };
  }
  // Links between daily notes and each folder: which folder the days feed most.
  function dailyFeeds(nodes, edges, G) {
    const c = new Map();
    for (const [a, b] of edges) {
      if (!isNote(nodes[a]) || !isNote(nodes[b])) continue;
      for (const [x, y] of [[a, b], [b, a]]) if (nodes[x].daily && !nodes[y].daily) c.set(G.of[y], (c.get(G.of[y]) || 0) + 1);
    }
    let best = null; for (const [g, k] of c) if (best == null || k > c.get(best)) best = g;
    return best == null ? null : { group: best, links: c.get(best), total: [...c.values()].reduce((x, y) => x + y, 0) };
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fmt = (n) => Number(n).toLocaleString('en-GB');
  const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many || one + 's'}`;
  const listNames = (a) => (a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

  // The Lens's question and answer for a form, or for highlighted notes (iso: { ids, label }).
  function answer(form, L, iso) {
    const { G, nodes, edges } = L;
    if (iso) {
      const s = isolation(nodes, edges, iso.ids);
      return { q: 'Highlighted: ' + iso.label,
        a: `${plural(s.n, 'note')}, ${plural(s.inner, 'link')} between them and ${fmt(s.out)} reaching other notes.`, stats: s };
    }
    const named = G.list.filter((g) => g.slot !== 'other' && g.slot !== 'home');
    if (form === 'planet') {
      const loose = L.role.filter((x, i) => x === 'loose' && isNote(nodes[i])).length, ys = L.years;
      const rings = !ys.length ? 'There are no daily notes for rings yet.'
        : ys.length === 1 ? `Daily notes form a ring for ${ys[0]}.` : `Daily notes form the rings, one ring a year, ${ys[0]} on the inside.`;
      return { q: 'Where does your writing live?', a: `Folders are continents. ${rings}${loose ? ` ${plural(loose, 'loose note')} ${loose === 1 ? 'drifts' : 'drift'} in orbit.` : ''}` };
    }
    if (form === 'shells') {
      const s = L.shells.filter((x) => x.group >= 0);
      if (!s.length) return { q: 'How big is each folder?', a: 'Your notes sit at the vault’s top level, so there is one shell.' };
      const core = s[0], wide = s[s.length - 1];
      return { q: 'How big is each folder?', a: core === wide ? `${G.list[core.group].label} is the only shell, with ${plural(core.n, 'note')}.`
        : `${G.list[core.group].label} is the core, with ${plural(core.n, 'note')}. ${G.list[wide.group].label} is the widest shell, with ${fmt(wide.n)}.` };
    }
    if (form === 'mind') {
      const f = dailyFeeds(nodes, edges, G);
      if (!L.role.includes('daily')) return { q: 'How do your days feed your thinking?', a: 'The spine is for daily notes, and Rook found none yet. Your folders form the two halves.' };
      return { q: 'How do your days feed your thinking?', a: 'The spine is your timeline, newest at the top.' + (f ? ` ${plural(f.links, 'link')} ${f.links === 1 ? 'runs' : 'run'} from daily notes into ${G.list[f.group].label}.` : ' No daily note links to a folder yet.') };
    }
    if (form === 'wheel') {
      const b = busiestMonth(nodes);
      return { q: 'When in the year do you write?', a: b.n ? `${MONTHS[b.month]} is your busiest month, with ${plural(b.n, 'note')}.` : 'None of your notes have a date yet.' };
    }
    if (form === 'calendar') {
      const w = writingDays(nodes);
      return { q: 'Which days did you write?', a: !w.days ? 'None of your notes have a date yet.'
        : `You wrote ${w.fromDaily ? 'a daily note ' : ''}on ${plural(w.days, 'day')}. Your longest run was ${plural(w.run.len, 'day')} in a row.` };
    }
    if (form === 'clusters') {
      const q = 'Which folders talk to each other?', [first, second] = folderLinks(nodes, edges, G);
      if (!first) return { q, a: 'No links run from one folder to another yet.' };
      const pair = (x) => `${G.list[x.a].label} and ${G.list[x.b].label}`;
      return { q, a: `${pair(first)} are linked the most, with ${plural(first.n, 'link')} between them.` + (second ? ` Then ${pair(second)}, with ${fmt(second.n)}.` : '') };
    }
    // web
    const deg = new Int32Array(nodes.length); // links between notes only
    for (const [a, b] of edges) if (isNote(nodes[a]) && isNote(nodes[b])) { deg[a]++; deg[b]++; }
    let top = -1; deg.forEach((k, i) => { if (isNote(nodes[i]) && (top < 0 || k > deg[top])) top = i; });
    return { q: 'Which notes hold your vault together?', a: top >= 0 && deg[top] ? `${nodes[top].title} is the most linked note, with ${plural(deg[top], 'link')}. ${named.length ? `Your biggest folder is ${named[0].label}.` : ''}`.trim() : 'No notes link to each other yet.' };
  }

  // ---- the flat forms: Wheel, Calendar, Clusters -----------------------------------------
  // Each returns positions in its own flat units around (0, 0): P[i*2], P[i*2+1], shown[i] (0 when the form has no
  // place for that node), bounds, and whatever the renderer draws behind the points.
  const dated = (d) => isNote(d) && d.t != null;
  const yearOf = (t) => new Date(t).getFullYear();
  // How far through its year a moment is, 0 to 1, by calendar date.
  function yearPart(t) {
    const d = new Date(t), y = d.getFullYear(), from = new Date(y, 0, 1).getTime(), to = new Date(y + 1, 0, 1).getTime();
    return (t - from) / (to - from);
  }
  const inFolderRing = (g) => g.slot !== 'other' && g.slot !== 'home';

  // One ring per coloured folder, notes placed at their day of the year. What has no ring or no date drifts outside.
  const WHEEL_IN = 92, WHEEL_OUT = 366;
  function wheel(L) {
    const { nodes, G, hub } = L, r = rng(505), P = new Float32Array(nodes.length * 2), shown = new Uint8Array(nodes.length);
    // the daily notes, usually the most, get the outermost ring, where there is room for them
    const ringGroups = G.list.map((g, i) => i).filter((i) => inFolderRing(G.list[i]) && G.list[i].n).sort((a, b) => (G.list[a].daily ? 1 : 0) - (G.list[b].daily ? 1 : 0));
    const rw = (WHEEL_OUT - WHEEL_IN) / Math.max(1, ringGroups.length);
    const rings = ringGroups.map((g, k) => ({ group: g, r0: WHEEL_IN + k * rw, r1: WHEEL_IN + (k + 1) * rw, counts: new Array(12).fill(0) }));
    const ringOf = new Map(rings.map((x) => [x.group, x]));
    nodes.forEach((d, i) => {
      const kind = kindOf(d);
      if (kind === 'tag' || kind === 'folder') return; // the rings and colours already show folders
      shown[i] = 1;
      const ring = dated(d) ? ringOf.get(G.of[i]) : null;
      let a, rad;
      if (ring) {
        ring.counts[new Date(d.t).getMonth()]++;
        a = yearPart(d.t) * Math.PI * 2 - Math.PI / 2;
        rad = hub[i] ? (ring.r0 + ring.r1) / 2 : ring.r0 + Math.min(4, rw / 4) + r() * Math.max(0, rw - 8);
      } else { a = r() * Math.PI * 2; rad = WHEEL_OUT + 20 + r() * 14; }
      P[i * 2] = Math.cos(a) * rad; P[i * 2 + 1] = Math.sin(a) * rad;
    });
    const max = Math.max(1, ...rings.flatMap((x) => x.counts)), e = WHEEL_OUT + 64;
    return { P, shown, rings, max, bounds: { x0: -e, y0: -e, x1: e, y1: e } };
  }

  // One block per year that has notes, one cell per day, weeks across and Sunday on top.
  const STEP = 17, CELL = 13.5, BLOCK = 7 * STEP, YEAR_GAP = 40;
  function calendar(L, now = Date.now()) {
    const { nodes, edges, G } = L, P = new Float32Array(nodes.length * 2), shown = new Uint8Array(nodes.length);
    const years = [...new Set(nodes.filter(dated).map((d) => yearOf(d.t)))].sort((a, b) => a - b);
    const width = 53 * STEP, height = Math.max(0, years.length * (BLOCK + YEAR_GAP) - YEAR_GAP), x0 = -width / 2, y0 = -height / 2;
    const top = new Map(years.map((y, k) => [y, y0 + k * (BLOCK + YEAR_GAP)]));
    // the cell of a date: counted in calendar days, so a clock change never moves a note to the next square
    const cellAt = (t) => {
      const d = new Date(t), y = d.getFullYear();
      const day = Math.round((Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 1)) / DAY), k = day + new Date(y, 0, 1).getDay();
      return [x0 + Math.floor(k / 7) * STEP, top.get(y) + (k % 7) * STEP];
    };
    const cells = [], byDay = new Map();
    for (const y of years) for (let t = new Date(y, 0, 1); t.getFullYear() === y; t = new Date(y, t.getMonth(), t.getDate() + 1)) {
      const [x, yy] = cellAt(t.getTime()), cell = { t: t.getTime(), x, y: yy, future: t.getTime() > now, members: [] };
      cells.push(cell); byDay.set(cell.t, cell);
    }
    nodes.forEach((d, i) => {
      if (!dated(d)) return;
      const cell = byDay.get(dayKey(d.t));
      cell.members.push(i); shown[i] = 1;
      P[i * 2] = cell.x + CELL / 2; P[i * 2 + 1] = cell.y + CELL / 2;
    });
    const w = writingDays(nodes), run = [];
    if (w.run.len > 1) for (let t = new Date(w.run.from); t.getTime() <= w.run.to; t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)) {
      const cell = byDay.get(t.getTime()); if (cell) run.push(cell);
    }
    // links between days more than a week apart, leaving out the hubs: more than that would only bury the grid
    const arcs = edges.filter(([a, b]) => shown[a] && shown[b] && !L.hub[a] && !L.hub[b] && Math.abs(dayKey(nodes[a].t) - dayKey(nodes[b].t)) >= 7 * DAY);
    const months = years.length ? MONTHS.map((m, k) => ({ label: m.slice(0, 3), x: cellAt(new Date(years[0], k, 1).getTime())[0] })) : [];
    // the folder that wrote most of a day colours it
    for (const c of cells) if (c.members.length) {
      const n = new Map(); for (const i of c.members) n.set(G.of[i], (n.get(G.of[i]) || 0) + 1);
      c.group = [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    }
    return { P, shown, cells, run, arcs, months, years: years.map((y) => ({ year: y, y: top.get(y) })), size: CELL, step: STEP,
      bounds: { x0: x0 - 70, y0: y0 - 34, x1: x0 + 54 * STEP, y1: y0 + height + 6 } };
  }

  // Links between notes in different folders, counted per pair of folders, most first.
  function folderLinks(nodes, edges, G) {
    const n = new Map();
    for (const [x, y] of edges) {
      if (!isNote(nodes[x]) || !isNote(nodes[y])) continue;
      const a = Math.min(G.of[x], G.of[y]), b = Math.max(G.of[x], G.of[y]);
      if (a === b || G.list[a].slot === 'home' || G.list[b].slot === 'home') continue; // a note at the root is not a folder
      const key = a + ':' + b; n.set(key, { a, b, n: (n.get(key) ? n.get(key).n : 0) + 1 });
    }
    return [...n.values()].sort((p, q) => q.n - p.n || p.a - q.a || p.b - q.b);
  }

  // One cloud per folder: the daily notes in the middle, the others around them, spaced by their size.
  function clusters(L) {
    const { nodes, G, hub } = L, r = rng(606), P = new Float32Array(nodes.length * 2), shown = new Uint8Array(nodes.length).fill(1);
    const members = G.list.map(() => []);
    nodes.forEach((d, i) => members[G.of[i]].push(i));
    const size = (g) => 14 + Math.sqrt(members[g].length) * 5.2;
    const used = G.list.map((g, i) => i).filter((i) => members[i].length);
    const centre = used.find((i) => G.list[i].daily) ?? (used.length === 1 ? used[0] : null);
    const around = used.filter((i) => i !== centre);
    const widest = Math.max(0, ...around.map(size));
    const need = around.reduce((a, g) => a + size(g) * 2.7 + 40, 0) / (Math.PI * 2);
    const R = Math.max(230, need, widest * 1.4 + (centre == null ? 0 : size(centre) * 1.4) + 60);
    const clouds = [], at = new Map();
    const place = (g, x, y) => { const c = { group: g, x, y, s: size(g), n: members[g].filter((i) => isNote(nodes[i])).length }; clouds.push(c); at.set(g, c); };
    if (centre != null) place(centre, 0, 0);
    around.forEach((g, k) => { const a = k / around.length * Math.PI * 2 - Math.PI * 0.72; place(g, Math.cos(a) * R * 1.3, Math.sin(a) * R * 0.9); });
    for (const c of clouds) for (const i of members[c.group]) {
      const core = hub[i] ? 0.25 : 1;
      P[i * 2] = c.x + r.gauss() * c.s * core; P[i * 2 + 1] = c.y + r.gauss() * c.s * 0.82 * core;
    }
    const bounds = clouds.reduce((b, c) => ({ x0: Math.min(b.x0, c.x - c.s * 2.4), y0: Math.min(b.y0, c.y - c.s * 2 - 24),
      x1: Math.max(b.x1, c.x + c.s * 2.4), y1: Math.max(b.y1, c.y + c.s * 2 + 24) }), { x0: 0, y0: 0, x1: 0, y1: 0 });
    return { P, shown, clouds, bounds };
  }

  // What every form starts from: folders, degrees, hubs and roles for the map's nodes and edges.
  function base(data) {
    const nodes = data.nodes, edges = data.edges, G = groups(nodes), deg = degrees(nodes.length, edges), hub = hubs(nodes, edges), role = roles(nodes, G);
    const years = [...new Set(nodes.filter((d, i) => role[i] === 'daily').map((d) => new Date(d.t).getFullYear()))].sort((a, b) => a - b);
    const links = new Int32Array(nodes.length); // between notes only: what names and the Lens count
    for (const [a, b] of edges) if (isNote(nodes[a]) && isNote(nodes[b])) { links[a]++; links[b]++; }
    return { nodes, edges, G, deg, links, hub, role, years };
  }
  // Everything the 3D renderer needs, from the map's nodes ({ id, title, folder, kind, t, len, daily }) and edges.
  function layout(data) {
    const L = base(data), { nodes } = L;
    const sh = shells(nodes, L);
    L.R = { planet: planet(nodes, L), shells: sh.P, mind: mind(nodes, L) };
    L.shells = sh.list;
    L.SP = specks(nodes);
    L.DUST = dust();
    return L;
  }

  const api = { PALETTE, palette, groups, topOf, roles, hubs, base, layout, planet, shells, mind, wheel, calendar, clusters, folderLinks, specks, pick, listNames, isolation, busiestMonth, writingDays, dailyFeeds, answer, lenBucket, spineAt, PR, MONTHS, FORMS3D: ['planet', 'shells', 'mind'] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RookLayout = api;
})(typeof window !== 'undefined' ? window : globalThis);
