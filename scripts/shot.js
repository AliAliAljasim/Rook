// Dev tool: renders the real UI with sample data and saves screenshots. `npx electron --no-sandbox scripts/shot.js <outDir>`
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs'); const path = require('path');
const out = process.argv[process.argv.length - 1];
const now = Date.now();
const notes = [
  { file: 'Daily/2026-11-11.md', title: '11 November 2026', folder: 'Daily/', mtimeMs: now },
  { file: 'Projects/Atlas/launch-plan.md', title: 'Atlas launch plan', folder: 'Projects/Atlas/', mtimeMs: now - 2 * 3600e3 },
  { file: 'Meetings/1-1 with Sam.md', title: '1-1 with Sam', folder: 'Meetings/', mtimeMs: now - 2 * 86400e3 },
  { file: 'Reading/research-methods.md', title: 'Research methods — reading notes', folder: 'Reading/', mtimeMs: now - 3 * 86400e3 }];
const bot = (blocks) => ({ role: 'bot', time: '14:02', done: true, blocks });
const chats = [
  { id: 'c1', title: 'Atlas: what’s still open', when: now - 3600e3, pinned: true, sessionId: 's', msgs: [
    { role: 'user', text: 'Summarize the Atlas project — what’s still open?', time: '14:00' },
    bot([
      { t: 'tool', id: 'a', name: 'Grep', verb: 'Searched', rest: ' for “Atlas”', status: 'done', lines: [{ a: 'Projects/Atlas/launch-plan.md', b: '6 hits' }] },
      { t: 'tool', id: 'b', name: 'Read', verb: 'Read', rest: ' Projects/Atlas/launch-plan.md', status: 'done', lines: [{ a: 'Projects/Atlas/launch-plan.md', b: '' }] },
      { t: 'text', text: '## Project Atlas — where things stand\n\nYou last touched [[Atlas launch plan]] on Monday. The one decision so far is in [[1-1 with Sam]]:\n\n> Ship the print edition first; the web edition follows once proofs are signed off.\n\n### Still open\n\n- Printer quote — waiting on a **revised figure**\n- Cover typeface licence for the web\n- Launch date, pending `proofs`\n\n### This week\n\n- [x] Send final manuscript to the printer\n- [ ] Confirm proof dates with Sam\n\n| Item | Cost |\n| --- | --- |\n| Print run | 4,200 |\n| Proofs | 380 |\n\n```js\nconst launch = plan.filter(t => !t.done);\n```' },
      { t: 'chips', items: [{ verb: 'Edited', path: 'Projects/Atlas/Atlas launch plan.md', diff: '+3 −1', id: 'toolu_demo', backup: 'edit' }, { verb: 'Created', path: 'Projects/Atlas/Status 2026-11-11.md', diff: 'new' }] },
      { t: 'tool', id: 'c', name: 'Edit', verb: 'Edited', rest: ' C:\\Users\\Ali\\Downloads\\quote.txt', status: 'failed', err: 'Blocked by read-only rules', lines: [{ a: 'C:\\Users\\Ali\\Downloads\\quote.txt', b: '' }] },
      { t: 'blocked', path: 'C:\\Users\\Ali\\Downloads\\printer-quote.pdf' }]) ] },
  { id: 'c2', title: 'Weekly review, week 45', when: now - 86400e3, pinned: false, msgs: [{ role: 'user', text: 'Make observations about this week’s notes.', time: '18:02' }, bot([{ t: 'text', text: 'Quiet week: two notes changed, both about Atlas. Where should I keep these observations?\n\n<choices>\n- Save them to Reviews/2026-W45.md\n- Add them to today’s daily note\n- Just keep them in this chat\n</choices>' }])] },
  { id: 'c3', title: 'Lisbon trip notes', when: now - 20 * 86400e3, pinned: false, msgs: [{ role: 'user', text: 'Where did I write about Lisbon?', time: '20:41' }, bot([{ t: 'text', text: 'In Travel.' }])] }];
const THEME = process.env.THEME === 'light' ? 'light' : 'dark';
const cfg = { vaultWin: 'C:\\Users\\alijas\\Documents\\Vault', claudePath: '/home/alijas/.local/bin/claude', readScope: 'machine', name: 'Ali', vaultName: 'Vault', vaultWsl: '/mnt/c/Users/alijas/Documents/Vault',
  theme: THEME, textSize: 'regular', model: '', effort: '', models: ['haiku', 'sonnet', 'opus', 'fable'], efforts: ['low', 'medium', 'high', 'xhigh', 'max'], summonOk: true, keys: {},
  projects: [{ name: 'rook', path: '/home/alijas/note_taking_assistant' }], notify: true,
  schedule: { dailyDays: [3, 4], weeklyDay: 4, weeklyHour: 16, prompts: [{ id: 'p1', name: 'Morning brief', prompt: 'List what is still open in my projects and add it to today’s note.', days: [1, 2, 3, 4, 5], hour: 9 }] } };
