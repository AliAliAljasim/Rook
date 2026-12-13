// The map's dated and grouped flat forms: Wheel, Calendar and Clusters (layouts in maplayout.js). Drag to pan, scroll
// to zoom toward the pointer, double-click the background to fit (a note to open it). Nothing moves on its own, so it
// redraws only when something changes (and while notes Rook changed pulse). Same API as RookGraph (graph.js).
(function () {
  const L = window.RookLayout, D = window.RookDraw;
  const SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function create(canvas, data, opts = {}) {
    const ctx = canvas.getContext('2d');
    const reduce = document.documentElement.dataset.motion === 'reduce';
    const form = ['wheel', 'calendar', 'clusters'].includes(opts.form) ? opts.form : 'wheel';
    const base = L.base(data), lay = L[form](base), P = lay.P, n = data.nodes.length;
    const nodes = data.nodes.map((d, i) => ({ ...d, i, g: base.G.of[i], hub: !!base.hub[i], deg: base.deg[i], on: !!lay.shown[i] }));
    const edges = data.edges.filter(([a, b]) => nodes[a].on && nodes[b].on);
    const SP = form === 'calendar' ? [] : L.specks(data.nodes);
    let names = opts.names !== false, links = opts.links !== false, iso = null, gone = new Set(), filter = '', changed = new Map(opts.changed || []), inset = opts.inset || 0;
    const v0 = opts.view && opts.view.form === form ? opts.view : null;
    let scale = v0 ? v0.scale : 1, tx = v0 ? v0.tx : 0, ty = v0 ? v0.ty : 0, userMoved = !!v0;
    let w = 0, h = 0, dpr = 1, raf = 0, dead = false, hover = null, selected = null, drag = null, moved = false;

    const isGone = (i) => gone.has(nodes[i].id);
    const inIso = (i) => !isGone(i) && (!iso || iso.has(nodes[i].id));
    // a whole folder: off the map when every node is, lit when any node is
    const groupGone = (g) => nodes.every((d) => d.g !== g || gone.has(d.id));
    const groupLit = (g) => !iso || nodes.some((d) => d.g === g && iso.has(d.id));
    const match = (d) => !filter || d.title.toLowerCase().includes(filter);
    const sx = (x) => x * scale + tx, sy = (y) => y * scale + ty;
    const colOf = (g) => D.colours().pal[base.G.list[g].slot];
    const info = (d) => ({ id: d.id, title: d.title, folder: d.folder, links: d.deg, kind: d.kind || 'note', hidden: !!d.hidden, changed: changed.get(d.id) || null });
    const radius = (d) => (form === 'clusters' ? (d.hub ? 3.4 : 1.6 + Math.min(2, Math.sqrt(d.deg) * 0.45)) : d.hub ? 4 : 2.1);
    const insetNow = () => (typeof inset === 'function' ? inset() : inset) || 0;

    function bounds() {
      if (form !== 'clusters' || !iso) return lay.bounds;
      const c = lay.clouds.filter((x) => groupLit(x.group));
      if (!c.length) return lay.bounds;
      return { x0: Math.min(...c.map((x) => x.x - x.s * 2.4)), y0: Math.min(...c.map((x) => x.y - x.s * 2 - 24)),
        x1: Math.max(...c.map((x) => x.x + x.s * 2.4)), y1: Math.max(...c.map((x) => x.y + x.s * 2 + 24)) };
    }
    function fit() {
      if (!w) return;
      const b = bounds(), left = insetNow(), aw = Math.max(80, w - left - 40), ah = Math.max(80, h - 56 - 40);
      scale = Math.max(0.08, Math.min(2.2, aw / Math.max(1, b.x1 - b.x0), ah / Math.max(1, b.y1 - b.y0)));
      tx = left + 20 + aw / 2 - (b.x0 + b.x1) / 2 * scale; ty = 56 + 20 + ah / 2 - (b.y0 + b.y1) / 2 * scale;
    }
    const screen = () => { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const world = () => { ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * tx, dpr * ty); };

    function glow(x, y, r, col, a, C) {
      if (!C.dark) return;
      ctx.globalAlpha = a; ctx.drawImage(D.sprite(col), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
    }
    function square(x, y, s, r) { ctx.beginPath(); ctx.roundRect(x, y, s, s, r); }
    const curveOf = (path, e) => {
      const [a, b] = e, ax = P[a * 2], ay = P[a * 2 + 1], bx = P[b * 2], by = P[b * 2 + 1];
      path.moveTo(ax, ay);
      if (form === 'wheel') return path.quadraticCurveTo((ax + bx) / 2 * 0.15, (ay + by) / 2 * 0.15, bx, by);
      if (form === 'calendar') {
        const lift = Math.min(160, Math.abs(bx - ax) * 0.25 + Math.abs(by - ay) * 0.2 + 24);
        return path.quadraticCurveTo((ax + bx) / 2, Math.min(ay, by) - lift, bx, by);
      }
      const A = cloudOf.get(nodes[a].g), B = cloudOf.get(nodes[b].g);
      // links between two folders pass near both cores, so they bundle
      if (A !== B) return path.bezierCurveTo(A.x + (B.x - A.x) * 0.3, A.y + (B.y - A.y) * 0.3, A.x + (B.x - A.x) * 0.7, A.y + (B.y - A.y) * 0.7, bx, by);
      path.quadraticCurveTo((ax + bx) / 2 - (by - ay) * 0.2, (ay + by) / 2 + (bx - ax) * 0.2, bx, by);
    };
    const cloudOf = new Map((lay.clouds || []).map((c) => [c.group, c]));

    function background(C) {
      world();
      if (form === 'wheel') {
        lay.rings.forEach((ring) => {
          if (groupGone(ring.group)) return;
          const dim = !groupLit(ring.group);
          for (let m = 0; m < 12; m++) {
            const a0 = m / 12 * Math.PI * 2 - Math.PI / 2 + 0.006, a1 = (m + 1) / 12 * Math.PI * 2 - Math.PI / 2 - 0.006, c = ring.counts[m];
            ctx.fillStyle = c && !dim ? D.rgba(colOf(ring.group), 0.03 + 0.17 * Math.pow(c / lay.max, 0.8)) : `rgba(${C.ov},${dim ? 0.012 : 0.022})`;
            ctx.beginPath(); ctx.arc(0, 0, ring.r1 - 1.5, a0, a1); ctx.arc(0, 0, ring.r0 + 1.5, a1, a0, true); ctx.closePath(); ctx.fill();
          }
        });
      } else if (form === 'calendar') {
        for (const c of lay.cells) { ctx.fillStyle = `rgba(${C.ov},${c.future ? 0.012 : C.dark ? 0.035 : 0.07})`; square(c.x, c.y, lay.size, 3); ctx.fill(); }
      } else {
        for (const c of lay.clouds) if (!groupGone(c.group)) glow(c.x, c.y, c.s * 3.2, colOf(c.group), groupLit(c.group) ? 0.26 : 0.06, C);
      }
    }

    function drawLinks(C) {
      if (!links && !hover && !selected) return;
      world();
      const paths = new Map(), lit = new Path2D();
      const list = form === 'calendar' ? lay.arcs : edges;
      const focus = hover && hover.day ? null : hover || selected;
      for (const e of list) {
        const [a, b] = e;
        if (!nodes[a].on || !nodes[b].on || isGone(a) || isGone(b)) continue;
        // the root note links to everything and sits outside the wheel: its links would cross the whole picture
        const home = form === 'wheel' && [a, b].some((i) => base.G.list[nodes[i].g].slot === 'home');
        if (home && !(focus && (a === focus.i || b === focus.i))) continue;
        const ia = inIso(a), ib = inIso(b);
        if (!ia && !ib) continue;
        if (focus && (a === focus.i || b === focus.i)) { curveOf(lit, e); continue; }
        if (!links) continue;
        const col = colOf(nodes[nodes[a].deg >= nodes[b].deg ? b : a].g), key = col + (iso && !(ia && ib) ? '|out' : '');
        let p = paths.get(key); if (!p) paths.set(key, (p = new Path2D()));
        curveOf(p, e);
      }
      ctx.lineWidth = 0.8 / scale;
      const k = (C.dark ? 1 : 2) * (filter ? 0.4 : 1), at = form === 'calendar' ? 0.1 : 0.085;
      for (const [key, p] of paths) { ctx.strokeStyle = D.rgba(key.slice(0, 7), (key.endsWith('|out') ? 0.035 : iso ? 0.18 : at) * k); ctx.stroke(p); }
      ctx.lineWidth = 1.1 / scale; ctx.strokeStyle = `rgba(${C.accentRgb},.6)`; ctx.stroke(lit);
    }

    function points(C) {
      world();
      if (form === 'calendar') {
        for (const c of lay.cells) {
          if (!c.members.length) continue;
          if (c.members.every(isGone)) continue;
          const mine = c.members.filter((i) => inIso(i) && match(nodes[i]));
          if (!mine.length) { ctx.fillStyle = D.rgba(C.muted, 0.18); square(c.x, c.y, lay.size, 3); ctx.fill(); continue; }
          const col = colOf(iso || filter ? nodes[mine[0]].g : c.group), hid = mine.every((i) => nodes[i].hidden);
          ctx.fillStyle = D.rgba(col, Math.min(1, 0.45 + mine.length * 0.17) * (hid ? 0.45 : 1)); square(c.x, c.y, lay.size, 3); ctx.fill();
          if (mine.length >= 3) glow(c.x + lay.size / 2, c.y + lay.size / 2, 12 + Math.min(8, mine.length) * 2, col, 0.35, C);
        }
        if (!iso && !gone.size && !filter) { ctx.strokeStyle = C.accent; ctx.lineWidth = 1.2; for (const c of lay.run) { square(c.x - 1.5, c.y - 1.5, lay.size + 3, 4); ctx.stroke(); } }
        return;
      }
      for (let k = 0; k < SP.length; k += 4) {
        const i = SP[k], d = nodes[i];
        if (!d.on || !inIso(i) || !match(d)) continue;
        const spread = (form === 'wheel' ? 2.2 : 5) / 0.018;
        ctx.globalAlpha = 0.45; ctx.fillStyle = colOf(d.g); ctx.fillRect(P[i * 2] + SP[k + 1] * spread, P[i * 2 + 1] + SP[k + 2] * spread, 1.1, 1.1);
      }
      for (const d of nodes) {
        if (!d.on || isGone(d.i)) continue;
        const x = P[d.i * 2], y = P[d.i * 2 + 1];
        if (!inIso(d.i) || !match(d)) { ctx.globalAlpha = C.dark ? 0.18 : 0.3; ctx.fillStyle = C.muted; ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6); continue; }
        const col = colOf(d.g), r = radius(d), a = d.hidden ? 0.45 : 1;
        glow(x, y, d.hub ? r * 8 : r * 4, col, (d.hub ? 0.55 : 0.35) * a, C);
        ctx.globalAlpha = a; ctx.beginPath();
        if (d.kind === 'file') { ctx.fillStyle = col; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
        else if (d.kind === 'missing' || d.kind === 'folder') { ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.arc(x, y, r + 0.6, 0, Math.PI * 2); ctx.stroke(); }
        else { ctx.fillStyle = col; ctx.arc(x, y, C.dark ? r : r * 1.15, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    }

    // Where a node is on screen, and the ring that marks it: a square on the calendar, a circle elsewhere.
    function mark(d, pad, C) {
      const x = sx(P[d.i * 2]), y = sy(P[d.i * 2 + 1]);
      if (form === 'calendar') { const s = lay.size * scale + pad; square(x - s / 2, y - s / 2, s, 4); }
      else { ctx.beginPath(); ctx.arc(x, y, radius(d) * scale + pad, 0, Math.PI * 2); }
    }

    function words(C) {
      screen();
      const placed = [], put = (text, x, y, o) => D.label(ctx, C, text, x, y, { placed, ...o });
      const mono = (text, x, y, align = 'center', size = 10.5) => { ctx.font = `400 ${size}px "DM Mono", monospace`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = C.muted; ctx.fillText(text, x, y); };
      if (form === 'wheel') {
        SHORT.forEach((m, k) => { const a = (k + 0.5) / 12 * Math.PI * 2 - Math.PI / 2, r = lay.bounds.x1 - 18; mono(m, sx(Math.cos(a) * r), sy(Math.sin(a) * r)); });
        if ((lay.rings[0] && lay.rings[0].r1 - lay.rings[0].r0) * scale > 13) for (const ring of lay.rings) if (!groupGone(ring.group)) mono(base.G.list[ring.group].label.toUpperCase().slice(0, 18), sx(4), sy(-(ring.r0 + ring.r1) / 2), 'left', 9.5);
      } else if (form === 'calendar') {
        for (const y of lay.years) { mono(String(y.year), sx(-53 * lay.step / 2 - 28), sy(y.y + 3.5 * lay.step), 'right', 11); if (lay.step * scale > 9) ['M', 'W', 'F'].forEach((d, k) => mono(d, sx(-53 * lay.step / 2 - 6), sy(y.y + (1 + k * 2) * lay.step + lay.size / 2), 'right', 8.5)); }
        if (lay.years.length) for (const m of lay.months) mono(m.label.toUpperCase(), sx(m.x), sy(lay.years[0].y) - 12, 'left', 10);
      } else {
        for (const c of lay.clouds) {
          const g = base.G.list[c.group];
          if (groupGone(c.group)) continue;
          put(g.label, sx(c.x), sy(c.y + (c.y > 1 ? 1 : -1) * (c.s * 1.35 + 14)), { size: 13.5, count: c.n, nudge: true, alpha: groupLit(c.group) ? 0.95 : 0.4 });
        }
      }
      // names of hubs on the wheel and clusters; the calendar is read by its cells
      if (names && form !== 'calendar' && !filter) for (const d of nodes.filter((x) => x.on && x.hub && inIso(x.i)).sort((a, b) => b.deg - a.deg).slice(0, form === 'wheel' ? 10 : 6))
        put(d.title, sx(P[d.i * 2]), sy(P[d.i * 2 + 1]) - 14, { count: base.links[d.i] });
      if (filter && form !== 'calendar') { let k = 0; for (const d of nodes) if (d.on && inIso(d.i) && match(d) && k < 40) { put(d.title, sx(P[d.i * 2]), sy(P[d.i * 2 + 1]) + 14, {}); k++; } }
    }

    function draw() {
      const C = D.colours();
      screen(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
      background(C);
      ctx.globalCompositeOperation = C.dark ? 'lighter' : 'source-over';
      // calendar arcs pass over the cells; elsewhere the links lie under the points
      if (form === 'calendar') { points(C); drawLinks(C); } else { drawLinks(C); points(C); }
      ctx.globalCompositeOperation = 'source-over';
      words(C);
      if (changed.size) {
        const pulse = reduce ? 0.5 : (Math.sin(performance.now() / 420) + 1) / 2;
        ctx.lineWidth = 2; ctx.strokeStyle = `rgba(${C.accentRgb},${0.35 + 0.5 * (1 - pulse)})`;
        for (const d of nodes) if (d.on && inIso(d.i) && changed.has(d.id)) { mark(d, 4 + 5 * pulse, C); ctx.stroke(); }
      }
      ctx.lineWidth = 1.5; ctx.strokeStyle = C.accent;
      if (selected) { mark(selected, form === 'calendar' ? 5 : 6, C); ctx.stroke(); }
      if (hover) {
        if (hover.day) {
          const c = hover.day, x = sx(c.x + lay.size / 2), y = sy(c.y + lay.size / 2), s = lay.size * scale + 4;
          square(x - s / 2, y - s / 2, s, 4); ctx.stroke();
          D.label(ctx, C, dayTitle(c, hover.list), Math.max(90, Math.min(w - 90, x)), y - s / 2 - 12, { force: true, size: 13, color: C.accent });
        } else { mark(hover, 6, C); ctx.stroke(); D.label(ctx, C, hover.title, sx(P[hover.i * 2]), sy(P[hover.i * 2 + 1]) + radius(hover) * scale + 16, { force: true, size: 13, color: C.accent }); }
      }
    }
    const dayName = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const dayTitle = (c, list) => (list.length === 1 ? `${list[0].title} · ${dayName(c.t)}` : `${list.length} notes · ${dayName(c.t)}`);

    const showing = () => canvas.isConnected && !!canvas.offsetParent && !document.hidden;
    function frame() {
      raf = 0;
      if (dead || !w) return;
      draw();
      if (changed.size && !reduce && showing()) raf = requestAnimationFrame(frame);
    }
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    const onVisible = () => { if (!document.hidden) kick(); };
    document.addEventListener('visibilitychange', onVisible);

    function resize() {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      dpr = Math.min(2, window.devicePixelRatio || 1); w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      if (!userMoved) fit();
      draw(); kick();
    }
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    // What is under the pointer: a node, or on the calendar a day with its notes.
    function pick(mx, my) {
      if (form === 'calendar') {
        const x = (mx - tx) / scale, y = (my - ty) / scale;
        const c = lay.cells.find((k) => x >= k.x - 1.5 && x < k.x + lay.size + 1.5 && y >= k.y - 1.5 && y < k.y + lay.size + 1.5);
        const list = c ? c.members.filter(inIso).map((i) => nodes[i]) : [];
        return list.length ? { day: c, list } : null;
      }
      let best = null, bd = Infinity;
      for (const d of nodes) {
        if (!d.on || !inIso(d.i)) continue;
        const dist = Math.hypot(sx(P[d.i * 2]) - mx, sy(P[d.i * 2 + 1]) - my);
        if (dist < Math.max(7, radius(d) * scale + 4) && dist < bd) { best = d; bd = dist; }
      }
      return best;
    }
    const single = (hit) => (hit && hit.day ? (hit.list.length === 1 ? hit.list[0] : null) : hit);
    const same = (a, b) => a === b || (a && b && a.day && a.day === b.day);
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    function zoomAt(mx, my, k) {
      const ns = Math.max(0.08, Math.min(6, scale * k));
      tx = mx - (mx - tx) * (ns / scale); ty = my - (my - ty) * (ns / scale); scale = ns; userMoved = true; kick();
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId); moved = false;
      drag = { x: e.clientX, y: e.clientY, tx, ty }; canvas.classList.add('grabbing');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) moved = true;
        if (moved) { tx = drag.tx + e.clientX - drag.x; ty = drag.ty + e.clientY - drag.y; userMoved = true; kick(); }
        return;
      }
      const hit = pick(...local(e));
      if (!same(hit, hover)) { hover = hit; canvas.classList.toggle('pointing', !!hit); kick(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; canvas.classList.remove('grabbing');
      if (!d || moved) return;
      const hit = pick(...local(e)), one = single(hit);
      if (hit && !one) { selected = null; opts.onPick && opts.onPick(dayName(hit.day.t), hit.list.map(info)); }
      else { selected = one; opts.onSelect && opts.onSelect(one ? info(one) : null); }
      kick();
    });
    canvas.addEventListener('pointerleave', () => { if (hover && !drag) { hover = null; canvas.classList.remove('pointing'); kick(); } });
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); const one = single(pick(...local(e))); if (one && opts.onContext) opts.onContext(e, info(one)); });
    canvas.addEventListener('dblclick', (e) => {
      const hit = pick(...local(e)), one = single(hit);
      if (one && opts.onOpen) opts.onOpen(one.id); else if (!hit) { userMoved = false; fit(); kick(); }
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(...local(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

    resize();

    return {
      destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVisible); },
      zoom(k) { zoomAt(insetNow() + (w - insetNow()) / 2, h / 2, k); },
      fit() { userMoved = false; fit(); kick(); },
      setFilter(q) { filter = String(q || '').toLowerCase().trim(); kick(); },
      // quiet: the page already knows (it opened the note itself); the view only moves if the point is out of sight.
      select(id, quiet) {
        selected = nodes.find((x) => x.id === id && x.on && inIso(x.i)) || null;
        if (!quiet) opts.onSelect && opts.onSelect(selected ? info(selected) : null);
        if (selected && w) {
          const x = sx(P[selected.i * 2]), y = sy(P[selected.i * 2 + 1]);
          if (x < 40 || x > w - 40 || y < 70 || y > h - 40) { tx += w / 2 - x; ty += h / 2 - y; userMoved = true; }
        }
        kick();
      },
      setChanged(m) { changed = new Map(m || []); kick(); },
      wake() { kick(); },
      positions() { return new Map(); },
      view() { return userMoved ? { form, scale, tx, ty } : null; },
      selected() { return selected ? selected.id : null; },
      counts: { notes: n, links: data.edges.length },
      form() { return form; },
      // lit: the ids to highlight, or null for everything; off: ids taken off the map.
      setIsolate(lit, off) {
        const was = iso;
        iso = lit && lit.size ? lit : null; gone = off || new Set();
        hover = null;
        if (selected && !inIso(selected.i)) { selected = null; opts.onSelect && opts.onSelect(null); }
        if (form === 'clusters' && (iso || was)) { userMoved = false; fit(); }
        kick();
      },
      setNames(on) { names = !!on; kick(); },
      setLinks(on) { links = !!on; kick(); },
      setInset(x) { inset = x; if (!userMoved) fit(); kick(); },
      groups() { return base.G.list.map((g) => ({ ...g, col: D.colours().pal[g.slot] })); },
      answer(iso2) { return L.answer(form, base, iso2); }
    };
  }
  window.RookFlat = { create };
})();
