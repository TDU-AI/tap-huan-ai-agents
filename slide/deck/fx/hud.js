/* =========================================================
   hud.js — giao diện điều khiển kiểu "HUD" (skill slide-making v2)
   FX.hud       — khung góc, thước vạch, nhãn, số đọc "đang sống" (dao động có seed), tâm ngắm tuỳ chọn
   FX.scanlines — sọc quét màn hình rất nhẹ + dải sáng trôi chậm
   FX.glitch    — nhiễu tách màu hiếm, ngắn, tinh tế trên tiêu đề (mặc định 1 lần)
   Nạp SAU fx-core.js. Không cần GSAP. Hướng dẫn: references/motion/hud.md
   Dựng bằng các phần tử nhỏ riêng rẽ (không vẽ lại cả sân khấu) → phần chuyển động liên tục chỉ là transform/opacity.
   ========================================================= */
(() => {
  'use strict';
  if (!window.FX || !FX.register) { console.warn('[FX] hud.js cần deck/fx/fx-core.js nạp trước'); return; }

  const NS = 'http://www.w3.org/2000/svg';
  const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) ? d : +v);
  const div = (cls, parent) => { const e = document.createElement('div'); e.className = cls; e.setAttribute('aria-hidden', 'true'); if (parent) parent.append(e); return e; };
  const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };
  const keepPos = el => { if (getComputedStyle(el).position !== 'static') return () => {}; el.style.position = 'relative'; return () => el.style.removeProperty('position'); };
  const lum = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
  const easeOut = () => FX.prop('--ease-out') || 'cubic-bezier(.16,1,.3,1)';

  FX.css('hud', `
.fx-hud{--fx-hud-rgb:var(--accent-rgb);overflow:visible;contain:layout}
.fx-hud-part{position:absolute;pointer-events:none}
.fx-hud-pre>.fx-hud-part{opacity:0}
.fx-hud-cn{width:var(--len);height:var(--len);border:0 solid rgba(var(--fx-hud-rgb),.92);filter:drop-shadow(0 0 6px rgba(var(--fx-hud-rgb),var(--glow,.35)))}
.fx-hud-tk svg{display:block;overflow:visible}
.fx-hud-tk path{fill:none;stroke:rgba(var(--fg-rgb),calc(var(--line-alpha,.16) * 2.4));stroke-width:1.2}
.fx-hud-tag{display:flex;align-items:center;gap:9px;padding:5px 11px 5px 9px;white-space:nowrap;
  font:600 13px/1.2 var(--mono,monospace);letter-spacing:.18em;color:rgb(var(--fx-hud-rgb));text-transform:uppercase;
  background:rgba(var(--bg-rgb),.62);border:1px solid rgba(var(--fx-hud-rgb),.5);border-radius:calc(3px * var(--round,1))}
.fx-hud-tag b{width:7px;height:7px;background:rgb(var(--fx-hud-rgb));box-shadow:0 0 8px rgba(var(--fx-hud-rgb),.8)}
.fx-hud-ro{display:flex;align-items:baseline;gap:10px;white-space:nowrap;font:500 14px/1.25 var(--mono,monospace);letter-spacing:.06em;
  text-shadow:0 0 2px rgba(var(--bg-rgb),.9),0 0 9px rgba(var(--bg-rgb),.7)}   /* quầng màu nền: chữ nhỏ vẫn đọc được trên vùng ảnh AI rối/tương phản ngược */
.fx-hud-ro .k{color:rgba(var(--fg-rgb),.6);letter-spacing:.16em;font-size:12px;text-transform:uppercase}
.fx-hud-ro .v{color:rgb(var(--fx-hud-rgb));font-variant-numeric:tabular-nums;
  text-shadow:0 0 2px rgba(var(--bg-rgb),.9),0 0 9px rgba(var(--bg-rgb),.6),0 0 12px rgba(var(--fx-hud-rgb),calc(var(--glow,.35) * 1.2))}
.fx-hud-ro .u{color:rgba(var(--fg-rgb),.6);font-size:12px;margin-left:-5px}
.fx-hud-ro .dot{width:6px;height:6px;border-radius:50%;background:rgb(var(--live-rgb,var(--fx-hud-rgb)));align-self:center;animation:fx-hud-blink 1.6s ease-in-out infinite}
.fx-hud-xh svg{position:absolute;inset:0;overflow:visible}
.fx-hud-xh .ln{stroke:rgba(var(--fx-hud-rgb),.85);stroke-width:1.4;fill:none}
.fx-hud-ring{position:absolute;inset:0;animation:fx-hud-spin var(--fx-hud-spin,24s) linear infinite}
.fx-hud-ring circle{fill:none;stroke:rgba(var(--fx-hud-rgb),.7);stroke-width:1.4}
.fx-hud-scan{left:0;right:0;top:0;height:22%;opacity:.0;
  background:linear-gradient(180deg,transparent,rgba(var(--fx-hud-rgb),.1) 70%,rgba(var(--fx-hud-rgb),.32) 100%);
  border-bottom:1px solid rgba(var(--fx-hud-rgb),.35);animation:fx-hud-scan var(--fx-hud-scan,6s) cubic-bezier(.45,0,.55,1) infinite}
@keyframes fx-hud-spin{to{transform:rotate(360deg)}}
@keyframes fx-hud-blink{50%{opacity:.25}}
@keyframes fx-hud-scan{0%{transform:translateY(-100%);opacity:0}12%{opacity:.8}88%{opacity:.8}100%{transform:translateY(455%);opacity:0}}
.fx-scanlines{pointer-events:none;overflow:hidden}
.fx-scanlines::before{content:'';position:absolute;inset:0;opacity:var(--fx-scan-on,0);transition:opacity var(--dur-3,1.4s) ease;mix-blend-mode:var(--fx-scan-blend,normal);
  background:repeating-linear-gradient(180deg,rgba(var(--fx-scan-rgb),var(--fx-scan-a,.06)) 0 var(--fx-scan-line,2px),transparent var(--fx-scan-line,2px) var(--fx-scan-gap,4px))}
.fx-scanlines>i{position:absolute;left:0;right:0;top:0;height:28%;opacity:var(--fx-scan-on,0);transition:opacity var(--dur-3,1.4s) ease;
  background:linear-gradient(180deg,transparent,rgba(var(--fx-scan-hi-rgb),var(--fx-scan-band,.045)) 55%,transparent);
  animation:fx-scan-roll var(--fx-scan-period,9s) linear infinite;will-change:transform}
.fx-scanlines.fx-paused>i,.fx-paused .fx-hud-ring,.fx-paused .fx-hud-scan,.fx-paused .fx-hud-ro .dot{animation-play-state:paused}
@keyframes fx-scan-roll{from{transform:translateY(-100%)}to{transform:translateY(358%)}}
@media (prefers-reduced-motion:reduce){.fx-hud-ring,.fx-hud-scan,.fx-hud-ro .dot,.fx-scanlines>i{animation:none!important}.fx-scanlines>i,.fx-hud-scan{display:none}}`);

  // Tạm dừng hoạt hình CSS lặp khi slide bị ẩn (deck.js v2 có Deck.onHide); play() bật lại
  const D = () => (typeof Deck !== 'undefined' ? Deck : null);
  const hideHooks = new Set();
  let hideBound = false;
  function onHide(fn) {
    hideHooks.add(fn);
    if (!hideBound && D() && typeof D().onHide === 'function') { hideBound = true; D().onHide(() => hideHooks.forEach(f => f())); }
    return () => hideHooks.delete(fn);
  }

  /* =========================================================
     FX.hud — khung giao diện điều khiển quanh một vùng (vật thể chính, thẻ, cả sân khấu)
     opts: corners true · corner px độ dài góc (28) · stroke px (2) · pad px thụt vào (0) ·
           ticks "bottom" | "top,left" | [] (thước vạch; "" = tắt) · tickGap px (10) · tickInset px (14) ·
           label "CHỮ NHÃN" · labelAt tl|tr|bl|br (tl) ·
           readouts [{label, value, unit, fixed, jitter, at:"tl|tr|bl|br"|{x,y}, live}] — số dao động có seed ·
           rate ms đổi số (520) · locale (vi-VN) · crosshair false|true|{x,y,size} (x,y: 0–1 theo khung hoặc px) ·
           scan false|true (vạch quét dọc chậm) · color accent|accent-2|… (accent) · stagger ms (90)
     ========================================================= */
  FX.register('hud', (el, o, ctx) => {
    const sp = ctx.speed || 1, unpos = keepPos(el), seed = o.seed != null ? o.seed : 'hud' + (el.id || '');
    let r = ctx.rand;
    const len = num(o.corner, 28), sw = num(o.stroke, 2), pad = num(o.pad, 0), gap = num(o.tickGap, 10), tin = num(o.tickInset, 14);
    const ticks = (Array.isArray(o.ticks) ? o.ticks : String(o.ticks != null ? o.ticks : 'bottom').split(','))
      .map(s => s.trim()).filter(s => /^(top|bottom|left|right)$/.test(s));
    const locale = o.locale || 'vi-VN', rate = num(o.rate, 520 / sp);
    el.classList.add('fx-hud', 'fx-hud-pre');
    if (o.color) el.style.setProperty('--fx-hud-rgb', `var(--${String(o.color).replace(/^--/, '')}-rgb)`);
    let parts = [], ros = [], xh = null, anims = [], loop = null, size = '', unhide = () => {};

    function build() {
      parts.forEach(p => p.remove()); parts = []; ros = []; xh = null;
      const w = el.offsetWidth, h = el.offsetHeight; size = w + 'x' + h;
      const add = (cls, css) => { const e = div('fx-hud-part ' + cls, el); Object.assign(e.style, css); parts.push(e); return e; };
      // 1) khung góc (4 phần tử nhỏ, viền CSS) — bay vào từ phía ngoài
      if (o.corners !== false) {
        const B = `${sw}px`;
        [['tl', { left: pad + 'px', top: pad + 'px', borderLeftWidth: B, borderTopWidth: B }, [-1, -1]],
         ['tr', { right: pad + 'px', top: pad + 'px', borderRightWidth: B, borderTopWidth: B }, [1, -1]],
         ['br', { right: pad + 'px', bottom: pad + 'px', borderRightWidth: B, borderBottomWidth: B }, [1, 1]],
         ['bl', { left: pad + 'px', bottom: pad + 'px', borderLeftWidth: B, borderBottomWidth: B }, [-1, 1]]]
          .forEach(([k, css, dir]) => { const c = add('fx-hud-cn', css); c.style.setProperty('--len', len + 'px'); c._in = 'corner'; c._dir = dir; });
      }
      // 2) thước vạch (dải SVG mảnh dọc theo cạnh) — tự vẽ ra
      for (const side of ticks) {
        const horiz = side === 'top' || side === 'bottom', from = pad + len + gap, L = (horiz ? w : h) - 2 * from;
        if (L < 40) continue;
        const T = 12, css = horiz ? { left: from + 'px', width: L + 'px', height: T + 'px', [side]: pad + tin + 'px' }
                                  : { top: from + 'px', height: L + 'px', width: T + 'px', [side]: pad + tin + 'px' };
        const box = add('fx-hud-tk', css), s = svgEl('svg', { width: horiz ? L : T, height: horiz ? T : L }, box);
        let d = '';
        for (let i = 0, x = 0; x <= L + .01; i++, x = i * gap) {
          const m = i % 5 === 0 ? 10 : 5, p = x.toFixed(1);
          d += horiz ? (side === 'bottom' ? `M${p} ${T}V${T - m}` : `M${p} 0V${m}`) : (side === 'left' ? `M0 ${p}H${m}` : `M${T} ${p}H${T - m}`);
        }
        svgEl('path', { d, pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 0 }, s);
        box._in = 'ticks';
      }
      // 3) nhãn
      if (o.label) {
        const at = o.labelAt || 'tl', css = {};
        css[at[0] === 't' ? 'top' : 'bottom'] = pad - 14 + 'px';
        css[at[1] === 'l' ? 'left' : 'right'] = pad + len + 12 + 'px';
        const t = add('fx-hud-tag', css); t.append(document.createElement('b'), document.createTextNode(String(o.label))); t._in = 'tag';
      }
      // 4) số đọc "đang sống"
      const list = Array.isArray(o.readouts) ? o.readouts : [], slots = {}, totals = {};
      const atOf = (d, i) => d.at || ['tl', 'tr', 'bl', 'br'][i % 4];
      list.forEach((d, i) => { const a = atOf(d, i); if (typeof a === 'string') totals[a] = (totals[a] || 0) + 1; });
      list.forEach((d, i) => {
        const at = atOf(d, i), css = {};
        if (typeof at === 'object') { css.left = num(at.x, 0) + 'px'; css.top = num(at.y, 0) + 'px'; }
        else {
          // nhiều số cùng một góc: xếp đúng thứ tự trong danh sách, từ trên xuống (góc dưới: dòng cuối nằm sát mép)
          const k = slots[at] = (slots[at] || 0) + 1, off = pad + len * .55 + 10, dy = (at[0] === 't' ? k - 1 : totals[at] - k) * 24;
          css[at[0] === 't' ? 'top' : 'bottom'] = off + (ticks.includes(at[0] === 't' ? 'top' : 'bottom') ? 18 : 0) + dy + 'px';
          css[at[1] === 'l' ? 'left' : 'right'] = off + (ticks.includes(at[1] === 'l' ? 'left' : 'right') ? 18 : 0) + 'px';
          if (at[1] === 'r') css.flexDirection = 'row-reverse';
        }
        const ro = add('fx-hud-ro', css);
        if (d.live) ro.append(div('dot'));
        const k = document.createElement('span'); k.className = 'k'; k.textContent = d.label || '';
        const v = document.createElement('span'); v.className = 'v';
        const u = document.createElement('span'); u.className = 'u'; u.textContent = d.unit || '';
        if (at[1] === 'r' && typeof at !== 'object') ro.append(u, v, k); else ro.append(k, v, u);
        ro._in = 'ro';
        const isNum = typeof d.value === 'number', fixed = num(d.fixed, isNum && d.value % 1 ? 2 : 0);
        const fmt = new Intl.NumberFormat(locale, { minimumFractionDigits: fixed, maximumFractionDigits: fixed });
        ros.push({ v, base: d.value, isNum, fixed, jit: num(d.jitter, isNum ? Math.abs(d.value) * .002 || .01 : 0), fmt, walk: 0 });
      });
      // 5) tâm ngắm: phần tử nhỏ riêng; vòng ngoài xoay bằng CSS (chỉ transform → card đồ hoạ tự lo)
      if (o.crosshair) {
        const c = typeof o.crosshair === 'object' ? o.crosshair : {}, S = num(c.size, 120);
        const cx = num(c.x, .5), cy = num(c.y, .5), X = cx <= 1 ? cx * w : cx, Y = cy <= 1 ? cy * h : cy;
        xh = add('fx-hud-xh', { left: X - S / 2 + 'px', top: Y - S / 2 + 'px', width: S + 'px', height: S + 'px' });
        const R = S / 2, s = svgEl('svg', { viewBox: `0 0 ${S} ${S}` }, xh);
        svgEl('path', { class: 'ln', d: `M${R} 0V${R * .62}M${R} ${S}V${S - R * .62}M0 ${R}H${R * .62}M${S} ${R}H${S - R * .62}` }, s);
        svgEl('circle', { cx: R, cy: R, r: 2.2, style: 'fill:rgb(var(--fx-hud-rgb))' }, s);
        const ring = div('fx-hud-ring', xh), rs = svgEl('svg', { viewBox: `0 0 ${S} ${S}`, style: 'position:absolute;inset:0' }, ring);
        const rr = R * .72, circ = 2 * Math.PI * rr;
        svgEl('circle', { cx: R, cy: R, r: rr, 'stroke-dasharray': `${circ * .2} ${circ * .05}` }, rs);
        xh._in = 'xh';
      }
      if (o.scan) { const s = add('fx-hud-scan', {}); s._in = 'scan'; }
    }
    function setValues(rand) {                            // dao động quanh giá trị gốc (đi ngẫu nhiên có kéo về) — có seed nên ổn định
      for (const x of ros) {
        if (!x.isNum) { x.v.textContent = x.base == null ? '' : String(x.base); continue; }
        if (rand) x.walk = Math.max(-3, Math.min(3, x.walk * .7 + (r() - .5) * 2.2));
        x.v.textContent = x.fmt.format(+(x.base + x.walk * x.jit).toFixed(x.fixed) || 0);   // || 0: không hiện "-0,0" khi giá trị gốc là 0
      }
    }
    function scrambleValues() {                           // lúc mới hiện: chữ số chạy loạn rồi mới ổn định
      for (const x of ros) if (x.isNum) x.v.textContent = x.fmt.format(x.base).replace(/\d/g, () => String(r.int(0, 9)));
    }
    const halt = () => { anims.forEach(a => a.cancel()); anims = []; if (loop) loop.stop(); loop = null; };
    unhide = onHide(() => el.classList.add('fx-paused'));
    const inst = {
      play() {
        halt(); el.classList.remove('fx-paused'); r = FX.rand(seed); ros.forEach(x => { x.walk = 0; });   // gieo lại: lần chạy nào cũng giống nhau
        if (el.offsetWidth + 'x' + el.offsetHeight !== size) build();
        el.classList.remove('fx-hud-pre');
        if (FX.reduced) { setValues(false); return; }
        const E = easeOut(), stg = num(o.stagger, 90 / sp), T = (ms) => ms / sp;   // hằng số vào cảnh nhân theo --fx-speed
        let i = 0;
        for (const p of parts) {
          const d = T(i++ * stg);
          if (p._in === 'corner') {
            const [dx, dy] = p._dir;
            anims.push(p.animate([{ opacity: 0, transform: `translate(${dx * 22}px,${dy * 22}px)` }, { opacity: 1, transform: 'none' }],
              { duration: T(800), delay: d, easing: E, fill: 'backwards' }));
          } else if (p._in === 'ticks') {
            anims.push(p.querySelector('path').animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: T(1100), delay: d + T(200), easing: E, fill: 'backwards' }));
          } else if (p._in === 'tag') {
            anims.push(p.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: T(600), delay: d + T(250), easing: E, fill: 'backwards' }));
          } else if (p._in === 'xh') {
            anims.push(p.animate([{ opacity: 0, transform: 'scale(1.7) rotate(-30deg)' }, { opacity: 1, transform: 'none' }],
              { duration: T(900), delay: d + T(150), easing: FX.prop('--ease-pop') || E, fill: 'backwards' }));
          } else {
            anims.push(p.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: T(600), delay: d + T(300), easing: E, fill: 'backwards' }));
          }
        }
        scrambleValues();
        const settle = T(300 + parts.length * stg + 600);
        let next = 0;
        loop = FX.loop(t => {
          if (t < settle) { if (t >= next) { scrambleValues(); next = t + 70; } return; }
          if (t >= next) { setValues(next > 0 && t > settle + rate); next = t + rate * (.75 + r() * .5); }
        });
        if (!ros.length) { loop.stop(); loop = null; }
      },
      reset() { halt(); el.classList.add('fx-hud-pre'); },
      stop() {
        halt(); unhide(); parts.forEach(p => p.remove()); parts = [];
        el.classList.remove('fx-hud', 'fx-hud-pre', 'fx-paused'); el.style.removeProperty('--fx-hud-rgb'); unpos();
      }
    };
    build(); setValues(false);
    return inst;
  });

  /* =========================================================
     FX.scanlines — sọc quét rất nhẹ (chất màn hình kỹ thuật) + dải sáng trôi chậm
     opts: gap px chu kỳ sọc (4; máy chiếu: 6) · alpha (.06) · band độ sáng dải trôi (.045; 0 = tắt) ·
           period ms một lượt dải trôi (9000) · blend normal|overlay|multiply (normal)
     ========================================================= */
  FX.register('scanlines', (el, o, ctx) => {
    const unpos = keepPos(el), s = el.style, sp = ctx.speed || 1;   // chỉ dải sáng trôi theo --fx-speed
    const fg = FX.color('fg'), bg = FX.color('bg'), dark = lum(fg) < lum(bg) ? fg : bg, light = dark === fg ? bg : fg;
    const gapPx = Math.max(3, num(o.gap, 4));
    el.classList.add('fx-scanlines');
    const vars = { '--fx-scan-rgb': dark.join(','), '--fx-scan-hi-rgb': light.join(','), '--fx-scan-a': num(o.alpha, .06) * Math.min(1.5, ctx.density || 1),
      '--fx-scan-gap': gapPx + 'px', '--fx-scan-line': gapPx / 2 + 'px', '--fx-scan-band': num(o.band, .045),
      '--fx-scan-period': num(o.period, 9000 / sp) + 'ms', '--fx-scan-blend': o.blend || 'normal' };
    for (const k in vars) s.setProperty(k, vars[k]);
    const band = num(o.band, .045) > 0 ? document.createElement('i') : null;
    if (band) { band.setAttribute('aria-hidden', 'true'); el.append(band); }
    const unhide = onHide(() => el.classList.add('fx-paused'));
    return {
      play() { el.classList.remove('fx-paused'); s.setProperty('--fx-scan-on', 1); },
      reset() { s.setProperty('--fx-scan-on', 0); },
      stop() { unhide(); if (band) band.remove(); el.classList.remove('fx-scanlines', 'fx-paused'); for (const k in vars) s.removeProperty(k); s.removeProperty('--fx-scan-on'); unpos(); }
    };
  });

  /* =========================================================
     FX.glitch — tách màu + xé lát ngang chớp NGẮN trên tiêu đề (dùng 1 lần, đúng nhịp chuyển ý)
     Bộ lọc SVG áp tạm thời (≈0,3 giây) rồi gỡ → ngoài lúc chớp không tốn gì.
     opts: delay ms trước lần chớp đầu (1400) · repeat số lần (1; tối đa 3) · every ms giữa các lần (0 = chỉ theo repeat; tối thiểu 6000) ·
           strength px độ lệch màu (5) · slices true (xé lát ngang) · duration ms mỗi lần chớp (320) ·
           colors ["accent","accent-2"] (hai màu viền tách)
     Gọi tay: FX.get('#tieu-de','glitch').burst()
     ========================================================= */
  let defs = null, gid = 0;
  const defsSvg = () => {
    if (defs && defs.isConnected) return defs;
    defs = svgEl('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none' });
    document.body.append(defs); return defs;
  };
  FX.register('glitch', (el, o, ctx) => {
    const id = 'fx-glitch-' + (++gid), seed = o.seed != null ? o.seed : 'glitch' + (el.id || '');
    let r = ctx.rand;
    const [ca, cb] = (Array.isArray(o.colors) ? o.colors : ['accent', 'accent-2']).map(c => FX.color(c));
    const f = svgEl('filter', { id, x: '-12%', y: '-40%', width: '124%', height: '180%', 'color-interpolation-filters': 'sRGB' }, defsSvg());
    const turb = svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.00001 0.085', numOctaves: 1, seed: 1, result: 'n' }, f);
    svgEl('feColorMatrix', { in: 'n', type: 'matrix', values: '1 0 0 0 0  0 0 0 0 .5  0 0 0 0 0  0 0 0 0 1', result: 'n2' }, f);
    const ct = svgEl('feComponentTransfer', { in: 'n2', result: 'n3' }, f);
    svgEl('feFuncR', { type: 'discrete', tableValues: '.5 .5 .5 .22 .5 .5 .5 .78 .5 .5 .36 .5' }, ct);   // chỉ vài lát bị xé, còn lại đứng yên
    const disp = svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'n3', scale: 0, xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' }, f);
    const fringe = (c, k) => {
      svgEl('feFlood', { 'flood-color': `rgb(${c.join(',')})`, 'flood-opacity': .85, result: 'f' + k }, f);
      svgEl('feComposite', { in: 'f' + k, in2: 'd', operator: 'in', result: 'c' + k }, f);
      return svgEl('feOffset', { in: 'c' + k, dx: 0, dy: 0, result: 'o' + k }, f);
    };
    const offA = fringe(ca, 'a'), offB = fringe(cb, 'b');
    svgEl('feBlend', { in: 'oa', in2: 'ob', mode: 'screen', result: 'ab' }, f);
    const merge = svgEl('feMerge', {}, f); svgEl('feMergeNode', { in: 'ab' }, merge); svgEl('feMergeNode', { in: 'd' }, merge);

    // chớp luôn ngắn và dứt khoát → không nhân theo --fx-speed
    const S = num(o.strength, 5), dur = Math.max(120, num(o.duration, 320)), slices = o.slices !== false;
    // chặn tần suất gây khó chịu: lặp tối thiểu 6 giây/lần (tính SAU khi cộng ngẫu nhiên ±25%), chớp liền nhau tối đa 3 lần
    const EVERY_MIN = 6000, every = num(o.every, 0) > 0 ? Math.max(EVERY_MIN, num(o.every, 0)) : 0, repeat = Math.min(3, Math.max(1, num(o.repeat, 1)));
    let loop = null, anim = null, count = 0, nextAt = Infinity, burstAt = -1, frameNo = -1;
    function setFrame(k) {                               // một "khung nhiễu": lệch màu + xé lát (hết lần chớp → về 0)
      const on = k >= 0, a = on ? r.range(-S, S) : 0;
      offA.setAttribute('dx', a.toFixed(1)); offB.setAttribute('dx', (on ? -a * r.range(.6, 1) : 0).toFixed(1));
      offA.setAttribute('dy', on && r() < .3 ? r.range(-1, 1).toFixed(1) : 0);
      disp.setAttribute('scale', on && slices ? r.range(-S * 2.2, S * 2.2).toFixed(1) : 0);
      if (on) turb.setAttribute('seed', r.int(1, 999));
    }
    function begin() {                                   // áp bộ lọc lên phần tử (giữ nguyên filter sẵn có, vd bóng tiêu đề)
      if (anim) anim.cancel();
      const base = getComputedStyle(el).filter, v = `url(#${id})${base && base !== 'none' ? ' ' + base : ''}`;
      anim = el.animate([{ filter: v }, { filter: v }], { duration: dur });
      anim.finished.then(() => { anim = null; }, () => {});
    }
    const end = () => { if (anim) anim.cancel(); anim = null; setFrame(-1); };
    const halt = () => { if (loop) loop.stop(); loop = null; end(); burstAt = -1; };
    const inst = {
      burst() {                                          // chớp một lần ngay bây giờ (vd trong Deck.onStep)
        if (FX.reduced || anim) return;                  // đang chớp dở → bỏ qua (gọi dồn không thành chớp liên hồi)
        begin(); let k = 0; const step = dur / 7;
        const tick = () => { if (!anim) return end(); setFrame(k < 6 ? k : -1); if (++k <= 7) setTimeout(tick, step); };
        tick();
      },
      play() {
        halt(); if (FX.reduced) return;                  // giảm chuyển động: không bao giờ chớp
        r = FX.rand(seed); count = 0; nextAt = num(o.delay, 1400);
        loop = FX.loop(t => {
          if (burstAt < 0) {
            if (t < nextAt) return;
            burstAt = t; frameNo = -1; begin();
          }
          const k = Math.floor((t - burstAt) / (dur / 7));
          if (k !== frameNo) { frameNo = k; setFrame(k < 6 ? k : -1); }
          if (t - burstAt >= dur) {
            end(); burstAt = -1; count++;
            if (every) nextAt = t + Math.max(EVERY_MIN, every * r.range(.75, 1.25));
            else if (count < repeat) nextAt = t + r.range(260, 900);
            else { loop.stop(); loop = null; }
          }
        });
      },
      reset: halt,
      stop() { halt(); f.remove(); }
    };
    return inst;
  });
})();