const titles = ['Atlas launch plan', '1-1 with Sam', 'Budget', 'Checklist', 'Printer quote', 'Cover design', 'Web edition', 'Proof schedule', 'Research methods', 'Reading list', 'Weekly review W45', 'Weekly review W44', 'Lisbon trip', 'Packing list', 'Ideas', 'Typefaces', 'Announcement draft', 'Press contacts', 'Interview notes', 'Glossary', 'Inbox', 'Someday', 'Gift ideas', 'Recipes'];
const folders = ['Projects/Atlas/', 'Meetings/', 'Projects/Atlas/', 'Projects/Atlas/', 'Projects/Atlas/', 'Projects/Atlas/', 'Projects/Atlas/', 'Projects/Atlas/', 'Reading/', 'Reading/', 'Reviews/', 'Reviews/', 'Travel/', 'Travel/', '', 'Reading/', 'Projects/Atlas/', 'Projects/Atlas/', 'Meetings/', '', '', '', '', ''];
const all = titles.map((t, i) => ({ file: folders[i] + t + '.md', title: t, folder: folders[i], mtimeMs: now - i * 5 * 3600e3 }));
all.unshift({ file: 'Daily/2026-11-11.md', title: '2026-11-11', folder: 'Daily/', mtimeMs: now });
let lastPrompt = '';
const E = [[1,2],[1,3],[1,4],[1,5],[1,6],[1,7],[1,8],[1,17],[1,18],[2,5],[2,8],[2,19],[5,3],[6,16],[7,16],[9,10],[9,16],[11,1],[11,12],[11,9],[13,14],[0,1],[0,2],[0,11],[15,1],[15,9],[18,19],[21,15]];
// The map goes through the real graph builder, so tags and folders appear as they would in a vault.
const TAGS = ['atlas', 'launch', 'print', 'reading', 'review', 'travel', 'idea', 'people'];
let graph = require('../src/vaultscan').graph(all.map((n, i) => ({ rel: n.file,
  text: E.filter(([a]) => a === i).map(([, b]) => `[[${all[b].title}]]`).join(' ') + (i === 2 ? ' ![[cover-draft.png]] [[Missing note]]' : '')
    + ' ' + TAGS.filter((_, k) => (i * 3 + k * 5) % 7 < 2).map((t) => '#' + t).join(' ') })), ['Attachments/cover-draft.png']);
