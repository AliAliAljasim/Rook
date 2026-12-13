const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/maplayout');

const day = (y, m, d) => new Date(y, m - 1, d).getTime();
// A small vault: two topic folders, daily notes, a root note, a tag and a folder node.
const nodes = [
  { id: 'Projects/a.md', title: 'a', folder: 'Projects/', kind: 'note', t: day(2025, 1, 4), len: 900 }, // 0
  { id: 'Projects/b.md', title: 'b', folder: 'Projects/', kind: 'note', t: day(2025, 3, 2), len: 50 }, // 1
  { id: 'Projects/sub/c.md', title: 'c', folder: 'Projects/sub/', kind: 'note', t: day(2025, 3, 9), len: 0 }, // 2
  { id: 'Areas/d.md', title: 'd', folder: 'Areas/', kind: 'note', t: day(2024, 3, 1), len: 4000 }, // 3
  { id: 'Daily/2025-01-02.md', title: '2025-01-02', folder: 'Daily/', kind: 'note', t: day(2025, 1, 2), daily: true }, // 4
  { id: 'Daily/2025-01-03.md', title: '2025-01-03', folder: 'Daily/', kind: 'note', t: day(2025, 1, 3), daily: true }, // 5
  { id: 'Daily/2024-12-31.md', title: '2024-12-31', folder: 'Daily/', kind: 'note', t: day(2024, 12, 31), daily: true }, // 6
  { id: 'Daily/2025-01-10.md', title: '2025-01-10', folder: 'Daily/', kind: 'note', t: day(2025, 1, 10), daily: true }, // 7
  { id: 'Home.md', title: 'Home', folder: '', kind: 'note', t: day(2025, 1, 1) }, // 8
  { id: 'tag:x', title: '#x', folder: '', kind: 'tag' }, // 9
  { id: 'folder:Projects/', title: 'Projects', folder: '', kind: 'folder' } // 10
];
const edges = [[0, 1], [0, 2], [1, 3], [4, 0], [5, 4], [6, 3], [8, 0], [8, 4], [0, 9], [0, 10], [3, 9]];

test('groups: folders by note count, the daily folder in its own colour, root notes and tags apart', () => {
  const G = L.groups(nodes);
  assert.deepEqual(G.list.map((g) => [g.label, g.slot, g.n]), [['Daily', 'daily', 4], ['Projects', 'c0', 3], ['Areas', 'c1', 1], ['Vault', 'home', 1], ['Tags and missing notes', 'other', 0]]);
  const name = (i) => G.list[G.of[i]].label;
  assert.equal(name(2), 'Projects', 'a subfolder belongs to its top-level folder');
  assert.equal(name(10), 'Projects', 'and so does the folder node');
  assert.equal(name(9), 'Tags and missing notes');
});

test('groups: past six coloured folders, the rest fold into Other folders', () => {
  const many = [];
  'ABCDEFGH'.split('').forEach((f, k) => { for (let j = 0; j <= 8 - k; j++) many.push({ id: `${f}/${j}.md`, title: String(j), folder: f + '/', kind: 'note' }); });
  const G = L.groups(many);
  assert.deepEqual(G.list.map((g) => g.label), ['A', 'B', 'C', 'D', 'E', 'F', 'Other folders']);
  assert.deepEqual(G.list[6].folders, ['G', 'H']);
  assert.equal(G.list[6].n, 5, 'G has 3 notes, H has 2');
});

test('layout: every node is placed, at a finite position, in every form', () => {
  const lay = L.layout({ nodes, edges });
  for (const form of L.FORMS3D) {
    const P = lay.R[form];
    assert.equal(P.length, nodes.length * 3, form);
    assert.ok([...P].every(Number.isFinite), form + ' positions are finite');
    const seen = new Set(); for (let i = 0; i < nodes.length; i++) seen.add(`${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`);
    assert.equal(seen.size, nodes.length, form + ': no two nodes share a place');
  }
  assert.deepEqual(lay.years, [2024, 2025]);
  assert.ok(lay.SP.length % 4 === 0 && lay.SP.length > 0);
  assert.deepEqual([...L.layout({ nodes, edges }).R.planet], [...lay.R.planet], 'the same vault takes the same shape');
});

