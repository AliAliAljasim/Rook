// The Map: a force-directed graph of notes (dots) and [[links]] (lines), drawn on a canvas.
// Notes glow in their folder's colour and drift towards their folder, longer notes carry specks, and the most
// linked ones are always named. Folders can be isolated from the Lens.
// Pan by dragging the background, zoom with the wheel, drag a dot to move it, click a dot to select it.
// Kinds: notes are dots, attachments small squares, links to notes that do not exist hollow rings, tags small
// accent dots and folders open rings. Hidden notes (shown only when asked) are faint; notes Rook changed carry a
// pulsing accent ring. Links are drawn as slightly curved fibres, and faint signals travel along them from note to
// note, so the map reads as a web of connected thoughts (still when the user asks for less motion).
(function () {
  const L = window.RookLayout, D = window.RookDraw;
  const rgba = D.rgba;

  function create(canvas, data, opts) {
    const base = L.base(data), SP = L.specks(data.nodes);
    let names = opts.names !== false, links = opts.links !== false, iso = null, gone = new Set(), inset = opts.inset || 0;
    const insetNow = () => (typeof inset === 'function' ? inset() : inset) || 0;
    const ctx = canvas.getContext('2d');
    const reduce = document.documentElement.dataset.motion === 'reduce';
    const n = data.nodes.length;
    const known = opts.positions || new Map(); // where the dots were last time, so a rebuilt map does not jump
    let placed = 0;
    // Each coloured folder has an anchor on a circle; its notes drift towards it, so folders gather into colours.
    const ringed = base.G.list.map((g, i) => i).filter((i) => base.G.list[i].slot !== 'other' && base.G.list[i].slot !== 'home');
    const reach = 110 + 17 * Math.sqrt(n);
    const anchors = new Map(ringed.map((g, k) => { const a = k / ringed.length * Math.PI * 2 - Math.PI / 2; return [g, [Math.cos(a) * reach * 1.2, Math.sin(a) * reach]]; }));
    const nodes = data.nodes.map((d, i) => {
      const a = i * 2.399963, r = 26 * Math.sqrt(i + 1); // sunflower start: spread out, deterministic
      const p = known.get(d.id); if (p) placed++;
      return { ...d, i, g: base.G.of[i], hub: !!base.hub[i], links: base.deg[i], x: p ? p.x : Math.cos(a) * r, y: p ? p.y : Math.sin(a) * r, vx: 0, vy: 0, deg: 0, nb: new Set() };
    });
    const kindOf = (d) => d.kind || 'note';
    const edges = data.edges.map(([a, b]) => {
      const A = nodes[a], B = nodes[b];
      A.deg++; B.deg++; A.nb.add(b); B.nb.add(a);
      // Tag and folder joins are shorter and fainter than real links, so they gather notes without hiding them.
      const hub = kindOf(A) === 'tag' || kindOf(B) === 'tag' ? 'tag' : kindOf(A) === 'folder' || kindOf(B) === 'folder' ? 'folder' : '';
      const e = [A, B]; e.hub = hub;
      // links across folders pull gently, or the folders would merge
      e.pull = !hub && anchors.has(base.G.of[a]) && anchors.has(base.G.of[b]) && base.G.of[a] !== base.G.of[b] ? 0.02 : 1;
      e.rest = hub === 'tag' ? 48 : hub === 'folder' ? 62 : 40;
      e.bend = (((a * 7919 + b * 104729) % 13) / 12 - 0.5) * 0.36; // a fixed, per-link curve
      A.ed = A.ed || []; B.ed = B.ed || []; A.ed.push(e); B.ed.push(e);
      return e;
    });
    nodes.forEach((d) => {
      const k = kindOf(d);
      d.r = k === 'tag' ? 1.8 + Math.min(4, Math.sqrt(d.deg) * 0.8) : k === 'folder' ? 3 + Math.min(6, Math.sqrt(d.deg) * 1.1)
        : (k !== 'note' ? 2.2 : 2.6) + Math.min(8, Math.sqrt(d.deg) * 1.4);
      d.fire = 0;
    });
    // Signals: a few bright points crossing links. One that arrives lights its note and usually carries on along
    // another of that note's links, like a thought moving through the web.
    const pulses = [];
    const pulseCount = reduce || !edges.length ? 0 : Math.min(48, Math.max(4, Math.round(edges.length * 0.12)));
    function launch(p, from) {
      const pool = from && from.ed && from.ed.length && Math.random() < 0.8 ? from.ed : edges;
      const e = pool[(Math.random() * pool.length) | 0];
      p.e = e; p.t = 0; p.fwd = from ? e[0] === from : Math.random() < 0.5;
      p.speed = (e.hub ? 0.016 : 0.009) * (0.7 + Math.random() * 0.6);
    }
    for (let k = 0; k < pulseCount; k++) { const p = {}; launch(p); p.t = Math.random(); pulses.push(p); }
    let lastT = 0;
    function stepPulses(now) {
      const dt = lastT ? Math.min(3, (now - lastT) / 16.7) : 1; lastT = now;
      for (const d of nodes) if (d.fire) d.fire = Math.max(0, d.fire - 0.03 * dt);
      for (const p of pulses) {
        p.t += p.speed * dt;
        if (p.t >= 1) { const to = p.fwd ? p.e[1] : p.e[0]; to.fire = 1; launch(p, to); }
      }
    }
    const ctrl = (e) => { // the control point of a link's curve
      const [a, b] = e, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      return { x: mx - (b.y - a.y) * e.bend, y: my + (b.x - a.x) * e.bend };
    };
    const along = (e, t) => {
      const [a, b] = e, c = ctrl(e), u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
    };
    let changed = new Map(opts.changed || []); // id -> what Rook did to it

    // A map rebuilt with the same notes starts nearly settled, from where it was.
    let scale = 1, tx = 0, ty = 0, alpha = n && placed / n > 0.8 ? 0.12 : 1, raf = 0, dead = false;
    if (opts.view) ({ scale, tx, ty } = opts.view);
    let hover = null, selected = null, filter = '', drag = null, moved = false, w = 0, h = 0;

    function tick() {
      const sample = n > 900 ? 220 : 0; // big vaults: repel against a random sample each tick
      for (let i = 0; i < n; i++) {
        const a = nodes[i];
        const count = sample || n;
        for (let k = 0; k < count; k++) {
          const b = sample ? nodes[(Math.random() * n) | 0] : nodes[k];
          if (b === a) continue;
          let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
          if (d2 < 1) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = 1; }
          if (d2 > 160000) continue;
          const f = (sample ? 1600 * (n / sample) : 1600) / d2 * alpha;
          a.vx += dx * f * 0.05; a.vy += dy * f * 0.05;
        }
        const to = a.kind !== 'tag' && anchors.get(a.g);
        if (to) { const k = (a.hub ? 0.15 : 0.05) * alpha; a.vx += (to[0] - a.x) * k; a.vy += (to[1] - a.y) * k; } // towards its folder
        else { a.vx -= a.x * 0.004 * alpha; a.vy -= a.y * 0.004 * alpha; } // gentle pull to the middle
      }
      for (const e of edges) {
        const [a, b] = e, dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - e.rest) * (e.hub ? 0.009 : 0.012 * e.pull) * alpha, fx = dx / d * f, fy = dy / d * f;
        a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
      }
      for (const d of nodes) {
        if (drag && drag.node === d) { d.vx = d.vy = 0; continue; }
        d.vx *= 0.82; d.vy *= 0.82;
        d.x += Math.max(-30, Math.min(30, d.vx)); d.y += Math.max(-30, Math.min(30, d.vy));
      }
      alpha *= 0.985;
    }

    const inIso = (d) => !gone.has(d.id) && (!iso || iso.has(d.id));
    function fit() {
      if (!n) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const d of nodes) { if (!inIso(d)) continue; x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x); y0 = Math.min(y0, d.y); y1 = Math.max(y1, d.y); }
      if (x0 === Infinity) return;
      const left = insetNow(), pad = 90, aw = w - left;
      scale = Math.max(0.15, Math.min(2.2, Math.min((aw - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0))));
      tx = left + aw / 2 - (x0 + x1) / 2 * scale; ty = h / 2 - (y0 + y1) / 2 * scale;
    }

    function draw() {
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.translate(tx, ty); ctx.scale(scale, scale);
      const focus = hover || selected;
      const C = D.colours(), M = C, ACCENT = C.accent;
      const colOf = (d) => M.pal[base.G.list[d.g].slot];
      const lit = (d) => !focus || d === focus || focus.nb.has(d.i);
      const match = (d) => !filter || d.title.toLowerCase().includes(filter);
      const pulse = reduce ? 0.5 : (Math.sin(performance.now() / 420) + 1) / 2;
      const size = 1 / Math.sqrt(scale);
      ctx.globalCompositeOperation = M.dark ? 'lighter' : 'source-over';
      // Links, one path per colour; the hovered or selected note's own links are lit on top. Very big vaults draw
      // them only once the map has settled, or the layout would crawl.
      if (links && (n <= 3000 || alpha <= 0.02) || focus) {
        const paths = new Map(), on = new Path2D();
        for (const e of edges) {
          const [a, b] = e, ia = inIso(a), ib = inIso(b);
          if (gone.has(a.id) || gone.has(b.id)) continue;
          if (!ia && !ib) continue;
          const c = ctrl(e), mine = focus && (a === focus || b === focus);
          let p = on;
          if (!mine) {
            if (!links) continue;
            const state = iso && !(ia && ib) ? 'out' : focus || (filter && !(match(a) && match(b))) ? 'dim' : e.hub ? 'hub' : iso ? 'in' : 'all';
            const key = colOf(a.links >= b.links ? b : a) + '|' + state;
            p = paths.get(key); if (!p) paths.set(key, (p = new Path2D()));
          }
          p.moveTo(a.x, a.y); p.quadraticCurveTo(c.x, c.y, b.x, b.y);
        }
        ctx.lineWidth = 0.8 / scale;
        const strength = { out: 0.035, dim: 0.04, hub: 0.05, in: 0.22, all: 0.13 };
        for (const [key, p] of paths) { const [col, state] = key.split('|'); ctx.strokeStyle = rgba(col, strength[state] * (M.dark ? 1 : 2)); ctx.stroke(p); }
        ctx.lineWidth = 1.1 / scale; ctx.strokeStyle = `rgba(${C.accentRgb},.6)`; ctx.stroke(on);
      }
      // Signals, each a bright point with a short fading tail along its link.
      if (links && pulses.length && !focus && !filter && !iso && !gone.size) {
        const pr = 1.6 * size;
        for (const p of pulses) {
          for (let k = 4; k >= 0; k--) {
            const t = p.fwd ? p.t - k * 0.035 : 1 - p.t + k * 0.035;
            if (t < 0 || t > 1) continue;
            const q = along(p.e, t);
            ctx.globalAlpha = (1 - k / 5) * (p.e.hub ? 0.45 : 0.8) * Math.min(1, p.t * 6, (1 - p.t) * 6 + 0.3);
            ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(q.x, q.y, pr * (1 - k * 0.12), 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }
      // Specks: tiny points around each note, more for longer notes.
      for (let k = 0; k < SP.length; k += 4) {
        const d = nodes[SP[k]];
        if (!inIso(d) || !lit(d) || !match(d)) continue;
        const spread = (d.r * 1.6 + 3) / 0.018 * size;
        ctx.globalAlpha = d.hidden ? 0.25 : 0.55; ctx.fillStyle = colOf(d);
        ctx.fillRect(d.x + SP[k + 1] * spread, d.y + SP[k + 2] * spread, 1.2 * size, 1.2 * size);
      }
      for (const d of nodes) {
        const r = d.r * size;
        if (gone.has(d.id)) continue;
        if (!inIso(d)) { ctx.globalAlpha = M.dark ? 0.18 : 0.3; ctx.fillStyle = M.muted; ctx.fillRect(d.x - 1 * size, d.y - 1 * size, 2 * size, 2 * size); continue; }
        const dim = !lit(d) || !match(d);
        const a = (dim ? 0.22 : 1) * (d.hidden ? 0.45 : 1);
        const kind = d.kind || 'note';
        const col = d === focus || d === selected || (filter && match(d)) ? ACCENT : colOf(d);
        if (M.dark && !dim && kind !== 'missing' && r * scale >= 1.5) { // the glow, brighter on a note a signal just reached
          const gr = r * ((d.hub ? 6 : 4) + d.fire * 2.5);
          ctx.globalAlpha = (d.hidden ? 0.2 : d.hub ? 0.55 : 0.34) + d.fire * 0.45;
          ctx.drawImage(D.sprite(colOf(d)), d.x - gr, d.y - gr, gr * 2, gr * 2);
        }
        ctx.globalAlpha = a;
        if (kind === 'folder') {
          ctx.strokeStyle = col; ctx.lineWidth = 1.3 / scale;
          ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = col; ctx.beginPath(); ctx.arc(d.x, d.y, Math.max(1, r * 0.35), 0, Math.PI * 2); ctx.fill();
        } else if (kind === 'missing') {
          ctx.strokeStyle = col; ctx.lineWidth = 1.4 / scale; ctx.setLineDash([2 / scale, 2 / scale]);
          ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        } else if (kind === 'file') {
          ctx.fillStyle = col; ctx.fillRect(d.x - r * 0.85, d.y - r * 0.85, r * 1.7, r * 1.7);
        } else {
          const tag = kind === 'tag';
          ctx.fillStyle = tag ? `rgba(${C.accentRgb},.75)` : col; ctx.beginPath(); ctx.arc(d.x, d.y, r * (tag ? 1 : 0.72), 0, Math.PI * 2); ctx.fill();
          if (d.hub && M.dark) { ctx.fillStyle = '#FFF6E6'; ctx.beginPath(); ctx.arc(d.x, d.y, r * 0.3, 0, Math.PI * 2); ctx.fill(); }
        }
        if (d.hidden) {
          ctx.strokeStyle = col; ctx.lineWidth = 1 / scale; ctx.setLineDash([3 / scale, 3 / scale]);
          ctx.beginPath(); ctx.arc(d.x, d.y, r + 3 / scale, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        }
        if (changed.has(d.id)) {
          ctx.globalAlpha = dim ? 0.3 : 1;
          ctx.strokeStyle = `rgba(${C.accentRgb},${0.35 + 0.5 * (1 - pulse)})`; ctx.lineWidth = 2 / scale;
          ctx.beginPath(); ctx.arc(d.x, d.y, r + (4 + 5 * pulse) / scale, 0, Math.PI * 2); ctx.stroke();
        }
        if (d === selected) { ctx.globalAlpha = 1; ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5 / scale; ctx.beginPath(); ctx.arc(d.x, d.y, r + 4 / scale, 0, Math.PI * 2); ctx.stroke(); }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      // Names, in screen pixels: the hovered note and its neighbours, the matches while searching, or else the hubs.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const placed = [];
      const put = (d, o) => D.label(ctx, M, d.title, d.x * scale + tx, d.y * scale + ty + d.r * size * scale + 11, { placed, ...o });
      if (hover) {
        put(hover, { force: true, size: 13, color: ACCENT, count: hover.hub ? base.links[hover.i] : null });
        let k = 0; for (const i of hover.nb) if (inIso(nodes[i]) && k++ < 24) put(nodes[i], { alpha: 0.72 });
      } else if (filter) {
        let k = 0; for (const d of nodes) if (inIso(d) && match(d) && k < 40) { put(d, {}); k++; }
      } else {
        if (selected) put(selected, { force: true, size: 13, color: ACCENT });
        if (names) for (const d of nodes.filter((x) => x.hub && inIso(x) && x !== selected).sort((a, b) => b.links - a.links)) put(d, { count: base.links[d.i], nudge: true });
      }
    }

    function frame() {
      raf = 0;
      if (dead) return;
      if (alpha > 0.02) { tick(); if (!userMoved) fit(); }
      const showing = canvas.isConnected && canvas.offsetParent && !document.hidden;
      if (pulses.length && showing) stepPulses(performance.now()); else lastT = 0;
      draw();
      // Signals travel and changed notes pulse, so the map keeps drawing while it is on screen.
      if (alpha > 0.02 || drag || ((changed.size || pulses.length) && !reduce && showing)) raf = requestAnimationFrame(frame);
    }
    let userMoved = false;
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };

    function resize() {
      const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      if (!r.width || !r.height) return;
      const first = !w;
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      if ((first && !opts.view) || (!first && !userMoved)) fit(); // the note panel opening or closing re-centres an untouched map
      draw(); kick();
    }
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    const toWorld = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - tx) / scale, y: (e.clientY - r.top - ty) / scale }; };
    function pick(e) {
      const p = toWorld(e); let best = null, bd = Infinity;
      for (const d of nodes) {
        if (!inIso(d)) continue;
        const dx = d.x - p.x, dy = d.y - p.y, dist = Math.sqrt(dx * dx + dy * dy), reach = d.r / Math.sqrt(scale) + 6 / scale;
        if (dist < reach && dist < bd) { best = d; bd = dist; }
      }
      return best;
    }
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId); moved = false;
      const node = pick(e);
      drag = { node, sx: e.clientX, sy: e.clientY, tx, ty };
      canvas.classList.add('grabbing');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 4) moved = true;
        if (drag.node) { const p = toWorld(e); drag.node.x = p.x; drag.node.y = p.y; if (moved) alpha = Math.max(alpha, 0.25); }
        else { tx = drag.tx + e.clientX - drag.sx; ty = drag.ty + e.clientY - drag.sy; userMoved = true; }
        kick(); draw(); return;
      }
      const hit = pick(e);
      if (hit !== hover) { hover = hit; canvas.classList.toggle('pointing', !!hit); draw(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; canvas.classList.remove('grabbing');
      if (d && !moved) { selected = d.node || null; opts.onSelect && opts.onSelect(selected ? info(selected) : null); draw(); }
    });
    canvas.addEventListener('pointerleave', () => { if (hover && !drag) { hover = null; draw(); } });
    canvas.addEventListener('contextmenu', (e) => { const d = pick(e); if (d && opts.onContext) opts.onContext(e, info(d)); else e.preventDefault(); });
    canvas.addEventListener('dblclick', (e) => { const d = pick(e); if (d && opts.onOpen) opts.onOpen(d.id); });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      zoomAt(mx, my, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    function zoomAt(mx, my, k) {
      const ns = Math.max(0.1, Math.min(5, scale * k));
      tx = mx - (mx - tx) * (ns / scale); ty = my - (my - ty) * (ns / scale); scale = ns; userMoved = true; draw();
    }
    const info = (d) => ({ id: d.id, title: d.title, folder: d.folder, links: d.deg, kind: d.kind || 'note', hidden: !!d.hidden, changed: changed.get(d.id) || null });

    if (reduce && alpha === 1) { for (let k = 0; k < 260; k++) tick(); alpha = 0; }
    if (opts.view) userMoved = true;
    resize(); kick();

    return {
      destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); },
      zoom(k) { zoomAt(w / 2, h / 2, k); },
      fit() { userMoved = false; fit(); draw(); },
      setFilter(q) { filter = String(q || '').toLowerCase().trim(); draw(); },
      // lit: the ids to highlight, or null for everything; off: ids taken off the map. The view follows a highlight.
      setIsolate(lit, off) {
        const was = iso;
        iso = lit && lit.size ? lit : null; gone = off || new Set();
        hover = null;
        if (selected && !inIso(selected)) { selected = null; opts.onSelect && opts.onSelect(null); }
        if (iso || was) { userMoved = false; fit(); }
        draw(); kick();
      },
      setNames(on) { names = !!on; draw(); },
      setLinks(on) { links = !!on; draw(); },
      setInset(x) { inset = x; if (!userMoved) fit(); draw(); },
      groups() { return base.G.list.map((g) => ({ ...g, col: D.colours().pal[g.slot] })); },
      answer(iso2) { return L.answer('web', base, iso2); },
      // quiet: the page already knows (it opened the note itself); only move the view if the dot is out of sight.
      select(id, quiet) {
        const d = nodes.find((x) => x.id === id) || null;
        selected = d;
        if (!quiet) opts.onSelect && opts.onSelect(d ? info(d) : null);
        if (d && w) {
          const sx = d.x * scale + tx, sy = d.y * scale + ty, edge = 60;
          if (!quiet) { fit(); userMoved = true; scale = Math.min(1.6, Math.max(scale, 1.15)); tx = w / 2 - d.x * scale; ty = h / 2 - d.y * scale; }
          else if (sx < edge || sx > w - edge || sy < edge || sy > h - edge) { userMoved = true; tx = w / 2 - d.x * scale; ty = h / 2 - d.y * scale; }
        }
        draw();
      },
      settle() { for (let k = 0; k < 260; k++) tick(); alpha = 0; fit(); draw(); },
      wake() { kick(); },
      setChanged(m) { changed = new Map(m || []); draw(); kick(); },
      positions() { return new Map(nodes.map((d) => [d.id, { x: d.x, y: d.y }])); },
      view() { return userMoved ? { scale, tx, ty } : null; },
      selected() { return selected ? selected.id : null; },
      counts: { notes: n, links: edges.length }
    };
  }
  window.RookGraph = { create };
})();