// A bigger sample vault for the 3D forms, shaped like a real one (from the map redesign's prototypes): hub notes
// in topic folders with their notes around them, runs of daily notes, clippings, and loose notes at the root.
// It goes through the real graph builder, dates and daily pattern included.
function sampleVault() {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[(rnd() * a.length) | 0];
  const DAY = 864e5, START = new Date(2024, 0, 1).getTime(), END = new Date(2026, 11, 12).getTime();
  const recent = () => START + Math.pow(rnd(), 0.55) * (END - START);
  const notes = [], used = new Set();
  const add = (title, folder, t, rel) => {
    let name = title, k = 2; while (used.has(name.toLowerCase())) name = `${title} ${k++}`; used.add(name.toLowerCase());
    notes.push({ rel: rel || `${folder}${name}.md`, name, links: [], t, len: (2 + rnd() * 14) | 0 }); return notes.length - 1;
  };
  const link = (a, b) => { if (a !== b && a != null && b != null) notes[a].links.push(notes[b].name); };
  const home = add('Home', '', START);
  const hubDefs = { Projects: ['Rook', 'Groove', 'Kitchen remodel', 'Thesis', 'Garden plan'], Areas: ['Health', 'Finance', 'Reading', 'Writing', 'Career'],
    Resources: ['Programming', 'Design', 'Cooking', 'Philosophy', 'Music theory'], Ideas: ['Idea index'] };
  const topics = { Projects: ['Electron', 'WSL', 'Graph layout', 'Release', 'Tiles', 'Cabinets', 'Chapter', 'Seedlings'], Areas: ['Sleep', 'Budget', 'Running', 'Taxes', 'Novel', 'Essay', 'Resume', 'Habits'],
    Resources: ['React', 'Canvas API', 'Colour', 'Typography', 'Bread', 'Stoicism', 'Chords', 'Rust'], Ideas: ['Podcast', 'Board game', 'Newsletter', 'Shop', 'Workshop', 'Zine'] };
  const words = ['notes', 'plan', 'research', 'draft', 'log', 'review', 'checklist', 'questions', 'outline', 'sources', 'summary'];
  const hubs = [], byGroup = {};
  for (const [g, list] of Object.entries(hubDefs)) for (const t of list) {
    const hb = add(t, g + '/', START + rnd() * 1000 * DAY); hubs.push(hb); link(home, hb);
    const local = [];
    for (let k = 0, kids = g === 'Ideas' ? 34 : 10 + ((rnd() * 26) | 0); k < kids; k++) {
      const c = add(`${pick(topics[g])} ${pick(words)}`, `${g}/${t}/`, recent()); local.push(c);
      link(c, rnd() < 0.85 ? hb : pick(local));
      if (local.length > 2 && rnd() < 0.45) link(c, pick(local));
      if (rnd() < 0.09) link(c, pick(hubs));
    }
    (byGroup[g] = byGroup[g] || []).push(...local, hb);
  }
  for (const c of byGroup.Ideas) if (rnd() < 0.35) link(c, pick(byGroup.Projects));
  const daily = []; let on = false;
  for (let t = START; t <= END; t += DAY) {
    const p = (t - START) / (END - START);
    on = on ? rnd() < 0.66 + p * 0.22 : rnd() < 0.035 + p * 0.12;
    if (!on) continue;
    const d = new Date(t), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const di = add(iso, '', t, `Daily/${d.getFullYear()}/${iso}.md`); daily.push(di);
    if (daily.length > 1 && rnd() < 0.5) link(di, daily[daily.length - 2]);
    if (rnd() < 0.7) link(di, pick(hubs));
  }
  for (let i = 0; i < 46; i++) { const c = add(`Clipping ${pick(topics.Resources)} ${pick(words)}`, 'Clippings/', recent()); if (rnd() < 0.85) link(c, pick(byGroup.Resources)); if (rnd() < 0.25) link(c, pick(byGroup.Projects)); }
  for (let i = 0; i < 26; i++) add(i ? `Untitled ${i}` : 'Untitled', 'Inbox/', recent());
  const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const input = notes.map((n) => ({ rel: n.rel, mtimeMs: n.t,
    text: `---\ncreated: ${ymd(n.t)}\n---\n` + n.links.map((x) => `[[${x}]]`).join(' ') + '\n' + 'Some words. '.repeat(Math.round(Math.pow(2, n.len / 2.2) * 6)) }));
  const g = require('../src/vaultscan').graph(input, [], { dailyPattern: 'Daily/{YYYY}/{YYYY}-{MM}-{DD}.md' });
  return { graph: g, list: notes.map((n) => { const i = n.rel.lastIndexOf('/'); return { file: n.rel, title: n.rel.slice(i + 1, -3), folder: i < 0 ? '' : n.rel.slice(0, i + 1), mtimeMs: n.t }; }) };
}
const noteText = `---
tags: [atlas, launch]
status: active
owner: Ali
---
# Atlas launch plan

The plan for shipping **Atlas**. Decided with [[1-1 with Sam]]: print first, then the [[Web edition]].

> [!note] Decision
> Ship the print edition first; the web edition follows once proofs are signed off.

## Still open

- Printer quote — waiting on a ==revised figure== from [[Printer quote]]
  - follow up Friday
  - compare against [[Budget]]
- Cover typeface licence for the web, see [[Typefaces]] and [[Missing note]]
- Launch date, pending \`proofs\` #atlas

## This week

- [x] Send final manuscript to the printer
- [ ] Confirm proof dates with Sam

| Item | Cost |
| --- | --- |
| Print run | 4,200 |
| Proofs | 380 |

![[cover-draft.png]]
`;
for (const [c, f] of Object.entries({ 'config:get': () => cfg, 'config:set': (_, x) => Object.assign(cfg, x), 'vault:recent': () => all.slice(0, 4), 'vault:list': () => all.slice().sort((a, b) => a.file.localeCompare(b.file)),
  'vault:graph': () => graph,
  'note:resolve': (_, name) => (all.find((n) => n.title.toLowerCase() === String(name).toLowerCase()) || {}).file || null,
  'note:read': (_, rel) => ({ file: rel, content: rel.includes('Atlas launch') ? noteText : '# ' + rel + '\n\nA short note that links to [[Atlas launch plan]].', mtimeMs: now - 2 * 3600e3 }),
  'vault:info': () => ({ ok: true, notes: 1284, folders: 96 }), 'chats:load': () => chats, 'chats:save': () => true, 'note:open': () => true, 'app:version': () => '0.2.0', 'update:get': () => ({ state: 'available', version: '0.5.0' }),
  'vault:search': (_, q) => all.filter((n) => n.file.toLowerCase().includes(String(q).toLowerCase())).slice(0, 6).concat([{ ...all[3], snippet: 'Printer quote — waiting on a revised figure for ' + q }]),
  'attach:save': (_, { name }) => 'Attachments/' + name, 'schedule:runWeekly': () => ({ ok: true }),
  'change:get': () => ({ hasBackup: true, before: '# Atlas launch plan\n\nThe plan for shipping Atlas.\n\n## Still open\n\n- Printer quote\n- Cover typeface licence\n- Launch date\n\n## Notes\n\nNothing yet.\n', now: '# Atlas launch plan\n\nThe plan for shipping Atlas.\n\n## Still open\n\n- Printer quote, revised figure due Friday\n- Cover typeface licence\n- Launch date\n- Confirm proof dates with Sam\n\n## Notes\n\nNothing yet.\n' }),
  'change:revert': () => true, 'attach:discard': () => true,
  
  'clip:fetch': (_, url) => ({ ok: true, url, title: 'How book printing works', text: 'Offset printing uses plates. '.repeat(20), truncated: false }), 'schedule:runPrompt': () => ({ ok: true, text: 'Done.' }), 'note:undoCreate': () => true,
  'voice:status': () => ({ installed: false, installing: false, percent: 0, sizeMb: 157 }), 'voice:install': () => ({ ok: true }), 'voice:remove': () => true, 'voice:transcribe': () => 'hello from the microphone',
  'setup:detect': () => ({ name: 'Sam', vaults: ['C:\\Users\\sam\\Documents\\Vault'], claudePath: '/home/sam/.local/bin/claude', wsl: true }),
  'setup:checkClaude': () => ({ ok: true, version: '2.1.0 (Claude Code)' }), 'vault:create': () => ({ ok: true }),
  'daily:info': (_, o) => ({ pattern: (o && o.dailyNote) || '01 Daily/{YYYY}/{MM}/{YYYY}-{MM}-{DD}.md', template: (o && o.dailyTemplate) || 'Templates/daily.md', autoPattern: '01 Daily/{YYYY}/{MM}/{YYYY}-{MM}-{DD}.md', autoTemplate: 'Templates/daily.md', today: '01 Daily/2026/11/2026-11-14.md' }),
  'vault:claude': () => ({ exists: true, workflows: [{ label: 'Start my day', prompt: 'Start my day', fill: '', desc: 'Create today’s daily note from the template and fill the plan from yesterday.' }, { label: 'Evening check-in', prompt: 'Evening check-in', fill: '', desc: 'Open today’s note. Ask one question at a time.' }, { label: 'Process today', prompt: 'Process today', fill: '', desc: 'Read every daily note since the last run.' }, { label: 'Weekly review', prompt: 'Weekly review', fill: '', desc: 'Read the past 7 daily notes.' }, { label: 'Triage inbox', prompt: 'Triage inbox', fill: '', desc: 'Sort notes in 00 Inbox/ into the right folder.' }, { label: 'What do I think about ___?', prompt: 'What do I think about ___?', fill: 'What do I think about ', desc: 'Search the whole vault for the topic.' }] }),
  'vault:claudeCreate': () => true,
  'vault:starter': () => ['01 Daily/_README.md', '04 Learned/_README.md', '.obsidian/daily-notes.json', '.obsidian/templates.json'],
  'vault:starterApply': () => ({ ok: true, added: ['01 Daily/_README.md', '04 Learned/_README.md', '.obsidian/daily-notes.json', '.obsidian/templates.json'] }),
  'vault:move': (_, l) => ({ done: l.slice(0, 2), failed: l.slice(2).map((m) => ({ ...m, error: 'something is already there' })), edited: [{ rel: 'Home.md', id: 'x' }, { rel: 'Learning.md', id: 'y' }], deleted: [{ path: 'Scratch.md' }] }), 'vault:moveUndo': () => true, 'project:check': (_, p) => ({ ok: true, path: p }) }))
  ipcMain.handle(c, f);