test('mind: daily notes run down the spine in date order, newest at the top', () => {
  const lay = L.layout({ nodes, edges });
  const y = (i) => lay.R.mind[i * 3 + 1];
  const byDate = [6, 4, 5, 7]; // 2024-12-31, 2025-01-02, 01-03, 01-10
  for (let k = 1; k < byDate.length; k++) assert.ok(y(byDate[k]) > y(byDate[k - 1]), 'later is higher');
});

test('shells: smallest folder at the core, daily notes outside the folders, loose notes outermost', () => {
  const lay = L.layout({ nodes, edges });
  const r = (i) => Math.hypot(lay.R.shells[i * 3], lay.R.shells[i * 3 + 1], lay.R.shells[i * 3 + 2]);
  assert.ok(r(3) < r(0), 'Areas (1 note) inside Projects (3)');
  assert.ok(r(0) < r(4), 'folders inside the daily notes');
  assert.ok(r(4) < r(8), 'daily notes inside the loose notes');
});

test('highlight and removal: targets pick folders, subfolders and notes, however they are spelled', () => {
  const G = L.groups(nodes), got = (t) => [...L.pick(nodes, G, t)].sort();
  assert.deepEqual(got(['Projects']), ['Projects/a.md', 'Projects/b.md', 'Projects/sub/c.md', 'folder:Projects/']);
  assert.deepEqual(got(['projects/sub']), ['Projects/sub/c.md']);
  assert.deepEqual(got(['areas/d', 'Home']), ['Areas/d.md', 'Home.md']);
  assert.deepEqual(got(['']), ['Home.md'], 'the root');
  assert.deepEqual(got([]), []);
  const twin = [...nodes, { id: 'Areas/Projects.md', title: 'Projects', folder: 'Areas/', kind: 'note' }];
  assert.ok(!L.pick(twin, L.groups(twin), ['Projects']).has('Areas/Projects.md'), 'a folder does not take a note that shares its name');
  assert.equal(L.base({ nodes, edges }).links[0], 4, 'tags and folders are not links');
});

test('highlighted notes: links counted between notes only, matching a hand count', () => {
  const G = L.groups(nodes), ids = L.pick(nodes, G, ['Projects']);
  // Notes 0,1,2. Between them: 0-1, 0-2. Reaching out: 1-3, 4-0, 8-0. (0-9 and 0-10 are not links.)
  assert.deepEqual(L.isolation(nodes, edges, ids), { n: 3, inner: 2, out: 3 });
  const a = L.answer('planet', L.layout({ nodes, edges }), { ids, label: 'Projects' });
  assert.equal(a.q, 'Highlighted: Projects');
  assert.equal(a.a, '3 notes, 2 links between them and 3 reaching other notes.');
});

test('lens numbers: busiest month and the longest run of days', () => {
  const b = L.busiestMonth(nodes);
  assert.equal(L.MONTHS[b.month], 'January');
  assert.equal(b.n, 5, 'a, Home and three daily notes; the 31st is December');
  const w = L.writingDays(nodes);
  assert.equal(w.fromDaily, true);
  assert.equal(w.days, 4);
  assert.deepEqual([w.run.len, w.run.from, w.run.to], [2, day(2025, 1, 2), day(2025, 1, 3)], 'no note on 1 January breaks the run');
  assert.equal(L.writingDays([...nodes, { ...nodes[4], t: day(2025, 1, 1) }]).run.len, 4, 'a run carries across the new year');
  assert.match(L.answer('calendar', L.layout({ nodes, edges })).a, /on 4 days\. Your longest run was 2 days in a row\./);
});

test('answers for each form read as plain sentences', () => {
  const lay = L.layout({ nodes, edges });
  assert.equal(L.answer('planet', lay).a, 'Folders are continents. Daily notes form the rings, one ring a year, 2024 on the inside. 1 loose note drifts in orbit.');
  assert.equal(L.answer('shells', lay).a, 'Areas is the core, with 1 note. Daily is the widest shell, with 4.');
  assert.equal(L.answer('mind', lay).a, 'The spine is your timeline, newest at the top. 1 link runs from daily notes into Projects.');
  assert.match(L.answer('web', lay).a, /^a is the most linked note, with 4 links\. Your biggest folder is Daily\.$/);
});

