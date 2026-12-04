/* =========================================================
   streams.js — DÒNG CHẢY DỮ LIỆU (module của fx-core · skill slide-making v2)
   FX.streams(el, {nodes, links, …})   sơ đồ nút–liên kết: dây cong tự vẽ lan dần theo hướng chảy,
                                       gói sáng chạy dọc dây, nút bừng sáng khi gói tới; nút/dây hiện theo nhịp bấm (step)
   FX.flowlines(el, {shape, …})        lớp nền trang trí: bó đường mảnh song song / hội tụ / toả ra, vệt sáng trôi dọc đường
   Toạ độ theo px sân khấu (1920×1080) của phần tử chứa, hoặc "%" của phần tử chứa.
   Nạp SAU fx-core.js. Hướng dẫn đầy đủ: references/motion/streams.md
   ========================================================= */
(() => {
  'use strict';
  const FX = window.FX;
  if (!FX || !FX.register) { console.warn('[FX] streams.js: cần nạp deck/fx/fx-core.js trước'); return; }
  if (FX.streams) return;                                 // lỡ nạp 2 lần

  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const f1 = v => Math.round(v * 10) / 10;
  const deck = () => (typeof Deck !== 'undefined' ? Deck : null);
  const warned = new Set();
  const warnOnce = m => { if (!warned.has(m)) { warned.add(m); console.warn('[FX] ' + m); } };

  // ---------- đường cong chuyển động của phong cách (--ease-out, --ease-pop) ----------
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t, ds = t => (3 * ax * t + 2 * bx) * t + cx;
    return x => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x, d = ds(t); if (Math.abs(e) < 1e-5) return sy(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;
      for (let i = 0; i < 30; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      return sy(t);
    };
  }
  const easing = (str, fb) => {
    const m = /cubic-bezier\(([^)]+)\)/.exec(str || ''), a = m ? m[1].split(',').map(Number) : [];
    return a.length === 4 && a.every(isFinite) ? bezier(...a) : fb;
  };

  // ---------- tiện ích ----------
  function S(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const set = (e, k, v) => { if (e['_' + k] !== v) { e['_' + k] = v; e.setAttribute(k, v); } };
  const sty = (e, k, v) => { if (e['_s' + k] !== v) { e['_s' + k] = v; e.style[k] = v; } };
  const isLight = () => { const b = FX.color('bg'); return (b[0] * .299 + b[1] * .587 + b[2] * .114) / 255 > .55; };
  // màu: 'accent' · 'accent-2@.5' · [r,g,b] → {c:[r,g,b], a}
  const col = spec => {
    if (Array.isArray(spec)) return { c: spec.slice(0, 3), a: 1 };
    const [n, a] = String(spec || 'accent').split('@');
    return { c: FX.color(n.trim()), a: a != null && isFinite(+a) ? +a : 1 };
  };
  const rgba = (c, a) => `rgba(${c.c[0]},${c.c[1]},${c.c[2]},${Math.round(clamp(a) * 1000) / 1000})`;
  // Đốm sáng vẽ sẵn 1 lần (sprite) — vẽ gói tin bằng drawImage, không tạo gradient mỗi khung
  const sprites = new Map();
  function sprite(c, light) {
    const key = c.c.join() + (light ? 'L' : 'D');
    if (!sprites.has(key)) {
      const cv = document.createElement('canvas'), z = 64, r = z / 2;
      cv.width = cv.height = z;
      const g = cv.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
      const [R, G, B] = c.c, F = FX.color('fg'), hot = c.c.map((v, i) => Math.round(v + (F[i] - v) * .7));   // lõi sáng = pha về màu tương phản của phong cách
      if (light) { gr.addColorStop(0, `rgba(${R},${G},${B},1)`); gr.addColorStop(.22, `rgba(${R},${G},${B},.95)`); gr.addColorStop(.36, `rgba(${R},${G},${B},.28)`); gr.addColorStop(1, `rgba(${R},${G},${B},0)`); }
      else { gr.addColorStop(0, `rgba(${hot},1)`); gr.addColorStop(.14, `rgba(${R},${G},${B},.95)`); gr.addColorStop(.36, `rgba(${R},${G},${B},.32)`); gr.addColorStop(1, `rgba(${R},${G},${B},0)`); }
      g.fillStyle = gr; g.fillRect(0, 0, z, z);
      sprites.set(key, cv);
    }
    return sprites.get(key);
  }
  // Lấy mẫu một đường cong thành dãy điểm CÁCH ĐỀU nhau `step` px → tra vị trí theo quãng đường bằng phép chia
  function resample(fn, step) {
    const raw = [], N = 160;
    for (let i = 0; i <= N; i++) raw.push(fn(i / N));
    const cum = [0];
    for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const len = cum[N], n = Math.max(2, Math.ceil(len / step)), pts = new Float32Array((n + 1) * 2);
    let j = 0;
    for (let k = 0; k <= n; k++) {
      const s = len * k / n;
      while (j < N - 1 && cum[j + 1] < s) j++;
      const t = (s - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
      pts[k * 2] = lerp(raw[j][0], raw[j + 1][0], t); pts[k * 2 + 1] = lerp(raw[j][1], raw[j + 1][1], t);
    }
    return { pts, n, len };
  }
  function at(R, s, out) {                                // điểm ở quãng đường s (px) dọc đường đã lấy mẫu
    const u = clamp(s / (R.len || 1)) * R.n, i = Math.min(R.n - 1, u | 0), t = u - i, p = R.pts;
    out[0] = lerp(p[i * 2], p[i * 2 + 2], t); out[1] = lerp(p[i * 2 + 1], p[i * 2 + 3], t);
    return out;
  }
  const cubic = (p0, c1, c2, p1) => t => {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * p0[0] + b * c1[0] + c * c2[0] + d * p1[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p1[1]];
  };

  FX.css('streams', `
.fx-streams{pointer-events:none}
.fx-layer.fx-streams{overflow:visible;contain:none}
.fx-st-svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.fx-st-labels{position:absolute;inset:0;pointer-events:none}
.fx-st-lab{position:absolute;white-space:nowrap;text-align:center;line-height:1.25;opacity:0;
  text-shadow:0 2px 14px rgba(var(--bg-rgb),.85),0 0 2px rgba(var(--bg-rgb),.6)}
.fx-st-lab b{display:block;font-size:22px;font-weight:700;color:var(--ink)}
.fx-st-lab small{display:block;font-size:17px;font-weight:500;color:var(--muted);margin-top:3px}
.fx-st-chip{padding:12px 20px;border-radius:calc(14px * var(--round,1));text-shadow:none;
  background:rgba(var(--surface-rgb),var(--glass-alpha,.8));border:1px solid rgba(var(--accent-rgb),.32);
  box-shadow:0 14px 34px rgba(var(--bg-rgb),.45);transition:border-color .5s ease,box-shadow .5s ease}
.fx-st-chip b{font-size:20px}
.fx-st-chip small{font-size:16px;margin-top:2px}
.fx-st-chip.hit{border-color:rgba(var(--accent-rgb),.95);box-shadow:0 14px 34px rgba(var(--bg-rgb),.45),0 0 26px rgba(var(--accent-rgb),calc(var(--glow,.35) * 1.4))}
.fx-st-link-lab{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;font-size:16px;font-weight:600;letter-spacing:.04em;color:var(--muted);
  padding:4px 10px;border-radius:calc(999px * var(--round,1));background:rgba(var(--bg-rgb),.55);opacity:0}
@media (prefers-reduced-motion:reduce){.fx-st-chip{transition:none}}`);

  // ================= FX.streams — sơ đồ nút–liên kết có gói tin chạy =================
  FX.register('streams', (el, o, ctx) => {
    el.classList.add('fx-streams');
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const light = isLight();
    const glow = FX.num('--glow', .35, el), lineA = FX.num('--line-alpha', .16, el);
    const speed = ctx.speed || 1;
    const easeOut = easing(FX.prop('--ease-out', el), p => 1 - Math.pow(1 - p, 3));
    const easePop = easing(FX.prop('--ease-pop', el), easeOut);
    const popDur = (o.popDuration != null ? +o.popDuration : 460) / speed;
    const drawSpeed = (o.drawSpeed != null ? +o.drawSpeed : 900) * speed / 1000;      // px mỗi ms khi dây tự vẽ
    const pSpeed = (o.speed != null ? +o.speed : 240) * speed / 1000;                // px mỗi ms của gói tin
    const pCount = o.packets != null ? +o.packets : 2;
    const pPause = (o.pause != null ? +o.pause : 900);                               // ms nghỉ giữa các đợt gói trên một dây
    const pSize = +o.packetSize || 28;
    const delay = o.delay != null ? +o.delay : (ctx.step ? 0 : 400);
    const curveK = o.curve || 's';
    const defCol = o.color || 'accent';

    // ----- lớp vẽ: SVG (dây + thân nút) · canvas (gói tin, quầng) · HTML (nhãn) -----
    const svg = S('svg', { class: 'fx-st-svg', 'aria-hidden': 'true' }); el.appendChild(svg);
    const gLinks = S('g', null, svg), gNodes = S('g', null, svg);
    const cv = FX.canvas(el, { dpr: o.dpr });
    const labs = document.createElement('div'); labs.className = 'fx-st-labels'; el.appendChild(labs);

    let N = [], L = [], W = 0, H = 0, fontsWaiting = false, blind = false;
    const byId = new Map();
    const stepOn = () => { const D = deck(); return D && typeof D.onStep === 'function' ? (D.step || 0) : Infinity; };

    // ----- nhãn nút: vị trí theo phía (pos), dời thêm (dx,dy) nếu sát mép sân khấu -----
    function LABT(pos, gap) {
      return { bottom: [0, gap, .5, 0], top: [0, -gap, .5, 1], left: [-gap, 0, 1, .5], right: [gap, 0, 0, .5], center: [0, 0, .5, .5] }[pos];
    }
    function placeLab(n, pos, dx, dy) {
      const T = LABT(pos, n.gap), lab = n.lab;
      lab.style.left = f1(n.x + T[0] + dx) + 'px'; lab.style.top = f1(n.y + T[1] + dy) + 'px';
      lab.style.textAlign = pos === 'left' ? 'right' : pos === 'right' ? 'left' : '';
      n.tx = `translate(${-T[2] * 100}%,${-T[3] * 100}%)`; lab.style.transform = n.tx; n.pos = pos;
    }
    // Nhãn tràn ra ngoài sân khấu 1920×1080 (nút sát mép) → lật sang phía đối diện; vẫn tràn → dời vào trong. Đo 1 lần lúc dựng.
    const FLIP = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
    function fitLabels() {
      const D = deck(), st = D && D.stage;
      if (!st || !st.contains(el) || typeof D.toStage !== 'function') return;
      const o0 = D.toStage(el), SW = st.offsetWidth || 1920, SH = st.offsetHeight || 1080, m = 8;
      const sx = el.offsetWidth ? o0.w / el.offsetWidth : 1;   // khung đang bị co giãn (hiệu ứng xuất hiện) → quy đổi
      for (const n of N) {
        if (!n.lab) continue;
        const w = n.lab.offsetWidth, h = n.lab.offsetHeight;
        const box = pos => { const T = LABT(pos, n.gap), x = o0.x + (n.x + T[0]) * sx - T[2] * w, y = o0.y + (n.y + T[1]) * sx - T[3] * h; return { x, y, r: x + w, b: y + h }; };
        const out = b => b.x < m || b.r > SW - m || b.y < m || b.b > SH - m;
        let pos = n.pos, b = box(pos);
        if (out(b) && FLIP[pos] && !out(box(FLIP[pos]))) { pos = FLIP[pos]; b = box(pos); }
        const dx = b.x < m ? m - b.x : b.r > SW - m ? SW - m - b.r : 0, dy = b.y < m ? m - b.y : b.b > SH - m ? SH - m - b.b : 0;
        if (n.kind === 'chip') { if (dx || dy) { n.x += dx / sx; n.y += dy / sx; placeLab(n, pos, 0, 0); } }   // thẻ chip = chính nút → dời cả nút (dây nối theo)
        else if (pos !== n.pos || dx || dy) placeLab(n, pos, dx / sx, dy / sx);
      }
    }

    function build() {
      gLinks.textContent = ''; gNodes.textContent = ''; labs.textContent = ''; byId.clear();
      // slide đang ẩn (bộ trình chiếu nạp sẵn iframe ẩn) → chưa đo được thẻ chip/nhãn: dựng tạm, hiện ra thì dựng lại
      blind = !el.offsetWidth || !el.offsetHeight;
      W = el.offsetWidth || 1920; H = el.offsetHeight || 1080;
      svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const px = (v, size) => (typeof v === 'string' && v.trim().endsWith('%') ? parseFloat(v) / 100 * size : o.units === '%' ? +v / 100 * size : +v);
      const old = new Map(N.map(n => [n.id, n]));
      N = (o.nodes || []).map((d, i) => {
        const id = d.id != null ? String(d.id) : 'n' + i, kind = d.kind || o.nodeKind || 'dot';
        const n = { id, x: px(d.x, W), y: px(d.y, H), kind, step: +d.step || 0, spec: d.color || defCol, appear: null, hit: -1e9, out: [], inc: [] };
        n.c = col(n.spec);
        n.r = d.r != null ? +d.r : kind === 'hub' ? 16 : kind === 'chip' ? 0 : kind === 'none' ? 0 : 8;
        const prev = old.get(id); if (prev) { n.appear = prev.appear; n.hit = prev.hit; }
        // thân nút trong SVG: vẽ quanh gốc 0,0 rồi dời bằng transform (để phóng to lúc xuất hiện)
        if (kind === 'dot' || kind === 'hub') {
          const g = n.g = S('g', { visibility: 'hidden' }, gNodes);
          S('circle', { r: f1(n.r * 2.6), fill: rgba(n.c, light ? .1 : .14) }, g);
          S('circle', { r: f1(n.r + (kind === 'hub' ? 10 : 6)), fill: 'none', stroke: rgba(n.c, .55), 'stroke-width': 1.5 }, g);
          if (kind === 'hub') S('circle', { r: f1(n.r + 24), fill: 'none', stroke: rgba(n.c, .18), 'stroke-width': 1.5 }, g);
          S('circle', { r: f1(n.r), fill: rgba(n.c, 1) }, g);
        }
        if (d.label || d.sub || kind === 'chip') {
          const lab = n.lab = document.createElement('div');
          n.pos = kind === 'chip' ? 'center' : (LABT(d.pos, 0) ? d.pos : 'bottom'); n.gap = n.r + (kind === 'hub' ? 30 : 16);
          lab.className = 'fx-st-lab' + (kind === 'chip' ? ' fx-st-chip' : '');
          if (d.label) { const b = document.createElement('b'); b.textContent = d.label; lab.appendChild(b); }
          if (d.sub) { const s = document.createElement('small'); s.textContent = d.sub; lab.appendChild(s); }
          placeLab(n, n.pos, 0, 0);
          labs.appendChild(lab);
        }
        if (byId.has(id)) warnOnce(`streams: trùng id nút "${id}" — dây chỉ nối vào nút khai báo sau; đặt id khác nhau`);
        byId.set(id, n);
        return n;
      });
      N.forEach(n => { if (n.kind === 'chip' && n.lab) { n.hw = n.lab.offsetWidth / 2 + 6; n.hh = n.lab.offsetHeight / 2 + 6; } });   // đo 1 lần lúc dựng
      fitLabels();
      // đo xong mới hỏi trạng thái font (lần đo vừa rồi mới khiến trình duyệt tải font) → font về thì dựng lại cho thẻ đúng cỡ
      if (!fontsWaiting && document.fonts && document.fonts.status !== 'loaded') {
        fontsWaiting = true;
        document.fonts.ready.then(() => { if (dead) return; fontsWaiting = false; rebuild(); });
      }
      const oldL = new Map(L.map(l => [l.key, l]));
      L = [];
      (o.links || []).forEach((d, i) => {
        const d0 = d;
        if (typeof d === 'string') { const m = /^\s*(.+?)\s*(<>|<->|->|>)\s*(.+?)\s*$/.exec(d); d = m ? { from: m[1], to: m[3], dir: m[2].includes('<') ? 'both' : 1 } : {}; }
        else if (Array.isArray(d)) d = { from: d[0], to: d[1] };
        else if (!d || typeof d !== 'object') d = {};
        const a = byId.get(String(d.from)), b = byId.get(String(d.to));
        if (!a || !b) { warnOnce(`streams: dây ${JSON.stringify(d0)} trỏ tới nút không có (viết "a>b", "a<>b", ["a","b"] hoặc {"from":"a","to":"b"})`); return; }
        if (a === b) { warnOnce(`streams: dây ${JSON.stringify(d0)} nối nút với chính nó → bỏ qua`); return; }
        const dx = b.x - a.x, dy = b.y - a.y, len0 = Math.hypot(dx, dy) || 1;
        const kind = d.curve || curveK, bend = d.bend != null ? +d.bend : (o.bend != null ? +o.bend : .22);
        let fn;
        if (kind === 'straight') fn = t => [a.x + dx * t, a.y + dy * t];
        else if (kind === 'arc') {
          const nx = -dy / len0, ny = dx / len0, mx = (a.x + b.x) / 2 + nx * bend * len0, my = (a.y + b.y) / 2 + ny * bend * len0;
          fn = t => { const u = 1 - t; return [u * u * a.x + 2 * u * t * mx + t * t * b.x, u * u * a.y + 2 * u * t * my + t * t * b.y]; };
        } else {                                          // 's': cong chữ S theo hướng chính (ngang hay dọc)
          const hz = Math.abs(dx) >= Math.abs(dy) * .6;
          fn = hz ? cubic([a.x, a.y], [a.x + dx * .5, a.y], [b.x - dx * .5, b.y], [b.x, b.y]) : cubic([a.x, a.y], [a.x, a.y + dy * .5], [b.x, b.y - dy * .5], [b.x, b.y]);
        }
        // cắt 2 đầu dây ở viền nút (chấm tròn hoặc thẻ chữ) để dây chạm viền, không đâm vào tâm
        const R0 = resample(fn, 6), q = [0, 0];
        const inside = (nd, p) => (nd.kind === 'chip' ? Math.abs(p[0] - nd.x) < (nd.hw || 0) && Math.abs(p[1] - nd.y) < (nd.hh || 0)
          : nd.r > 0 && Math.hypot(p[0] - nd.x, p[1] - nd.y) < nd.r + 7);
        let s0 = 0, s1 = R0.len;
        while (s0 < R0.len * .45 && inside(a, at(R0, s0, q))) s0 += 2;
        while (s1 > R0.len * .55 && inside(b, at(R0, s1, q))) s1 -= 2;
        const R = resample(t => { const q = [0, 0]; return at(R0, lerp(s0, s1, t), q); }, 4);
        let dPath = 'M';
        for (let k = 0; k <= R.n; k += 2) dPath += (k ? 'L' : '') + f1(R.pts[k * 2]) + ',' + f1(R.pts[k * 2 + 1]);
        dPath += 'L' + f1(R.pts[R.n * 2]) + ',' + f1(R.pts[R.n * 2 + 1]);
        const c = col(d.color || o.linkColor || a.spec);
        const key = a.id + '>' + b.id + '#' + i, prev = oldL.get(key);
        const l = { key, a, b, R, c, step: Math.max(+d.step || 0, a.step, b.step), start: prev ? prev.start : null,
          dir: d.dir === 'both' || d.dir === -1 ? d.dir : 1, count: d.packets != null ? +d.packets : pCount,
          sp: (d.speed != null ? +d.speed * speed / 1000 : pSpeed), phase: ctx.rand() * (pPause + 400), prevD: [],
          dur: Math.max(320, R.len / drawSpeed) };
        l.path = S('path', { d: dPath, fill: 'none', stroke: rgba(c, (d.alpha != null ? +d.alpha : clamp(lineA * 3.2, .3, .7))), 'stroke-width': d.width || o.linkWidth || 2,
          'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 2', 'stroke-dashoffset': 1, visibility: 'hidden' }, gLinks);
        if (d.label) {
          const m = [0, 0]; at(R, R.len / 2, m);
          const t = l.lab = document.createElement('div'); t.className = 'fx-st-link-lab'; t.textContent = d.label;
          t.style.left = f1(m[0] + (+d.labelDx || 0)) + 'px'; t.style.top = f1(m[1] + (d.labelDy != null ? +d.labelDy : -22)) + 'px';
          labs.appendChild(t);
        }
        a.out.push(l); b.inc.push(l); L.push(l);
      });
    }

    // ----- lịch xuất hiện: nút gốc hiện trước, dây vẽ từ nút đã hiện, nút đích hiện khi dây chạm tới -----
    function schedule(now) {
      const cur = stepOn(), on = x => x.step <= cur;
      N.forEach(n => { if (!on(n)) n.appear = null; });
      L.forEach(l => { if (!on(l)) l.start = null; });
      const T = new Map(), done = new Set();
      N.forEach(n => {
        if (!on(n)) return;
        if (n.appear != null) T.set(n, n.appear);
        else if (!n.inc.some(l => on(l) && on(l.a) && l.a !== n)) T.set(n, now);
      });
      for (;;) {
        let u = null;
        T.forEach((t, n) => { if (!done.has(n) && (!u || t < T.get(u))) u = n; });
        if (!u) break;
        done.add(u);
        for (const l of u.out) {
          if (!on(l)) continue;
          if (l.start == null) l.start = Math.max(T.get(u) + popDur * .45, now);
          if (l.b.appear == null && !done.has(l.b)) { const tb = l.start + l.dur; if (!T.has(l.b) || tb < T.get(l.b)) T.set(l.b, tb); }
        }
      }
      N.forEach(n => { if (on(n) && n.appear == null) n.appear = T.has(n) ? T.get(n) : now; });
      L.forEach(l => { if (on(l) && l.start == null) l.start = Math.max((l.a.appear || now) + popDur * .45, now); });
    }

    // ----- vẽ một khung tại thời điểm t (ms kể từ lúc chạy) -----
    const P = [0, 0], light2 = light;
    let tNow = 0;
    function render(t, still) {
      tNow = t;
      const g = cv.ctx;
      cv.clear();
      g.globalCompositeOperation = light2 ? 'source-over' : 'lighter';
      for (const n of N) {
        const p = n.appear == null ? 0 : clamp((t - n.appear) / popDur), s = p > 0 ? easePop(p) : 0;
        if (n.g) {
          set(n.g, 'visibility', p > 0 ? 'visible' : 'hidden');
          set(n.g, 'transform', `translate(${f1(n.x)},${f1(n.y)}) scale(${Math.round(Math.max(0, s) * 1000) / 1000})`);
        }
        if (n.lab) {
          sty(n.lab, 'opacity', String(Math.round(clamp(p * 1.4) * 100) / 100));
          sty(n.lab, 'transform', n.tx + (p < 1 ? ` translateY(${f1((1 - easeOut(p)) * 10)}px)` : ''));
          if (n.kind === 'chip') n.lab.classList.toggle('hit', t - n.hit < 420);
        }
        const k = t - n.hit;                              // quầng bừng sáng khi gói tin vừa tới
        if (k >= 0 && k < 900 && p > 0 && !still) {
          const e = Math.exp(-k / 300), z = (Math.max(n.r * 2, n.kind === 'chip' ? 70 : 24) + 46) * (1 + .5 * (1 - e));
          g.globalAlpha = clamp(e * glow * 2.2); g.drawImage(sprite(n.c, light2), n.x - z / 2, n.y - z / 2, z, z);
        }
      }
      g.globalAlpha = 1;
      for (const l of L) {
        if (l.start == null) { set(l.path, 'visibility', 'hidden'); if (l.lab) sty(l.lab, 'opacity', '0'); continue; }
        const p = clamp((t - l.start) / l.dur), e = easeOut(p);
        set(l.path, 'visibility', p > 0 ? 'visible' : 'hidden');
        set(l.path, 'stroke-dashoffset', String(Math.round((1 - e) * 1e4) / 1e4));
        if (l.lab) sty(l.lab, 'opacity', String(Math.round(clamp((t - l.start - l.dur) / 400) * 100) / 100));
        const spr = sprite(l.c, light2);
        if (p > 0 && p < 1 && !still) {                   // tia sáng ở đầu dây đang vẽ
          at(l.R, e * l.R.len, P); g.globalAlpha = .9; g.drawImage(spr, P[0] - pSize * .6, P[1] - pSize * .6, pSize * 1.2, pSize * 1.2);
        }
        if (p < 1 || !l.count || !l.sp) continue;
        // gói tin: phát lần lượt từ lúc dây vẽ xong; mỗi gói đi hết dây rồi nghỉ, lặp lại
        const t0 = l.start + l.dur + l.phase * (still ? 0 : 1), cyc = l.R.len + l.sp * pPause, gapD = cyc / l.count;
        for (let k = 0; k < l.count; k++) {
          let d = l.sp * (t - t0) - k * gapD;
          if (d < 0) { l.prevD[k] = -1; continue; }
          d %= cyc;
          const back = l.dir === -1 || (l.dir === 'both' && k % 2 === 1);
          const prev = l.prevD[k]; l.prevD[k] = d;
          if (prev != null && prev >= 0 && prev < l.R.len && (d >= l.R.len || d < prev)) (back ? l.a : l.b).hit = t;   // gói vừa tới đích
          if (d > l.R.len) continue;
          for (let j = 4; j >= 0; j--) {                  // vệt đuôi: 4 đốm nhỏ dần phía sau
            const dj = d - j * 8; if (dj < 0) continue;
            at(l.R, back ? l.R.len - dj : dj, P);
            const z = pSize * (1 - j * .15);
            g.globalAlpha = j ? .6 * Math.pow(.66, j) : 1;
            g.drawImage(spr, P[0] - z / 2, P[1] - z / 2, z, z);
          }
        }
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }

    let loop = null, playing = false, dead = false;
    const stopLoop = () => { if (loop) { loop.stop(); loop = null; } };
    function hideAll() { N.forEach(n => { n.appear = null; n.hit = -1e9; }); L.forEach(l => { l.start = null; l.prevD = []; }); render(0, true); }
    function stillFrame() {                               // giảm chuyển động: hình tĩnh trọn vẹn, gói tin đứng yên giữa dây
      const end = Math.max(0, ...N.map(n => (n.appear || 0) + popDur), ...L.filter(l => l.start != null).map(l => l.start + l.dur));
      render(end + 1, true);
      const g = cv.ctx; g.globalCompositeOperation = light ? 'source-over' : 'lighter';
      L.forEach(l => { if (l.start == null || !l.count) return; for (let k = 0; k < l.count; k++) { at(l.R, l.R.len * (k + 1) / (l.count + 1), P); g.drawImage(sprite(l.c, light), P[0] - pSize / 2, P[1] - pSize / 2, pSize, pSize); } });
      g.globalCompositeOperation = 'source-over';
    }
    build();
    hideAll();

    // nút/dây có "step": hiện khi tới nhịp bấm đó (Deck.onStep không gỡ được → dùng cờ dead)
    const D = deck();
    if (D && typeof D.onStep === 'function' && (o.nodes || []).concat(o.links || []).some(x => x && x.step)) {
      D.onStep(() => {
        if (dead || !playing) return;
        schedule(FX.reduced ? 0 : tNow);
        if (FX.reduced) stillFrame();
      });
    }
    function rebuild() { build(); if (playing) { schedule(tNow); if (FX.reduced) stillFrame(); else if (!loop) render(tNow); } else hideAll(); }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      if (dead || !el.offsetWidth || (!blind && el.offsetWidth === W && el.offsetHeight === H)) return;
      rebuild();
    }) : null;
    if (ro) ro.observe(el);

    return {
      play() {
        if (dead) return;                                 // đã stop() → không chạy vòng lặp trên canvas đã gỡ
        stopLoop();
        hideAll(); playing = true;
        schedule(delay);
        if (FX.reduced) return stillFrame();
        loop = FX.loop(t => render(t));
      },
      reset() { stopLoop(); playing = false; hideAll(); },
      stop() { dead = true; stopLoop(); if (ro) ro.disconnect(); cv.destroy(); svg.remove(); labs.remove(); el.classList.remove('fx-streams'); },
      // điều khiển thêm: cho một nút "bừng sáng" theo ý (vd đúng lúc nói tới nó)
      flash(id) { const n = byId.get(String(id)); if (n) n.hit = tNow; }
    };
  });

  // ================= FX.flowlines — bó đường chảy trang trí cho nền =================
  FX.register('flowlines', (el, o, ctx) => {
    const c = FX.canvas(el, { dpr: o.dpr });
    const light = isLight(), r = ctx.rand, speed = ctx.speed || 1;
    const shape = o.shape || 'wave';
    const n = Math.max(0, Math.round((o.count != null ? +o.count : 10) * ctx.density) || 0);    // --fx-density:0 (phong cách tối giản) → không vẽ gì
    const cols = (o.colors || ['accent', 'accent', 'accent-2']).map(col);
    const lineA = o.alpha != null ? +o.alpha : clamp(FX.num('--line-alpha', .16, el) * 1.5, .12, .4);
    const lw = +o.width || 1.5, dashW = +o.dashWidth || lw * 1.8;
    const dashes = o.dashes != null ? +o.dashes : 1, dashLen = +o.dashLength || 220;
    const v = (o.speed != null ? +o.speed : 180) * speed / 1000;                    // px/ms
    const glow = FX.num('--glow', .35, el);
    const fade = o.fade != null ? +o.fade : .14;
    const drift = o.drift != null ? +o.drift : (shape === 'wave' ? 1 : 0);
    const drawMs = (o.duration != null ? +o.duration : FX.ms('--dur-3', 1400, el) * 1.4) / speed;
    const delay = o.delay != null ? +o.delay : 0;
    const easeOut = easing(FX.prop('--ease-out', el), p => 1 - Math.pow(1 - p, 3));
    const angle = (+o.angle || 0) * Math.PI / 180;
    const M = 120;                                       // số điểm lấy mẫu mỗi đường

    let lines = [], W = 0, H = 0;
    function geometry() {
      W = c.w; H = c.h;
      const cy = (o.y != null ? +o.y : .5) * H, spread = (o.spread != null ? +o.spread : .5) * H, amp = o.amp != null ? +o.amp : H * .07;
      const F = o.focus ? [o.focus[0] * (o.focus[0] <= 1 ? W : 1), o.focus[1] * (o.focus[1] <= 1 ? H : 1)] : [W * .72, H * .5];
      const cosA = Math.cos(angle), sinA = Math.sin(angle), mx = W / 2, my = H / 2;
      const rot = p => (angle ? [mx + (p[0] - mx) * cosA - (p[1] - my) * sinA, my + (p[0] - mx) * sinA + (p[1] - my) * cosA] : p);
      const freq = o.freq != null ? +o.freq : .9, ph0 = r() * 6.28;
      lines = Array.from({ length: n }, (_, i) => {
        const k = n > 1 ? i / (n - 1) - .5 : 0, y0 = cy + k * spread;
        const L = { c: cols[i % cols.length], ph: ph0 + i * (o.twist != null ? +o.twist : .16), ph2: r() * 6.28, ampK: .75 + r() * .5, pts: new Float32Array((M + 1) * 2), len: 1 };
        if (shape === 'converge' || shape === 'diverge') {
          const e0 = [-W * .04, y0 + (r() - .5) * spread * .08], bez = cubic(e0, [e0[0] + (F[0] - e0[0]) * .5, e0[1]], [F[0] - (F[0] - e0[0]) * .32, F[1] + (e0[1] - F[1]) * .12], F);
          L.fn = shape === 'converge' ? (u => rot(bez(u))) : (u => { const q = bez(1 - u); return rot([F[0] + (F[0] - q[0]) * ((W - F[0]) / Math.max(1, F[0])), q[1]]); });
        } else {
          L.fn = (u, tt) => rot([-W * .05 + u * W * 1.1, y0 + amp * L.ampK * Math.sin(6.283 * u * freq + L.ph + tt * .00035 * drift)
            + amp * .35 * Math.sin(6.283 * u * freq * 2.1 + L.ph2 - tt * .00025 * drift)]);
        }
        L.dash = Array.from({ length: dashes }, () => ({ off: r(), v: v * (.8 + r() * .45) }));
        return L;
      });
      sample(0, true);
    }
    function sample(tt, force) {                          // tính lại điểm (sóng trôi nhẹ theo thời gian nếu drift)
      if (!force && !drift) return;
      for (const L of lines) {
        let len = 0, px = 0, py = 0;
        for (let i = 0; i <= M; i++) {
          const p = L.fn(i / M, tt); L.pts[i * 2] = p[0]; L.pts[i * 2 + 1] = p[1];
          if (i) len += Math.hypot(p[0] - px, p[1] - py); px = p[0]; py = p[1];
        }
        L.len = len || 1;
      }
    }
    const edge = u => clamp(u / fade) * clamp((1 - u) / fade);
    function draw(t, still) {
      const g = c.ctx; c.clear();
      if (!lines.length) return;
      const T = t - delay, prog = still ? 1 : clamp(T / drawMs);
      if (prog <= 0) return;
      sample(T);
      g.lineCap = 'round'; g.lineJoin = 'round';
      // 1. các đường nền mảnh, mờ ở hai đầu; tự vẽ dần từ trái sang khi bắt đầu
      lines.forEach((L, li) => {
        const reveal = still ? 1 : easeOut(clamp(prog * 1.25 - li / lines.length * .25));
        const m = Math.round(reveal * M); if (m < 1) return;
        g.lineWidth = lw;
        // vẽ thành 6 đoạn với độ mờ khác nhau → mờ dần ở 2 đầu mà không tạo gradient mỗi khung
        const segs = 6;
        for (let sI = 0; sI < segs; sI++) {
          const a0 = Math.floor(sI * M / segs), a1 = Math.min(m, Math.floor((sI + 1) * M / segs));
          if (a1 <= a0) break;
          g.strokeStyle = rgba(L.c, lineA * edge((sI + .5) / segs) * (light ? 1.4 : 1));
          g.beginPath(); g.moveTo(L.pts[a0 * 2], L.pts[a0 * 2 + 1]);
          for (let i = a0 + 1; i <= a1; i++) g.lineTo(L.pts[i * 2], L.pts[i * 2 + 1]);
          g.stroke();
        }
      });
      // 2. vệt sáng trôi dọc đường (đuôi mờ → đầu sáng)
      g.globalCompositeOperation = light ? 'source-over' : 'lighter';
      lines.forEach((L, li) => {
        const reveal = still ? 1 : easeOut(clamp(prog * 1.25 - li / lines.length * .25));
        for (const d of L.dash) {
          const du = dashLen / L.len, head = ((still ? 0 : T) * d.v / L.len + d.off) % (1 + du), tail = head - du;
          if (head <= 0 || tail >= reveal) continue;
          const h = Math.min(head, reveal, 1), s = Math.max(0, tail);
          const i0 = Math.floor(s * M), i1 = Math.ceil(h * M);
          if (i1 - i0 < 1) continue;
          const hx = L.pts[i1 * 2], hy = L.pts[i1 * 2 + 1], tx = L.pts[i0 * 2], ty = L.pts[i0 * 2 + 1];
          const a = edge(h) * (light ? .9 : .85);
          const gr = g.createLinearGradient(tx, ty, hx, hy);
          gr.addColorStop(0, rgba(L.c, 0)); gr.addColorStop(1, rgba(L.c, a));
          g.strokeStyle = gr; g.lineWidth = dashW;
          g.beginPath(); g.moveTo(tx, ty);
          for (let i = i0 + 1; i <= i1; i++) g.lineTo(L.pts[i * 2], L.pts[i * 2 + 1]);
          g.stroke();
          if (head <= 1 && head <= reveal && glow > 0) {
            const z = 18 + dashW * 4; g.globalAlpha = clamp(a * glow * 2);
            g.drawImage(sprite(L.c, light), hx - z / 2, hy - z / 2, z, z); g.globalAlpha = 1;
          }
        }
      });
      g.globalCompositeOperation = 'source-over';
    }
    c.resize(); geometry();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (c.w !== W || c.h !== H) { geometry(); if (FX.reduced) draw(0, true); } }) : null;
    if (ro) ro.observe(el);
    let loop = null, dead = false;
    const stopLoop = () => { if (loop) { loop.stop(); loop = null; } };
    return {
      play() { stopLoop(); if (dead || !lines.length) return; if (FX.reduced) { sample(0, true); return draw(0, true); } loop = FX.loop(t => draw(t)); },
      reset() { stopLoop(); c.clear(); },
      stop() { dead = true; stopLoop(); if (ro) ro.disconnect(); c.destroy(); }
    };
  });
})();
