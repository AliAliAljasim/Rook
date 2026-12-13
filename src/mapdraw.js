// What the three map renderers (graph.js, flat.js, space.js) draw with: the theme's colours, glow sprites and names
// with a halo behind them. window.RookDraw.
(function () {
  const L = window.RookLayout;
  // Theme colours from the stylesheet; folder colours from maplayout's palette for the theme.
  let key = null, val = null;
  function colours() {
    const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    if (theme === key) return val;
    key = theme;
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    const hex = (x, d) => (/^#[0-9a-f]{6}$/i.test(x) ? x : d);
    const dark = theme === 'dark';
    return (val = { theme, dark, pal: L.palette(theme), bg: hex(v('--bg'), dark ? '#131211' : '#F7F3EC'), fg: hex(v('--fg-2'), '#F6F1EA'),
      accent: v('--accent') || '#E0A458', accentRgb: v('--accent-rgb') || '224,164,88', muted: hex(v('--muted-2'), '#8F887E'), ov: v('--ov') || '255,255,255' });
  }
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  // A soft glow per colour, drawn once and stamped under each point.
  const sprites = {};
  function sprite(col) {
    if (sprites[col]) return sprites[col];
    const s = document.createElement('canvas'); s.width = s.height = 64;
    const g = s.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, col); gr.addColorStop(0.2, col + 'aa'); gr.addColorStop(0.5, col + '30'); gr.addColorStop(1, col + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (sprites[col] = s);
  }
  // Names that would overlap are moved a line or two (nudge), or left out unless they must show (force).
  // placed: the boxes already taken in this frame. All sizes are screen pixels.
  function label(ctx, C, text, x, y, o = {}) {
    const size = o.size || 12, t = text.length > 30 ? text.slice(0, 29) + '…' : text, font = `600 ${size}px "Instrument Sans", system-ui, sans-serif`;
    const mono = `400 ${size - 1}px "DM Mono", monospace`, count = o.count == null ? '' : String(o.count);
    ctx.font = font; const tw = ctx.measureText(t).width;
    ctx.font = mono; const cw = count ? ctx.measureText(count).width + 6 : 0;
    const wide = tw + cw + 12, high = size + 5;
    const hit = () => o.placed && o.placed.some((b) => Math.abs(b[0] - x) * 2 < b[2] + wide && Math.abs(b[1] - y) * 2 < b[3] + high);
    for (let k = 0; o.nudge && k < 4 && hit(); k++) y += high * (k % 2 ? -1 : 1) * (k + 1);
    if (!o.force && hit()) return;
    if (o.placed) o.placed.push([x, y, wide, high]);
    const left = x - (tw + cw) / 2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = rgba(C.bg, 0.85);
    ctx.font = font; ctx.strokeText(t, left, y); ctx.fillStyle = o.color || rgba(C.fg, o.alpha ?? 0.92); ctx.fillText(t, left, y);
    if (count) { ctx.font = mono; ctx.strokeText(count, left + tw + 6, y + 0.5); ctx.fillStyle = C.muted; ctx.fillText(count, left + tw + 6, y + 0.5); }
  }
  window.RookDraw = { colours, rgba, sprite, label };
})();