test('hubs are the notes with the most links between notes, never folders or tags', () => {
  const lay = L.layout({ nodes, edges });
  assert.equal(lay.hub[0], 1, 'a: four links to notes');
  assert.equal(lay.hub[10], 0, 'the folder node is not a hub');
  assert.equal(lay.hub[9], 0, 'nor the tag');
  assert.equal(L.answer('shells', L.layout({ nodes: [...nodes, { id: 'folder:Areas/', title: 'Areas', folder: '', kind: 'folder' }], edges })).a,
    'Areas is the core, with 1 note. Daily is the widest shell, with 4.', 'shell counts are notes only');
});

test('specks: none for empty notes, capped in total', () => {
  assert.equal(L.lenBucket(0), 0);
  assert.ok(L.lenBucket(5000) > L.lenBucket(500));
  const big = Array.from({ length: 2000 }, (_, i) => ({ id: i + '.md', title: '', folder: '', kind: 'note', len: 20000 }));
  assert.ok(L.specks(big, 4000).length / 4 <= 4000);
});

const flatNodes = () => L.base({ nodes, edges });
const at = (lay, i) => [lay.P[i * 2], lay.P[i * 2 + 1]];

test('flat forms: every node they show has a finite place, and the same vault takes the same shape', () => {
  for (const form of ['wheel', 'calendar', 'clusters']) {
    const lay = L[form](flatNodes());
    nodes.forEach((d, i) => { if (lay.shown[i]) assert.ok(at(lay, i).every(Number.isFinite), `${form} ${d.id}`); });
    assert.deepEqual([...L[form](flatNodes()).P], [...lay.P], form);
  }
  assert.deepEqual([...L.wheel(flatNodes()).shown], [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0], 'no tags or folders on the wheel');
  assert.deepEqual([...L.calendar(flatNodes()).shown], [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0], 'the calendar has notes only');
});

test('wheel: a note sits in its folder ring at its day of the year', () => {
  const B = flatNodes(), lay = L.wheel(B);
  const ring = lay.rings.find((r) => B.G.list[r.group].label === 'Areas');
  const [x, y] = at(lay, 3), rad = Math.hypot(x, y), turn = (Math.atan2(y, x) / (Math.PI * 2) + 0.25 + 1) % 1;
  assert.ok(rad >= ring.r0 && rad <= ring.r1);
  assert.ok(Math.abs(turn - 60 / 366) < 0.003, '1 March 2024, a leap year');
  assert.equal(ring.counts[2], 1);
  assert.ok(Math.hypot(...at(lay, 8)) > lay.rings.at(-1).r1, 'a note at the root drifts outside');
});

test('calendar: one cell per day, on its weekday, across a year boundary', () => {
  const lay = L.calendar(flatNodes(), day(2025, 6, 1));
  assert.deepEqual(lay.years.map((y) => y.year), [2024, 2025]);
  assert.equal(lay.cells.length, 366 + 365);
  const cell = (t) => lay.cells.find((c) => c.t === t);
  const row = (t) => Math.round((cell(t).y - lay.years.find((y) => y.year === new Date(t).getFullYear()).y) / lay.step);
  for (const t of [day(2024, 1, 1), day(2024, 12, 31), day(2025, 1, 2), day(2025, 3, 30)]) assert.equal(row(t), new Date(t).getDay());
  assert.deepEqual(cell(day(2025, 1, 2)).members, [4]);
  assert.equal(cell(day(2025, 7, 1)).future, true);
  assert.deepEqual(lay.run.map((c) => c.t), [day(2025, 1, 2), day(2025, 1, 3)], 'the outlined run is the one the Lens counts');
});

test('clusters: daily notes in the middle; links between folders counted by hand', () => {
  const B = flatNodes(), lay = L.clusters(B), name = (g) => B.G.list[g].label;
  const mid = lay.clouds.find((c) => c.x === 0 && c.y === 0);
  assert.equal(name(mid.group), 'Daily');
  // Projects-Daily: 4-0. Projects-Areas: 1-3. Daily-Areas: 6-3. Root links (8-0, 8-4) are not between folders.
  assert.deepEqual(L.folderLinks(nodes, edges, B.G).map((x) => [name(x.a), name(x.b), x.n]), [['Daily', 'Projects', 1], ['Daily', 'Areas', 1], ['Projects', 'Areas', 1]]);
  assert.equal(L.answer('clusters', B).a, 'Daily and Projects are linked the most, with 1 link between them. Then Daily and Areas, with 1.');
});
