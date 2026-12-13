const test = require('node:test');
const assert = require('node:assert');
const { linksIn, graph } = require('../src/vaultscan');

test('links: aliases and headings are cut off; code, same-note headings and template placeholders are skipped', () => {
  const t = 'See [[Budget|the numbers]] and [[Plan#Risks]].\n`[[not a link]]` [[#Heading]] [[{{date}}]]\n```\n[[in code]]\n```\n![[cover.png]]';
  assert.deepEqual(linksIn(t), [{ target: 'Budget', line: 0 }, { target: 'Plan', line: 0 }, { target: 'cover.png', line: 5 }]);
});

test('graph: notes, attachments and missing notes as kinds, each link once', () => {
  const g = graph([
    { rel: 'a.md', text: '[[b]] and [[b|again]] ![[c.png]] [[Nowhere]] [[gone.pdf]] `[[code]]`' },
    { rel: 'd/b.md', text: '[[a]] [[nowhere]]' },
    { rel: 'big.md', text: null }], ['img/c.png']);
  assert.deepEqual(g.nodes.map((n) => [n.id, n.kind]), [['a.md', 'note'], ['d/b.md', 'note'], ['big.md', 'note'], ['img/c.png', 'file'], ['missing:nowhere', 'missing'], ['folder:d/', 'folder']]);
  assert.deepEqual(g.edges, [[0, 1], [0, 3], [0, 4], [1, 4], [1, 5]]);
});

test('graph: tags join the notes that use them; folders join their notes and their parent folder', () => {
  const g = graph([
    { rel: 'a.md', text: '---\ntags: [Idea, work]\n---\nSee #idea' },
    { rel: 'p/q/b.md', text: '#work and `#notatag`' }]);
  const id = (k) => g.nodes.findIndex((n) => n.id === k);
  assert.deepEqual(g.nodes.map((n) => n.id).slice(2).sort(), ['folder:p/', 'folder:p/q/', 'tag:idea', 'tag:work']);
  const has = (a, b) => g.edges.some(([x, y]) => (x === id(a) && y === id(b)) || (x === id(b) && y === id(a)));
  assert.ok(has('a.md', 'tag:idea') && has('a.md', 'tag:work') && has('p/q/b.md', 'tag:work'));
  assert.ok(has('p/q/b.md', 'folder:p/q/') && has('folder:p/q/', 'folder:p/'));
  assert.equal(g.nodes[id('folder:p/q/')].title, 'q');
});

test('tags: inline and frontmatter, not code, links, headings or numbers', () => {
  const { tagsIn } = require('../src/vaultscan');
  assert.deepEqual(tagsIn('---\ntags:\n  - Alpha\n  - "beta"\n---\n# Heading\nText #gamma/sub, issue #12 [[x#y]] `#code` [a](b#c)\n```\n#fenced\n```'), ['alpha', 'beta', 'gamma/sub']);
});

test('workflows: each ### "Trigger" under ## Workflows, with a blank left for the user to fill', () => {
  const { workflowsIn } = require('../src/vaultscan');
  const md = '# Me\n## Workflows\nRun these.\n\n### "Start my day" / "Create today\'s note"\n1. Create `01 Daily/x.md` from [[Daily|the template]].\n\n### "What do I think about ___?"\nSearch the vault.\n\n## Tone\n### "Not a workflow"\n';
  assert.deepEqual(workflowsIn(md), [
    { label: 'Start my day', prompt: 'Start my day', fill: '', desc: 'Create 01 Daily/x.md from Daily.' },
    { label: 'What do I think about ___?', prompt: 'What do I think about ___?', fill: 'What do I think about ', desc: 'Search the vault.' }]);
  assert.deepEqual(workflowsIn('# No workflows here'), []);
});

test('note dates: from the file name, then created:/date: in frontmatter, then the file times', () => {
  const { noteDate } = require('../src/vaultscan');
  const local = (y, m, d, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
  assert.equal(noteDate('Daily/2024/2024-03-05.md', '---\ncreated: 2020-01-01\n---', 1, 2), local(2024, 3, 5));
  assert.equal(noteDate('Meetings/2024-03-05 standup.md', '', 1, 2), local(2024, 3, 5));
  assert.equal(noteDate('Ideas/plan.md', '---\ntitle: x\ncreated: "2023-11-20T09:30"\n---\nBody', 1, 2), local(2023, 11, 20, 9, 30));
  assert.equal(noteDate('Ideas/plan.md', '---\ndate: 2022-07-01\n---', 1, 2), local(2022, 7, 1));
  assert.equal(noteDate('2024-02-31.md', 'date: 2021-01-01 (not frontmatter)', 0, 5000), 5000, 'no such day, no frontmatter: the change time');
  assert.equal(noteDate('a.md', null, 7000, 5000), 7000, 'birth time before change time');
  assert.equal(noteDate('a.md', '', 0, 0), null);
});

test('graph: note nodes carry t, len and daily; only paths that fit the daily pattern are daily', () => {
  const { dailyTest } = require('../src/vaultscan');
  const g = graph([
    { rel: 'Journal/2025/2025-01-02.md', text: 'hello', mtimeMs: 9 },
    { rel: 'Journal/2025-01-03.md', text: 'x', mtimeMs: 9 },
    { rel: 'big.md', text: null, size: 2e6, mtimeMs: 1234 },
    { rel: 'link.md', text: '[[Nowhere]]', mtimeMs: 9 }], [], { dailyPattern: 'Journal/{YYYY}/{YYYY}-{MM}-{DD}.md' });
  const pick = (n) => [n.id, n.t, n.len, n.daily];
  assert.deepEqual(g.nodes.slice(0, 4).map(pick), [
    ['Journal/2025/2025-01-02.md', new Date(2025, 0, 2).getTime(), 5, true],
    ['Journal/2025-01-03.md', new Date(2025, 0, 3).getTime(), 1, false],
    ['big.md', 1234, 2e6, false],
    ['link.md', 9, 11, false]]);
  assert.equal(g.nodes.find((n) => n.kind === 'missing').t, undefined, 'only notes are dated');
  assert.equal(graph([{ rel: 'Journal/2025/2025-01-02.md', text: '' }]).nodes[0].daily, false, 'no pattern, no daily notes');
  assert.ok(dailyTest('D (old)/{YYYY}-{MM}-{DD}.md')('d (old)/2025-01-02.md'), 'pattern text is literal, case ignored');
});
