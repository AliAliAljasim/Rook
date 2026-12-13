const test = require('node:test');
const assert = require('node:assert');
const { cleanExtras } = require('../src/settings');

const cur = { motion: 'on', hidden: [], seen: {}, mapShow: { changes: true }, instructions: '', allowMoves: true, allowDeletes: true, protect: [], dailyNote: '', dailyTemplate: '' };

test('new settings survive a save, cleaned', () => {
  const out = cleanExtras({ motion: 'off', hidden: ['Claude/', 'a/../b.md', 'Claude/', ' x.md '], mapShow: { files: 1 }, instructions: 'Be brief.',
    allowMoves: false, allowDeletes: 'no', protect: ['Claude/', '../etc'], dailyNote: '01 Daily/{YYYY}/{MM}/{YYYY}-{MM}-{DD}.md', dailyTemplate: 'Templates/daily.md' }, cur);
  assert.deepEqual(out, { motion: 'off', hidden: ['Claude/', 'x.md'], seen: {}, map: { form: 'web', spin: true, hubNames: false, links: true, lens: false }, panels: { treeMin: false, lensMin: false }, mapShow: { hidden: false, files: true, missing: false, changes: true, tags: true, folders: true }, instructions: 'Be brief.',
    allowMoves: false, allowDeletes: true, protect: ['Claude'], dailyNote: '01 Daily/{YYYY}/{MM}/{YYYY}-{MM}-{DD}.md', dailyTemplate: 'Templates/daily.md' });
});

test('missing fields keep what was saved; a daily location without a date falls back to the vault', () => {
  const kept = cleanExtras({}, { ...cur, motion: 'system', hidden: ['A/'], instructions: 'x', dailyNote: 'D/{YYYY}-{MM}-{DD}.md' });
  assert.equal(kept.motion, 'system'); assert.deepEqual(kept.hidden, ['A/']); assert.equal(kept.instructions, 'x'); assert.equal(kept.dailyNote, 'D/{YYYY}-{MM}-{DD}.md');
  assert.equal(cleanExtras({ dailyNote: 'Daily/today.md' }, cur).dailyNote, '');
});

test('seen notes keep only safe paths and real times', () => {
  const out = cleanExtras({ seen: { 'a/b.md': 5, '../x.md': 6, 'c.md': 'soon', 'd\\e.md': '7' } }, cur);
  assert.deepEqual(out.seen, { 'a/b.md': 5, 'd/e.md': 7 });
  assert.deepEqual(cleanExtras({}, { ...cur, seen: { 'k.md': 1 } }).seen, { 'k.md': 1 });
});

test('the map form and Lens switches: known forms only, switches are booleans, missing ones keep what was saved', () => {
  assert.deepEqual(cleanExtras({ map: { form: 'mind', spin: false, hubNames: 'yes' } }, cur).map, { form: 'mind', spin: false, hubNames: false, links: true, lens: false });
  for (const form of ['wheel', 'calendar', 'clusters']) assert.equal(cleanExtras({ map: { form } }, cur).map.form, form);
  assert.deepEqual(cleanExtras({ map: { form: 'cube' } }, { ...cur, map: { form: 'shells', links: false } }).map, { form: 'shells', spin: true, hubNames: false, links: false, lens: false });
  assert.deepEqual(cleanExtras({}, { ...cur, map: { form: 'planet', lens: true } }).map.lens, true);
});

test('panel sizes are kept within bounds; minimised panels stay so', () => {
  assert.deepEqual(cleanExtras({ panels: { treeW: 9999, lensW: 'x', treeMin: true } }, cur).panels, { treeW: 480, treeMin: true, lensMin: false });
  assert.deepEqual(cleanExtras({}, { ...cur, panels: { lensW: 400, lensMin: true } }).panels, { lensW: 400, treeMin: false, lensMin: true });
});
