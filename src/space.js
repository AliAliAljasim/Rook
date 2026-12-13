// The map's 3D forms: Planet, Shells and Mind (layouts in maplayout.js), drawn on a canvas with a simple perspective.
// Drag to turn, scroll to zoom toward the pointer, Shift-drag or right-drag to pan, double-click the background to
// reset (a note to open it). It turns slowly when idle and stops turning while the user drags or points at a note.
// Switching form morphs every point from its old place to its new one. Isolating folders glides the camera to them
// and greys out the rest. Same API as RookGraph (graph.js), so the page can swap one for the other.
(function () {
  const L = window.RookLayout;

  const D = window.RookDraw, { colours, rgba, sprite } = D;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function create(canvas, data, opts = {}) {
    const ctx = canvas.getContext('2d');
    const reduce = document.documentElement.dataset.motion === 'reduce';
    const lay = L.layout(data), n = data.nodes.length;
    const nodes = data.nodes.map((d, i) => ({ ...d, i, g: lay.G.of[i], hub: !!lay.hub[i], deg: lay.deg[i],
      r: (lay.hub[i] ? 2.6 : 1.4) + Math.min(10, Math.sqrt(lay.deg[i]) * 1.25) }));
    const known = L.FORMS3D.includes(opts.form) ? opts.form : 'planet';
    let form = known, spin = opts.spin !== false, names = opts.names !== false, links = opts.links !== false;
    let iso = null, gone = new Set(), filter = '', changed = new Map(opts.changed || []), inset = opts.inset || 0;
    const cur = new Float32Array(lay.R[form]);
    let from = new Float32Array(cur), to = lay.R[form], morphT = 1;
    const v0 = opts.view || {};
    let yaw = v0.yaw ?? 0.6, pitch = v0.pitch ?? 0.18, zoom = v0.zoom ?? 1, panX = v0.panX ?? 0, panY = v0.panY ?? 0, lift = form === 'planet' ? 1.22 : 1;
    const focus = [0, 0, 0];
    const px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n), pf = new Float32Array(n);
    let w = 0, h = 0, dpr = 1, raf = 0, dead = false, last = 0, idleAt = 0, hover = null, selected = null, moved = false;
    const linkEdges = n > 3000 ? null : data.edges; // big vaults draw links only while the view is still (see draw)

    // inset: the width the Lens covers on the left, a number or a function read each frame (the pane can resize)
    const insetNow = () => (typeof inset === 'function' ? inset() : inset) || 0;
    const center = () => { const l = insetNow(); return [l + (w - l) / 2, 56 + (h - 56) / 2]; };
    function zoomAt(mx, my, k) {
      const z = Math.max(0.35, Math.min(5, zoom * k)); k = z / zoom;
      panX = mx - (mx - panX) * k; panY = my - (my - panY) * k; zoom = z;
      kick();
    }
    function resetView() { zoom = 1; panX = 0; panY = 0; pitch = 0.18; kick(); }
    const isGone = (i) => gone.has(nodes[i].id);
    const inIso = (i) => !isGone(i) && (!iso || iso.has(nodes[i].id));
    const match = (d) => !filter || d.title.toLowerCase().includes(filter);
    function pick(mx, my) {
      let best = null, bd = 256;
      for (let i = 0; i < n; i++) {
        const dx = px[i] - mx, dy = py[i] - my, d = dx * dx + dy * dy;
        if (d < bd && pz[i] < 0.6 && inIso(i)) { bd = d; best = i; }
      }
      return best == null ? null : nodes[best];
    }
    const info = (d) => ({ id: d.id, title: d.title, folder: d.folder, links: d.deg, kind: d.kind || 'note', hidden: !!d.hidden, changed: changed.get(d.id) || null });

    function draw(t) {
      const C = colours(), pal = C.pal, glowOp = C.dark ? 'lighter' : 'source-over';
      const dt = last ? Math.min(50, t - last) : 16; last = t;
      if (morphT < 1) {
        morphT = reduce ? 1 : Math.min(1, morphT + dt / 1500);
        const e = ease(morphT), burst = Math.sin(Math.PI * morphT) * 0.22;
        for (let k = 0; k < n * 3; k += 3) {
          for (let j = 0; j < 3; j++) cur[k + j] = from[k + j] + (to[k + j] - from[k + j]) * e;
          const l = Math.hypot(cur[k], cur[k + 1], cur[k + 2]) || 1;
          for (let j = 0; j < 3; j++) cur[k + j] += cur[k + j] / l * burst * (0.5 + ((k * 7919) % 100) / 200);
        }
      }
      lift += ((form === 'planet' ? 1.22 : 1) - lift) * (reduce ? 1 : 0.08);
      const still = !drag && !(idleAt && t - idleAt < 2500);
      if (spin && !reduce && still && hover == null) yaw += dt * 0.00012;
      // the camera glides to the isolated notes
      let fx = 0, fy = 0, fz = 0;
      if (iso) { let c = 0; for (let i = 0; i < n; i++) if (inIso(i)) { fx += cur[i * 3]; fy += cur[i * 3 + 1]; fz += cur[i * 3 + 2]; c++; } if (c) { fx /= c; fy /= c; fz /= c; } }
      const kf = reduce ? 1 : 0.07;
      focus[0] += (fx - focus[0]) * kf; focus[1] += (fy - focus[1]) * kf; focus[2] += (fz - focus[2]) * kf;
      const [FX, FY, FZ] = focus;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
      const [cx0, cy0] = center(), cx = cx0 + panX, cy = cy0 + panY;
      const base = Math.max(40, Math.min(w - insetNow() - 20, h - 80)) * 0.31 * zoom;
      const cyaw = Math.cos(yaw), syaw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), D = 3.4;
      const proj = (x, y, z, out) => {
        x -= FX; y -= FY; z -= FZ;
        const x1 = x * cyaw - z * syaw, z1 = x * syaw + z * cyaw; // yaw
        const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp; // pitch; z2 > 0 is away from the camera
        const f = D / (D + z2); out[0] = cx + x1 * f * base; out[1] = cy - y2 * f * base; out[2] = z2; out[3] = f; return out;
      };
      const o = [0, 0, 0, 0], P = cur;
      for (let i = 0; i < n; i++) { proj(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o); px[i] = o[0]; py[i] = o[1]; pz[i] = o[2]; pf[i] = o[3]; }
      const org = proj(0, 0, 0, [0, 0, 0, 0]), ox = org[0], oy = org[1], of = org[3];
      const fog = (z) => Math.max(0.18, Math.min(1, 0.75 - z * 0.45));
      const planet = form === 'planet' && morphT > 0.7;
      const colOf = (d) => pal[lay.G.list[d.g].slot];
      const sz = Math.sqrt(zoom);
      ctx.globalCompositeOperation = glowOp;

      if (form === 'shells') {
        const a = Math.max(0, morphT - 0.5) * 2;
        for (const s of lay.shells) { if (s.group >= 0 && nodes.every((d) => d.g !== s.group || gone.has(d.id))) continue; ctx.strokeStyle = rgba(pal[s.slot], (C.dark ? 0.1 : 0.22) * a); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ox, oy, s.r * base * of, 0, Math.PI * 2); ctx.stroke(); }
      }
      // links, one path per colour; with isolation, the links leaving the group stay faint
      const edgesNow = linkEdges || (still && morphT >= 1 ? data.edges : null);
      if (links && edgesNow) {
        const paths = new Map(), m = [0, 0, 0, 0];
        for (const [a, b] of edgesNow) {
          const ia = inIso(a), ib = inIso(b);
          if ((!ia && !ib) || isGone(a) || isGone(b)) continue;
          const A = nodes[a], B = nodes[b], col = colOf(A.deg >= B.deg ? B : A), key = col + (iso && !(ia && ib) ? '|out' : '');
          let p = paths.get(key); if (!p) paths.set(key, (p = new Path2D()));
          p.moveTo(px[a], py[a]);
          if (lift > 1.01) {
            proj((P[a * 3] + P[b * 3]) / 2 * lift, (P[a * 3 + 1] + P[b * 3 + 1]) / 2 * lift, (P[a * 3 + 2] + P[b * 3 + 2]) / 2 * lift, m);
            p.quadraticCurveTo(m[0], m[1], px[b], py[b]);
          } else p.lineTo(px[b], py[b]);
        }
        ctx.lineWidth = 0.7;
        const k = C.dark ? 1 : 2.2;
        for (const [key, p] of paths) { const out = key.endsWith('|out'); ctx.strokeStyle = rgba(key.slice(0, 7), (out ? 0.045 : iso ? 0.16 : 0.085) * k); ctx.stroke(p); }
      }
      const S = lay.SP, q = [0, 0, 0, 0];
      const specksPass = (front) => {
        for (let k = 0; k < S.length; k += 4) {
          const i = S[k], z0 = pz[i];
          if (planet && (front ? z0 > 0 : z0 <= 0)) continue;
          if (!inIso(i) || !match(nodes[i])) continue;
          proj(P[i * 3] + S[k + 1], P[i * 3 + 1] + S[k + 2], P[i * 3 + 2] + S[k + 3], q);
          ctx.globalAlpha = fog(q[2]) * 0.6; ctx.fillStyle = colOf(nodes[i]); ctx.fillRect(q[0], q[1], 1.1, 1.1);
        }
      };
      // the points; on the planet, the far side first, then the planet's body, then the near side
      const pass = (front) => {
        for (let i = 0; i < n; i++) {
          const z = pz[i];
          if (isGone(i) || (planet && (front ? z > 0 : z <= 0))) continue;
          const d = nodes[i];
          if (!inIso(i) || !match(d)) { ctx.globalAlpha = (C.dark ? 0.1 : 0.25) * fog(z); ctx.fillStyle = C.muted; ctx.fillRect(px[i] - 0.6, py[i] - 0.6, 1.2, 1.2); continue; }
          const col = colOf(d), f = pf[i], a = fog(z) * (planet && z > 0 && Math.hypot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) < 1 ? 0.35 : 1) * (d.hidden ? 0.45 : 1);
          const gr = d.r * (d.hub ? 6 : 4) * f * sz;
          if (gr * 0.25 >= 1.5 && C.dark) { ctx.globalAlpha = a * (d.hub ? 0.55 : 0.4); ctx.drawImage(sprite(col), px[i] - gr, py[i] - gr, gr * 2, gr * 2); }
          ctx.globalAlpha = a; ctx.fillStyle = col;
          const r = Math.max(C.dark ? 0.7 : 1.2, d.r * (C.dark ? 0.4 : 0.55) * f * sz);
          if (d.kind === 'missing') { ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px[i], py[i], r, 0, Math.PI * 2); ctx.stroke(); }
          else ctx.fillRect(px[i] - r / 2, py[i] - r / 2, r, r);
        }
        if (!front || !planet) specksPass(front);
        ctx.globalAlpha = 1;
      };
      if (planet) {
        pass(false);
        ctx.globalCompositeOperation = 'source-over';
        const rr = L.PR * base * of;
        const g = ctx.createRadialGradient(ox - rr * 0.3, oy - rr * 0.35, rr * 0.1, ox, oy, rr);
        if (C.dark) { g.addColorStop(0, 'rgba(40,32,26,.92)'); g.addColorStop(1, 'rgba(19,18,17,.9)'); } else { g.addColorStop(0, 'rgba(255,252,246,.94)'); g.addColorStop(1, 'rgba(236,227,212,.92)'); }
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, rr, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = glowOp;
        if (C.dark) { ctx.globalAlpha = 0.28; ctx.drawImage(sprite(pal.c0), ox - rr * 1.35, oy - rr * 1.35, rr * 2.7, rr * 2.7); ctx.globalAlpha = 1; }
        ctx.strokeStyle = `rgba(${C.accentRgb},${C.dark ? 0.35 : 0.5})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(ox, oy, rr + 1, 0, Math.PI * 2); ctx.stroke();
        const DU = lay.DUST, dq = [0, 0, 0, 0], da = (morphT - 0.7) / 0.3;
        ctx.fillStyle = C.dark ? '#C9B79C' : '#A8957C';
        for (let k = 0; k < DU.length; k += 3) { proj(DU[k], DU[k + 1], DU[k + 2], dq); if (dq[2] > 0) continue; ctx.globalAlpha = 0.5 * da * Math.min(1, -dq[2] * 2.2 + 0.2); ctx.fillRect(dq[0], dq[1], 1.5, 1.5); }
        ctx.globalAlpha = 1;
        pass(true);
        specksPass(true);
        ctx.globalAlpha = 1;
      } else pass(true);
      ctx.globalCompositeOperation = 'source-over';

      // Rook's changes: a pulsing accent ring, as on the flat map
      if (changed.size) {
        const pulse = reduce ? 0.5 : (Math.sin(t / 420) + 1) / 2;
        ctx.lineWidth = 2;
        for (let i = 0; i < n; i++) {
          if (!changed.has(nodes[i].id) || !inIso(i)) continue;
          ctx.strokeStyle = `rgba(${C.accentRgb},${0.35 + 0.5 * (1 - pulse)})`;
          ctx.beginPath(); ctx.arc(px[i], py[i], nodes[i].r * pf[i] * 0.5 + 5 + 5 * pulse, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // names: hubs that face the camera, then the hovered and selected notes; matches while highlighting
      const placed = [];
      const label = (i, strong) => {
        const d = nodes[i], x = px[i], y = py[i] + d.r * pf[i] * 0.5 + 12, text = d.title.length > 30 ? d.title.slice(0, 29) + '…' : d.title;
        ctx.font = (strong ? '600 13px' : '600 12px') + ' "Instrument Sans", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const tw = ctx.measureText(text).width + 16;
        if (!strong && placed.some((b) => Math.abs(b[0] - x) * 2 < b[2] + tw && Math.abs(b[1] - y) < 16)) return;
        placed.push([x, y, tw]);
        ctx.globalAlpha = 1; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = rgba(C.bg, 0.85); ctx.strokeText(text, x, y);
        ctx.fillStyle = strong ? C.accent : rgba(C.fg, +(0.9 * fog(pz[i])).toFixed(2)); ctx.fillText(text, x, y);
      };
      for (const d of [hover, selected]) if (d) {
        ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px[d.i], py[d.i], d.r * pf[d.i] * 0.6 + 7, 0, Math.PI * 2); ctx.stroke();
      }
      if (hover) label(hover.i, true);
      if (selected && selected !== hover) label(selected.i, true);
      if (morphT > 0.8) {
        if (filter) { let k = 0; for (let i = 0; i < n && k < 40; i++) if (match(nodes[i]) && inIso(i) && pz[i] < 0.4) { label(i, false); k++; } }
        else if (names) for (let i = 0; i < n; i++) if (nodes[i].hub && pz[i] < 0.25 && inIso(i)) label(i, false);
      }
    }

    // The loop runs while the map is on screen and something moves: turning, morphing, gliding, pulsing or dragging.
    const showing = () => canvas.isConnected && !!canvas.offsetParent && !document.hidden;
    const gliding = () => Math.abs(focus[0]) + Math.abs(focus[1]) + Math.abs(focus[2]) > 1e-3 || !!iso;
    function frame(t) {
      raf = 0;
      if (dead || !w) return;
      draw(t);
      const busy = morphT < 1 || drag || (!reduce && (spin || changed.size || gliding())) || Math.abs(lift - (form === 'planet' ? 1.22 : 1)) > 0.005;
      if (busy && showing()) raf = requestAnimationFrame(frame);
      else last = 0;
    }
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    const onVisible = () => { if (!document.hidden) kick(); };
    document.addEventListener('visibilitychange', onVisible);

    function resize() {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      dpr = Math.min(2, window.devicePixelRatio || 1); w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      kick();
    }
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    let drag = null;
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId); moved = false;
      drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 };
      canvas.classList.add('grabbing'); kick();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
        if (Math.abs(dx) + Math.abs(dy) > 1) moved = true;
        if (drag.pan) { panX += dx; panY += dy; } else { yaw += dx * 0.006; pitch = Math.max(-1.3, Math.min(1.3, pitch + dy * 0.006)); }
        idleAt = performance.now(); kick();
        return;
      }
      const [mx, my] = local(e), hit = pick(mx, my);
      if (hit) idleAt = performance.now();
      if (hit !== hover) { hover = hit; canvas.classList.toggle('pointing', !!hit); kick(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; canvas.classList.remove('grabbing');
      if (d && !moved && e.button === 0) {
        const [mx, my] = local(e);
        selected = pick(mx, my); opts.onSelect && opts.onSelect(selected ? info(selected) : null);
      }
      kick();
    });
    canvas.addEventListener('pointerleave', () => { if (hover && !drag) { hover = null; canvas.classList.remove('pointing'); kick(); } });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (moved) return; // the end of a right-drag pan
      const [mx, my] = local(e), d = pick(mx, my);
      if (d && opts.onContext) opts.onContext(e, info(d));
    });
    canvas.addEventListener('dblclick', (e) => {
      const [mx, my] = local(e), d = pick(mx, my);
      if (d && opts.onOpen) opts.onOpen(d.id); else resetView();
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [mx, my] = local(e), [cx, cy] = center();
      zoomAt(mx - cx, my - cy, Math.exp(-e.deltaY * 0.0015));
      idleAt = performance.now();
    }, { passive: false });

    resize();

    return {
      destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVisible); },
      zoom(k) { zoomAt(0, 0, k); },
      fit() { resetView(); },
      setFilter(qs) { filter = String(qs || '').toLowerCase().trim(); kick(); },
      // quiet: the page already knows (it opened the note itself)
      select(id, quiet) {
        selected = nodes.find((x) => x.id === id) || null;
        if (selected && !inIso(selected.i)) selected = null;
        if (!quiet) opts.onSelect && opts.onSelect(selected ? info(selected) : null);
        kick();
      },
      setChanged(m) { changed = new Map(m || []); kick(); },
      wake() { kick(); },
      positions() { return new Map(); }, // a 3D form has no flat positions to hand back to the flat map
      view() { return { yaw, pitch, zoom, panX, panY }; },
      selected() { return selected ? selected.id : null; },
      counts: { notes: n, links: data.edges.length },
      form() { return form; },
      setForm(f) {
        if (!L.FORMS3D.includes(f) || f === form) return;
        from = new Float32Array(cur); to = lay.R[f]; morphT = reduce ? 1 : 0; form = f; panX = 0; panY = 0;
        if (reduce) cur.set(to);
        kick();
      },
      // lit: the ids to highlight, or null for everything; off: ids taken off the map.
      setIsolate(lit, off) {
        iso = lit && lit.size ? lit : null; gone = off || new Set();
        if (hover && !inIso(hover.i)) hover = null;
        if (selected && !inIso(selected.i)) { selected = null; opts.onSelect && opts.onSelect(null); }
        kick();
      },
      setSpin(on) { spin = !!on; kick(); },
      setNames(on) { names = !!on; kick(); },
      setLinks(on) { links = !!on; kick(); },
      setInset(x) { inset = x; kick(); },
      groups() { return lay.G.list.map((g) => ({ ...g, col: colours().pal[g.slot] })); },
      answer(iso2) { return L.answer(form, lay, iso2); }
    };
  }
  window.RookSpace = { create };
})();
