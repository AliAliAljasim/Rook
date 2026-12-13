// Cleans the settings added for the Notes page, animations, the agent's instructions and limits, and daily notes, before
// config:set writes them. config:set keeps only the fields it knows, so every new setting has to be listed here
// (or in config:set itself), or it is silently dropped on the next save. Tests: test/settings.test.js.
const { protectList } = require('./policy');

const rel = (p) => String(p || '').trim().replace(/\\/g, '/').replace(/^\.?\/+/, '');
const safeRel = (p) => { const r = rel(p); return r && !r.split('/').includes('..') && r.length <= 300 ? r : ''; };
const bool = (v, cur) => (typeof v === 'boolean' ? v : cur);

const MAP_FORMS = ['web', 'wheel', 'calendar', 'clusters', 'planet', 'shells', 'mind'];
function mapPrefs(m, cur) {
  const was = cur && typeof cur === 'object' ? cur : {};
  if (!m || typeof m !== 'object') m = was;
  const on = (k) => (typeof m[k] === 'boolean' ? m[k] : was[k] !== false);
  return { form: MAP_FORMS.includes(m.form) ? m.form : MAP_FORMS.includes(was.form) ? was.form : 'web', spin: on('spin'),
    // a name of its own, off unless chosen: an earlier build saved "names: true" for everyone
    hubNames: typeof m.hubNames === 'boolean' ? m.hubNames : !!was.hubNames, links: on('links'), lens: typeof m.lens === 'boolean' ? m.lens : !!was.lens }; // the Lens starts closed
}

// Panel sizes (px) and which panels are put away. No width saved means the stylesheet's own.
function panelPrefs(p, cur) {
  const was = cur && typeof cur === 'object' ? cur : {};
  if (!p || typeof p !== 'object') p = was;
  const out = {};
  for (const [k, lo, hi] of [['treeW', 180, 480], ['lensW', 240, 520]]) { const v = Number(p[k] ?? was[k]); if (v) out[k] = Math.round(Math.max(lo, Math.min(hi, v))); }
  for (const k of ['treeMin', 'lensMin']) out[k] = typeof p[k] === 'boolean' ? p[k] : !!was[k];
  return out;
}

function cleanExtras(c, cur) {
  const show = c.mapShow && typeof c.mapShow === 'object' ? c.mapShow : cur.mapShow || {};
  const daily = typeof c.dailyNote === 'string' ? safeRel(c.dailyNote) : cur.dailyNote;
  return {
    motion: ['on', 'system', 'off'].includes(c.motion) ? c.motion : cur.motion,
    // hidden keeps the trailing slash that marks a folder
    hidden: Array.isArray(c.hidden) ? [...new Set(c.hidden.map(safeRel).filter(Boolean))].slice(0, 500) : cur.hidden,
    // when the user last opened each note Rook changed (file -> ms), so its "changed" mark can be cleared
    seen: c.seen && typeof c.seen === 'object' ? Object.fromEntries(Object.entries(c.seen).map(([f, t]) => [safeRel(f), Number(t)])
      .filter(([f, t]) => f && Number.isFinite(t)).slice(-500)) : cur.seen,
    // the map's form and Lens switches
    map: mapPrefs(c.map, cur.map),
    panels: panelPrefs(c.panels, cur.panels),
    mapShow: { hidden: !!show.hidden, files: !!show.files, missing: !!show.missing, changes: show.changes !== false, tags: show.tags !== false, folders: show.folders !== false },
    instructions: typeof c.instructions === 'string' ? c.instructions.slice(0, 8000) : cur.instructions,
    allowMoves: bool(c.allowMoves, cur.allowMoves),
    allowDeletes: bool(c.allowDeletes, cur.allowDeletes),
    protect: Array.isArray(c.protect) ? [...new Set(protectList(c.protect))].slice(0, 100) : cur.protect,
    // a daily-note location must name a dated .md file, or it is left to the vault ('')
    dailyNote: daily && /\.md$/i.test(daily) && daily.includes('{DD}') ? daily : '',
    dailyTemplate: typeof c.dailyTemplate === 'string' ? safeRel(c.dailyTemplate) : cur.dailyTemplate
  };
}

module.exports = { cleanExtras, MAP_FORMS };