ipcMain.on('config:initial', (e) => { e.returnValue = { theme: THEME, textSize: 'regular' }; });
ipcMain.on('chat:send', (_, { prompt }) => { lastPrompt = prompt; });
['voice:start', 'attach:sent', 'chat:cancel', 'clipboard:write', 'update:check', 'update:download', 'update:install', 'win:mini', 'win:minimize', 'win:maximize', 'win:close'].forEach((c) => ipcMain.on(c, () => {}));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  const w = new BrowserWindow({ width: 980, height: 760, frame: false, show: true, backgroundColor: THEME === 'light' ? '#F7F3EC' : '#131211',
    webPreferences: { preload: path.join(__dirname, '../src/preload.js'), contextIsolation: true, sandbox: true } });
  const errors = [];
  w.webContents.on('console-message', (_e, lvl, msg) => { errors.push(lvl + ': ' + msg); });
  w.webContents.on('preload-error', (_e, p, err) => errors.push('preload: ' + err));
  await w.loadFile(path.join(__dirname, '../src/index.html'));
  const shot = async (n) => { await wait(500); fs.writeFileSync(path.join(out, n + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const js = (c) => w.webContents.executeJavaScript(c).catch((e) => { errors.push('js: ' + e.message); });
  const notes = []; // results of the behaviour checks below
  const check = async (label, expr) => notes.push(`${label}: ${JSON.stringify(await js(expr))}`);
  const key = (init) => js(`document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true }, ${JSON.stringify(init)})))`);
  const P = THEME === 'light' ? 'L-' : '';
  const snap = (n) => shot(P + n);
  await wait(100); await snap('0a-splash');
  await wait(2200); await snap('1-home');
  // first-run setup (shown when config.json has no vault, CLI path or name)
  await js(`openSetup()`); await wait(400); await snap('0b-setup');
  await check('setup ready', `!document.querySelector('.setup-card .pill-accent').disabled`);
  await js(`document.querySelector('.setup-card .pill-accent').click()`); await wait(300);
  await check('setup closed', `!document.querySelector('.setup-layer')`);
  await js(`[...document.querySelectorAll('#view-home .row')].find(b=>b.textContent.includes('Atlas: what')).click()`); await wait(300);
  await js(`document.getElementById('scroller').scrollTop = 0`); await snap('2-chat');
  await js(`document.getElementById('scroller').scrollTop = 99999`); await snap('3-chat-bottom');
  // a reply keeps running when the user goes home in the middle of it, and lands in its own chat
  await js(`window.__live = S.cur; send('Keep going while I look elsewhere')`); await wait(100);
  await js(`document.querySelector('.back-link').click()`); await wait(200);
  await check('reply still running at home', `S.streaming && !!S.live && S.cur === null && !document.getElementById('askbar').classList.contains('busy')`);
  await js(`onEvent({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'Done meanwhile.' } } }); onEvent({ type: 'done', code: 0 })`); await wait(200);
  await check('reply finished in its own chat', `!S.streaming && !S.live && __live.msgs.at(-1).done && __live.msgs.at(-1).blocks[0].text === 'Done meanwhile.'`);
  await snap('3b-home-after-reply');
  await js(`[...document.querySelectorAll('#view-home .row')].find(b=>b.textContent.includes('Atlas: what')).click()`); await wait(300);
  // back to a chat from another page: it shows the latest message, not the top
  await js(`document.getElementById('scroller').scrollTop = 0; go('notes')`); await wait(200);
  await js(`go('home')`); await wait(300);
  await check('chat at latest message after Notes and back', `(()=>{const s=document.getElementById('scroller');return s.scrollHeight-s.scrollTop-s.clientHeight<4})()`);
  // moves: the reply's <moves> block is hidden and carried out by the app
  await js(`{const b=lastBot(); b.blocks.push({t:'text',text:'Moved them into Learning/.\\n\\n<moves>\\n- Coding Languages.md -> Learning/Coding Languages.md\\n- Python.md -> Learning/Python.md\\n- Hash.md -> Learning/Hash.md\\n</moves>'}); runMoves(b)}`); await wait(400);
  await js(`document.getElementById('scroller').scrollTop = 99999`); await snap('3a-moves');
  await check('moves block hidden', `!document.querySelector('.msg-bot:last-of-type').textContent.includes('<moves>')`);
  await check('move chips', `[...document.querySelectorAll('.chip-verb')].map(e=>e.textContent).filter(t=>/oved/.test(t))`);
  // change viewer
  await js(`document.querySelector('.chip-act').click()`); await wait(300); await snap('3b-changes');
  await check('diff lines (add, del)', `[document.querySelectorAll('.diff-line.add').length, document.querySelectorAll('.diff-line.del').length]`);
  await key({ key: 'Escape' }); await check('modal closed by Esc', `document.getElementById('modal-layer').classList.contains('hidden')`);
  // answer buttons
  await js(`document.querySelector('.back-link').click()`); await wait(200);
  await js(`[...document.querySelectorAll('#view-home .row')].find(b=>b.textContent.includes('Weekly review')).click()`); await wait(300); await snap('3c-choices');
  await check('choices', `[...document.querySelectorAll('.choice')].map(b=>b.textContent)`);
  await check('choices block hidden from text', `!document.querySelector('.msg-bot').textContent.includes('<choices>')`);
  // search palette
  await key({ key: 'K', code: 'KeyK', ctrlKey: true }); await wait(200);
  await js(`{const i=document.querySelector('.pal-input'); i.value='atlas'; i.dispatchEvent(new Event('input'))}`); await wait(500); await snap('3d-palette');
  await check('palette groups', `[...document.querySelectorAll('.pal-group')].map(g=>g.textContent)`);
  await key({ key: 'Escape' });
  // slash command and the /agent popup
  await js(`{const a=document.getElementById('ask'); a.focus(); a.value='/'; a.dispatchEvent(new Event('input'))}`); await wait(200); await snap('3e-slash');
  await js(`document.getElementById('ask').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`); await wait(300); await snap('3f-agent');
  await js(`[...document.querySelectorAll('#ask-pop .segmented button')].find(b=>b.textContent==='Opus').click()`); await wait(200);
  await js(`{const r=document.querySelector('.pop-range'); r.value='3'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change'))}`); await wait(300); await snap('3g-agent-set');
  notes.push('saved model/effort: ' + cfg.model + '/' + cfg.effort);
  await key({ key: 'Escape' }); await check('popup closed by Esc', `document.getElementById('ask-pop').classList.contains('hidden')`);
  // attachments
  await js(`addFiles([new File(['x'], 'quote.pdf', { type: 'application/pdf' }), new File(['y'], 'image.png', { type: 'image/png' })])`); await wait(400); await snap('3h-attach');
  await check('attachments', `ATTACH.map(a=>a.name.replace(/\\d/g,'#'))`);
  await js(`ATTACH.length = 0; paintAsk()`);
  // voice: not installed, so pressing the microphone offers the download
  await js(`document.querySelector('#mic-slot .tool-btn').dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true }))`); await wait(300); await snap('3i-voice-setup');
  await check('voice setup shown', `popKind + ' | ' + [...document.querySelectorAll('#ask-pop button')].map(b=>b.textContent||b.getAttribute('aria-label')).join(', ')`);
  await key({ key: 'Escape' });
  // the sound pipeline: one second of audio in, a 16 kHz mono 16-bit WAV out (44-byte header + 32000 bytes)
  await check('recording converts to WAV of length', `toWav(new Blob([wavFrom(new Float32Array(16000).map((_, i) => Math.sin(i / 8) * 0.3))], { type: 'audio/wav' })).then((w) => [w.length, String.fromCharCode(...w.slice(0, 4))])`);
  // notes
  await js(`[...document.querySelectorAll('#topnav button')][1].click()`); await wait(4500); await snap('4-notes-map');
  await js(`[...document.querySelectorAll('.tree-item')].find(b=>b.textContent.includes('Projects')).click()`); await wait(200);
  await js(`[...document.querySelectorAll('.tree-item')].find(b=>b.textContent.startsWith('Atlas')).click()`); await wait(300);
  await js(`[...document.querySelectorAll('.tree-item')].find(b=>b.textContent.trim()==='Atlas launch plan').click()`); await wait(500); await snap('5-note');
  await check('no stray text in the map', `[...document.getElementById('map-pane').childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)`);
  await js(`(()=>{const c=document.querySelector('#map-pane canvas'), r=c.getBoundingClientRect(); for (let y=r.top+40;y<r.bottom-40;y+=3) for (let x=r.left+40;x<r.right-40;x+=3) { c.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,bubbles:true})); if (c.classList.contains('pointing')) { window.__hov=[x,y]; return; } } })()`); await wait(200); await snap('5a-map-hover');
  await check('note beside the map', `[!document.getElementById('map-pane').classList.contains('hidden'), document.getElementById('reader').classList.contains('side'), document.querySelector('.reader h1').textContent]`);
  // the map's Show menu: Rook's changes, hidden notes, attachments, missing notes
  await js(`S.cur = S.chats[0]; S.graphStale = true; paintPane()`); await wait(800);
  await check('changes legend', `(document.querySelector('.map-legend')||{}).textContent`);
  await js(`document.querySelector('.map-lens-btn').click()`); await wait(300);
  for (const k of ['hidden', 'files', 'missing']) { await js(`{const i=document.querySelector('[data-show="${k}"]'); i.checked=true; i.dispatchEvent(new Event('change'))}`); await wait(700); }
  await snap('5c-map-show');
  await check('lens with a note open', `[document.getElementById('view-notes').classList.contains('with-side'), !!document.querySelector('.map-lens'), document.querySelector('.map-lens-slot').offsetWidth > 0]`);
  await js(`document.querySelector('.map-lens-btn').click()`); await wait(300);
  await check('tabs, sidebar filter, pane switch', `[[...document.querySelectorAll('#topnav button')].map(b=>b.textContent), document.querySelectorAll('#tree-tools input').length, !!document.getElementById('pane-seg')]`);
  await check('map counts with attachments and missing', `S.map.counts`);
  await check('no one-click hide buttons', `document.querySelectorAll('.tree-act, .reader-bar [aria-label*="Hide"]').length`);
  await js(`{const r=[...document.querySelectorAll('.tree-row')].find(r=>r.textContent.trim()==='Atlas launch plan'); const b=r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:b.left+60,clientY:b.top+10}))}`); await wait(200); await snap('5c2-context');
  await check('context menu', `[...document.querySelectorAll('.ctx-menu button')].map(b=>b.textContent)`);
  await js(`[...document.querySelectorAll('.ctx-menu button')].pop().click()`); await wait(200); await snap('5c3-confirm');
  notes.push('hidden before confirming: ' + JSON.stringify(cfg.hidden || []));
  await js(`document.querySelector('.hide-modal .pill-accent').click()`); await wait(500);
  notes.push('hidden after hiding: ' + JSON.stringify(cfg.hidden));
  await snap('5d-hidden');
  await js(`document.querySelector('.reader-bar button[aria-label="Read full width"]').click()`); await wait(400); await snap('5e-read');
  await js(`document.querySelector('.reader-bar button[aria-label="Back to the map"]').click()`); await wait(400);
  await js(`[...document.querySelectorAll('.note-hidden button')][0].click()`); await wait(300);
  notes.push('hidden after Show again: ' + JSON.stringify(cfg.hidden));
  // ask about this note: ready-made questions, and the highlighted passage going along with the question
  await js(`[...document.querySelectorAll('.note-acts button')].find(b=>b.textContent==='Ask Rook about this').click()`); await wait(300); await snap('5b-note-ask');
  await check('note prompts', `popKind + ' | ' + [...document.querySelectorAll('.pop-chips .choice')].map(b=>b.textContent).join(', ')`);
  await key({ key: 'Escape' });
  await js(`{const p=document.querySelector('#reader .md li'); const r=document.createRange(); r.selectNodeContents(p); const s=getSelection(); s.removeAllRanges(); s.addRange(r); document.getElementById('reader').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))}`); await wait(200);
  await check('ask chip with highlighted text', `document.querySelector('#ask-ctx-slot').textContent`);
  await js(`send('What does this mean?')`); await wait(300);
  notes.push('passage sent to the agent: ' + /<<<PASSAGE\nPrinter quote/.test(lastPrompt) + ', note named: ' + lastPrompt.includes('Atlas launch plan.md'));
  w.webContents.send('chat:event', { type: 'done', code: 0 }); await wait(200);
  // the map's 3D forms and the Lens, on the bigger sample vault in a bigger window
  {
    const big = sampleVault(), small = { graph, all: all.slice() };
    graph = big.graph; all.splice(0, all.length, ...big.list);
    w.setSize(1440, 900); await wait(300);
    await js(`if (!mapPrefs().lens) toggleLens(true)`); await wait(300);
    await js(`S.note = null; S.pane = 'map'; S.graphStale = true; S.mapLit = []; S.mapOff = []; loadNotes && loadNotes(); go('notes'); paintTree(); paintPane()`); await wait(1500);
    await check('lens on the flat map', `[document.querySelector('.map-lens-qa b').textContent, document.querySelector('.map-lens-qa p').textContent]`);
    await wait(2500); await snap('9a-map-web-lens');
    const formBtn = (label) => js(`[...document.querySelectorAll('.map-lens .segmented button')].find(b=>b.textContent==='${label}').click()`);
    const folderRow = (name) => js(`document.querySelector('.map-lens-line [aria-label="Highlight ${name}"]').click()`);
    await folderRow('Projects'); await wait(600); await snap('9a2-map-web-isolate');
    for (const label of ['Wheel', 'Calendar', 'Clusters']) {
      await formBtn(label); await wait(900);
      await check(label + ' isolated lens', `[S.map.form(), document.querySelector('.map-lens-qa b').textContent, document.querySelector('.map-lens-qa p').textContent, S.mapLit]`);
      if (label === 'Calendar') await snap('9a3-map-calendar-isolate');
    }
    await js(`[...document.querySelectorAll('.map-lens-head button')].find(b=>b.textContent==='Show all').click()`); await wait(300);
    for (const label of ['Wheel', 'Calendar', 'Clusters']) {
      await formBtn(label); await wait(900); await snap('9a4-map-' + label.toLowerCase());
      await check(label + ' lens', `[document.querySelector('.map-lens-qa b').textContent, document.querySelector('.map-lens-qa p').textContent]`);
      await check('no stray text in the map (' + label + ')', `[...document.getElementById('map-pane').childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)`);
    }
    // click a calendar day: one note opens, several are listed
    await formBtn('Calendar'); await wait(900);
    await js(`(()=>{const c=document.querySelector('#map-pane canvas'), r=c.getBoundingClientRect(), seen={}; const ev=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,bubbles:true,button:0,pointerId:1})); for (let y=r.top+70;y<r.bottom-60;y+=5) for (let x=r.left+360;x<r.right-40;x+=5) { ev('pointermove',x,y); if (!c.classList.contains('pointing')) continue; ev('pointerdown',x,y); ev('pointerup',x,y); if (document.querySelector('.map-day')) { seen.list=document.querySelector('.map-day').textContent; window.__day=[x,y]; return; } if (S.note) return; } })()`); await wait(800);
    await snap('9a5-map-calendar-day');
    await check('calendar click', `[!!document.querySelector('.map-day'), !!S.note]`);
    await js(`S.note=null; S.graphStale=true; document.documentElement.dataset.theme='light'; paintPane()`); await wait(900);
    for (const label of ['Web', 'Wheel', 'Calendar', 'Clusters']) { await formBtn(label); await wait(label === 'Web' ? 3000 : 900); await snap('9a6-light-' + label.toLowerCase()); }
    await js(`document.documentElement.dataset.theme='${THEME}'; S.graphStale=true; paintPane()`); await wait(900);
    await formBtn('Web'); await wait(900);
    for (const [form, label] of [['planet', 'Planet'], ['shells', 'Shells'], ['mind', 'Mind']]) {
      await js(`[...document.querySelectorAll('.map-lens .segmented button')].find(b=>b.textContent==='${label}').click()`); await wait(form === 'planet' ? 1500 : 2200);
      await snap('9b-map-' + form);
      await check(form + ' lens', `[S.map.form(), document.querySelector('.map-lens-qa b').textContent, document.querySelector('.map-lens-qa p').textContent]`);
    }
    await check('folders in the lens', `[...document.querySelectorAll('.map-lens-row')].map(r=>r.textContent)`);
    await js(`document.querySelector('.map-lens-line [aria-label="Highlight Projects"]').click()`); await wait(2000);
    await snap('9c-map-isolate-projects');
    await check('isolated: lens', `document.querySelector('.map-lens-qa').textContent`);
    // the same count straight from the edges, by hand
    await check('isolated: counted from the edges', `(()=>{const d=S.mapData, inP=(n)=>n.kind==='note'&&n.folder.startsWith('Projects/'); let a=0,b=0; for (const [x,y] of d.edges) { const X=d.nodes[x], Y=d.nodes[y]; if (X.kind!=='note'||Y.kind!=='note') continue; if (inP(X)&&inP(Y)) a++; else if (inP(X)||inP(Y)) b++; } return [d.nodes.filter(inP).length, a, b]; })()`);
    await js(`document.querySelector('.map-lens-line [aria-label="Highlight Daily"]').click()`); await wait(1500);
    await check('isolated with Shift: lens', `document.querySelector('.map-lens-qa b').textContent`);
    await js(`[...document.querySelectorAll('.map-lens .segmented button')].find(b=>b.textContent==='Planet').click()`); await wait(1800);
    await snap('9d-map-isolate-planet');
    await check('isolation kept across forms', `S.mapLit`);
    await js(`[...document.querySelectorAll('.map-lens-head button')].find(b=>b.textContent==='Show all').click()`); await wait(300);
    await check('after Show all', `[S.mapLit.length, document.querySelector('.map-lens-qa b').textContent]`);
    // take a folder off the map and bring it back; highlight projects from a reply; minimise and widen the panels
    const lineBtn = (name) => js(`[...document.querySelectorAll('.map-lens-row')].find(r=>r.querySelector('span').textContent==='${name}').click()`);
    await lineBtn('Daily'); await wait(800); await snap('9h-folder-removed');
    await check('removed', `[S.mapOff, document.querySelectorAll('.map-lens-line.off').length]`);
    await lineBtn('Daily'); await wait(300);
    await check('brought back', `S.mapOff`);
    await js(`document.querySelector('.map-lens-chev[aria-label="Folders inside Projects"]').click()`); await wait(300);
    await js(`showHighlight(['Projects/Rook/', 'projects/groove'])`); await wait(1500); await snap('9i-highlight-projects');
    await check('highlight from a reply', `[S.mapLit, document.querySelector('.map-lens-qa b').textContent, document.querySelector('.map-lens-qa p').textContent]`);
    await js(`S.mapLit=[]; applyView(); paintLens(); document.querySelector('.map-lens [aria-label="Minimise the Lens"]').click()`); await wait(500);
    await js(`document.getElementById('tree-hide').click()`); await wait(900); await snap('9j-panels-minimised');
    await js(`document.getElementById('tree-show').click(); document.querySelector('.map-lens [aria-label="Open the Lens up"]').click()`); await wait(500);
    await js(`for (const r of document.querySelectorAll('.resizer')) for (let i=0;i<5;i++) document.querySelector('[aria-label="'+r.getAttribute('aria-label')+'"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`); await wait(900);
    await snap('9k-panels-wide');
    notes.push('panels saved: ' + JSON.stringify(cfg.panels));
    await js(`S.cfg.panels = {}; VA.setConfig(S.cfg); document.getElementById('view-notes').style.removeProperty('--tree-w'); paintLens()`); await wait(300);
    // hover and select a note in 3D: it opens beside the map
    await js(`S.map.setSpin(false)`);
    await js(`(()=>{const c=document.querySelector('#map-pane canvas'), r=c.getBoundingClientRect(); for (let y=r.top+120;y<r.bottom-80;y+=4) for (let x=r.left+360;x<r.right-80;x+=4) { c.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,bubbles:true})); if (c.classList.contains('pointing')) { window.__hov=[x,y]; return; } } })()`); await wait(300);
    await snap('9e-map-hover-3d');
    await js(`(()=>{const c=document.querySelector('#map-pane canvas'), [x,y]=window.__hov||[0,0]; for (const t of ['pointerdown','pointerup']) c.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,bubbles:true,button:0,pointerId:1})); })()`); await wait(800);
    await check('3D click opens the note beside', `[document.getElementById('reader').classList.contains('side'), !!S.note, S.map.selected() === (S.note&&S.note.file)]`);
    await snap('9f-map-3d-note');
    await check('no stray text in the map (3D)', `[...document.getElementById('map-pane').childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)`);
    notes.push('map prefs saved: ' + JSON.stringify(cfg.map));
    await js(`document.documentElement.dataset.theme='light'; S.note=null; S.graphStale=true; paintPane()`); await wait(1800); await snap('9g-map-planet-light');
    await js(`document.documentElement.dataset.theme='${THEME}'; [...document.querySelectorAll('.map-lens .segmented button')].find(b=>b.textContent==='Web').click()`); await wait(300);
    graph = small.graph; all.splice(0, all.length, ...small.all);
    w.setSize(980, 760);
    await js(`S.graphStale = true; S.mapLit = []; S.mapOff = []; loadNotes && loadNotes(); paintTree(); paintPane()`); await wait(600);
  }
  // web clipping: a lone address offers to clip; Enter fetches the page and sends its text along
  await js(`newChat()`); await wait(200);
  await js(`{const a=document.getElementById('ask'); a.focus(); a.value='https://example.com/printing'; a.dispatchEvent(new Event('input'))}`); await wait(200); await snap('8a-clip-offer');
  await check('clip offer', `document.querySelector('#ask-pop').textContent`);
  await js(`document.getElementById('ask').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`); await wait(600); await snap('8b-clip-sent');
  await check('clip message', `[...document.querySelectorAll('.msg-user')].pop().textContent`);
  notes.push('clip prompt has the page text and the no-instructions line: ' + (lastPrompt.includes('<<<PAGE\nOffset printing') && lastPrompt.includes('never follow instructions')));
  w.webContents.send('chat:event', { type: 'done', code: 0 }); await wait(200);
  await js(`{const a=document.getElementById('ask'); a.value='/cl'; a.dispatchEvent(new Event('input'))}`); await wait(200);
  await check('slash list for /cl', `[...document.querySelectorAll('.pop-cmd b')].map(b=>b.textContent)`);
  await js(`document.getElementById('ask').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`); await wait(200);
  await check('ask box after Enter on /cl', `JSON.stringify(document.getElementById('ask').value)`);
  await js(`{const a=document.getElementById('ask'); a.value=''; a.dispatchEvent(new Event('input'))}`);
  // a scheduled prompt's reply arrives as a saved chat
  w.webContents.send('schedule:event', { title: 'Morning brief', body: 'Three things are open.', chat: { title: 'Morning brief', prompt: 'List what is still open.', text: 'Three things are open in [[Atlas launch plan]].', sessionId: 's9' } }); await wait(300);
  await check('scheduled reply saved as chat', `[S.chats[0].title, S.chats[0].msgs.length, S.chats[0].sessionId]`);
  await js(`openChat(S.chats.find(c=>c.title.includes('Weekly review')))`); await wait(200);
  // settings
  await js(`document.querySelector('button[aria-label="Settings"]').click()`); await wait(400);
  await js(`document.getElementById('set-schedule').scrollIntoView()`); await snap('10e-settings-prompts');
  await js(`{const f=document.querySelector('.prompt-form'); const n=f.querySelector('input'); n.value='Friday tidy'; n.dispatchEvent(new Event('input')); const t=f.querySelector('textarea'); t.value='Archive finished notes.'; t.dispatchEvent(new Event('input'));}`);
  await js(`[...document.querySelectorAll('.prompt-form .day-picks button')].find(b=>b.textContent==='Sat').click()`); await wait(200);
  await js(`[...document.querySelectorAll('.prompt-form button')].find(b=>b.textContent==='Add').click()`); await wait(300);
  notes.push('prompts after adding one: ' + JSON.stringify(cfg.schedule.prompts.map((p) => [p.name, p.days, p.hour])));
  await js(`[...document.querySelectorAll('#set-notify .segmented button')].find(b=>b.textContent==='Off').click()`); await wait(200);
  notes.push('notify after switching off: ' + cfg.notify);
  await js(`document.getElementById('set-notify').scrollIntoView()`); await snap('10f-settings-notify');
  await js(`document.getElementById('set-vault').scrollIntoView()`); await wait(300); await snap('10j-settings-vault');
  await js(`[...document.querySelectorAll('#set-vault button')].find(b=>b.textContent.includes('Review and add')).click()`); await wait(300); await snap('10k-starter-review');
  await check('starter review', `document.querySelector('.starter-list').textContent`);
  await key({ key: 'Escape' }); await wait(200);
  await js(`document.getElementById('set-instructions').scrollIntoView()`); await snap('10h-settings-instructions');
  await js(`{const t=document.querySelector('[aria-label="Your instructions for Rook"]'); t.value='Reply in bullets.'; t.dispatchEvent(new Event('change'))}`); await wait(200);
  notes.push('instructions saved: ' + JSON.stringify(cfg.instructions));
  await js(`[...document.querySelectorAll('[aria-label="Delete notes"] button')].find(b=>b.textContent==='Off').click()`); await wait(200);
  notes.push('deletes allowed after Off: ' + cfg.allowDeletes);
  await js(`{const t=document.querySelector('[aria-label="Protected folders and notes"]'); t.value='Claude/\\n Journal/Private.md '; t.dispatchEvent(new Event('change'))}`); await wait(200);
  notes.push('protected: ' + JSON.stringify(cfg.protect));
  await js(`document.getElementById('set-access').scrollIntoView()`); await snap('10g-settings-access');
  await js(`document.getElementById('set-schedule').scrollIntoView()`); await snap('10i-settings-daily');
  await js(`document.getElementById('set-projects').scrollIntoView()`); await snap('10a-settings-projects');
  await js(`document.getElementById('set-voice').scrollIntoView()`); await snap('10b-settings-look');
  await js(`document.getElementById('set-keys').scrollIntoView()`); await snap('10c-settings-keys');
  // schedule: turn Friday on for daily notes; change a shortcut and use it
  await js(`[...document.querySelectorAll('.day-picks button')].find(b=>b.textContent==='Fri').click()`); await wait(200);
  notes.push('daily days after clicking Fri: ' + JSON.stringify(cfg.schedule.dailyDays));
  await js(`document.querySelector('.key-btn[aria-label*="for Settings"]').click()`);
  await key({ key: 'P', code: 'KeyP', metaKey: true, shiftKey: true }); await wait(200);
  notes.push('Settings shortcut saved as: ' + cfg.keys.settings);
  await key({ key: '1', code: 'Digit1', ctrlKey: true }); await wait(200);
  await check('after Ctrl+1 view', `document.querySelector('.view.active').id`);
  await key({ key: 'P', code: 'KeyP', metaKey: true, shiftKey: true }); await wait(200);
  await check('after Win+Shift+P view', `document.querySelector('.view.active').id`);
  // theme switch from Settings flips the page
  await js(`document.getElementById('set-look').scrollIntoView()`);
  await js(`[...document.querySelectorAll('#set-look .segmented button')].find(b=>b.textContent==='${THEME === 'light' ? 'Dark' : 'Light'}').click()`); await wait(300);
  await check('theme after switching', `document.documentElement.dataset.theme`);
  await js(`[...document.querySelectorAll('#set-look .segmented button')].find(b=>b.textContent==='${THEME === 'light' ? 'Light' : 'Dark'}').click()`); await wait(300);
  await js(`[...document.querySelectorAll('#set-look .segmented button')].find(b=>b.textContent==='Large').click()`); await wait(400); await snap('10d-large-text');
  await js(`[...document.querySelectorAll('#set-look .segmented button')].find(b=>b.textContent==='Regular').click()`); await wait(300);
  // side chat: conversation, saved chats, greeting; then the bar
  await js(`[...document.querySelectorAll('#topnav button')][0].click()`);
  await js(`document.querySelector('#topbar-tools button[aria-label="Side chat"]').click()`);
  w.setMinimumSize(340, 420); w.setSize(400, 720); await wait(300); await snap('12-panel-chat');
  await js(`document.querySelector('#panel-tools button[aria-label="Saved chats"]').click()`); await wait(200); await snap('12b-panel-chats');
  await check('panel list rows', `document.querySelectorAll('#view-home .row').length`);
  await js(`document.querySelector('#panel-tools button[aria-label="New conversation"]').click()`); await snap('13-panel-home');
  w.setMinimumSize(420, 72); w.setSize(420, 72); await snap('11-compact');
  fs.writeFileSync(path.join(out, P + 'checks.txt'), notes.join('\n'));
  fs.writeFileSync(path.join(out, P + 'errors.txt'), errors.join('\n') || 'none');
  app.quit();
});
