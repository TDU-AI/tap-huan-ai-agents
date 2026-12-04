/* =========================================================
   tilt.js — CHIỀU SÂU 3D cho thẻ/khung (skill slide-making v2)
   FX.tilt  — thẻ nghiêng 3D theo chuột (toạ độ sân khấu) + ánh phản chiếu + trôi nhẹ khi rảnh
              + lớp con nổi theo chiều sâu (data-depth="24" = cao 24px trên mặt thẻ)
   FX.stack — chồng thẻ xếp lớp theo chiều sâu, mỗi nhịp bấm lật sang thẻ sau
   Nạp SAU fx-core.js. Không cần GSAP. Hướng dẫn: references/motion/tilt.md
   Độ nghiêng được CỘNG thêm (WAAPI composite:'add') lên transform sẵn có của phần tử
   → không phá animation vào cảnh (.anim, .device), data-parallax hay transform riêng của slide.
   ========================================================= */
(() => {
  'use strict';
  if (!window.FX || !FX.register) { console.warn('[FX] tilt.js cần deck/fx/fx-core.js nạp trước'); return; }

  const D = () => (typeof Deck !== 'undefined' ? Deck : null);
  const stageEl = () => (D() && D().stage) || document.getElementById('stage') || document.body;
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) ? d : +v);
  const canAdd = typeof KeyframeEffect !== 'undefined' && 'composite' in KeyframeEffect.prototype;
  const make = (tag, cls) => { const e = document.createElement(tag); e.className = cls; e.setAttribute('aria-hidden', 'true'); return e; };

  FX.css('tilt', `
.fx-tilt-glare{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:20;border-radius:inherit}
.fx-tilt-glare i{position:absolute;left:-50%;top:-50%;width:200%;height:200%;will-change:transform,opacity;mix-blend-mode:var(--fx-glare-blend,screen);
  background:radial-gradient(circle at 50% 50%,rgba(var(--fx-glare-rgb,255,255,255),var(--fx-glare-a,.2)) 0%,rgba(var(--fx-glare-rgb,255,255,255),0) 38%)}
.fx-stack{perspective:var(--fx-stack-persp,1600px)}
.fx-stack>.fx-stack-card{position:absolute;inset:0;margin:0;transform-origin:50% 60%;backface-visibility:hidden}
.fx-stack-dim{position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:30;opacity:0;background:rgb(var(--bg-rgb))}
.fx-stack-card>:not(.fx-stack-dim){transition:opacity var(--fx-stack-dur,.8s) ease}
.fx-stack-card:not(.is-front)>:not(.fx-stack-dim){opacity:var(--fx-stack-peek,.15)}`);

  // Lớp transform cộng dồn: một animation WAAPI đứng yên, đổi keyframe mỗi khung (rẻ, không đụng style của slide)
  function layer(el) {
    let a = null, last = '';
    return {
      set(v) {
        if (v === last) return; last = v;
        if (!canAdd) { el.style.transform = v; return; }   // trình duyệt cũ: ghi thẳng (mất transform gốc nếu có)
        const kf = [{ transform: v }, { transform: v }];
        // animation chỉ là "chỗ giữ" transform (2 keyframe như nhau) → tạm dừng ngay: không bị tính là "còn đang chạy"
        // (qa_gate G10, document.getAnimations()); đổi keyframe khi đang dừng vẫn có hiệu lực ngay
        if (a) a.effect.setKeyframes(kf); else { a = el.animate(kf, { duration: 1e9, composite: 'add', fill: 'both' }); a.pause(); }
      },
      clear() { if (a) a.cancel(); a = null; last = ''; if (!canAdd) el.style.transform = ''; }
    };
  }
  // Vị trí bố cục của phần tử trong sân khấu 1920×1080 (cộng offsetLeft/Top → không bị transform/co giãn làm lệch)
  function stageBox(el) {
    const st = stageEl(); let x = 0, y = 0, n = el;
    while (n && n !== st && n !== document.body) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }
  const alphaOf = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return c && c !== 'transparent' ? 1 : 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const isVisual = e => {
    const cs = getComputedStyle(e);
    return cs.backgroundImage !== 'none' || alphaOf(cs.backgroundColor) > .05 || (cs.backdropFilter && cs.backdropFilter !== 'none') || parseFloat(cs.borderTopWidth) > 0;
  };
  const lum = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
  const keepPos = el => { if (getComputedStyle(el).position !== 'static') return () => {}; el.style.position = 'relative'; return () => el.style.removeProperty('position'); };

  // ---------- Con trỏ chuột dùng chung (một bộ lắng nghe cho mọi thẻ) ----------
  const ptr = { x: 0, y: 0, on: false };
  let SR = null;                                         // khung sân khấu trên màn hình (đo lại khi đổi cỡ cửa sổ)
  const stageRect = () => { if (!SR) { const st = stageEl(), r = st.getBoundingClientRect(); SR = { l: r.left, t: r.top, s: r.width / (st.offsetWidth || 1920) || 1 }; } return SR; };
  let listening = false;
  function listen() {
    if (listening) return; listening = true;
    addEventListener('resize', () => { SR = null; });
    addEventListener('pointermove', e => { const r = stageRect(); ptr.x = (e.clientX - r.l) / r.s; ptr.y = (e.clientY - r.t) / r.s; ptr.on = true; }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { ptr.on = false; });
    addEventListener('blur', () => { ptr.on = false; });
  }

  /* =========================================================
     FX.tilt — thẻ nghiêng theo chuột + ánh phản chiếu + trôi nhẹ
     opts: max độ nghiêng tối đa (8) · perspective px (1200) · scale khi rê chuột vào (1.015) ·
           glare độ sáng ánh phản chiếu 0–1 (.2; 0 = tắt) · glareOn "selector" (mặc định tự tìm mặt thẻ) · blend screen|soft-light|overlay ·
           idle độ trôi khi rảnh (1; 0 = đứng yên) · intro độ nghiêng lúc vào rồi tự cân lại (0) ·
           range card|stage (card: chỉ khi chuột ở gần thẻ; stage: cả sân khấu điều khiển) · reach px vùng bắt chuột quanh thẻ (60) ·
           pointer false = KHÔNG theo chuột, chỉ trôi theo thời gian (hầu hết style.md cấm nghiêng theo chuột: người nói rê chuột
           qua thẻ là thẻ giật) · beat độ nghiêng thêm mỗi lần bấm nhịp rồi tự cân lại (0 = tắt; 2–3 là vừa)
     Lớp con nổi: <div data-depth="30"> trong thẻ → trượt ngược chiều nghiêng như đang nổi cao 30px.
     ========================================================= */
  FX.register('tilt', (el, o, ctx) => {
    const pointer = o.pointer !== false && o.pointer !== 'false' && o.pointer !== 0;
    if (pointer) listen();
    const max = num(o.max, 8), persp = num(o.perspective, 1200), lift = num(o.scale, 1.015), reach = num(o.reach, 60);
    const idle = num(o.idle, 1), intro = num(o.intro, 0), glareA = num(o.glare, .2), sp = ctx.speed || 1, beat = num(o.beat, 0);
    const range = o.range === 'stage' ? 'stage' : 'card', ph = ctx.rand() * 6.283;
    // Nhịp bấm → "gật" nhẹ theo chiều bấm rồi tự cân lại (thay cho nghiêng theo chuột)
    let alive = true, tNow = 0, kickT = -1e9, kickDir = 1;
    if (beat && ctx.deck && typeof ctx.deck.onStep === 'function')
      ctx.deck.onStep((n, dir) => { if (alive && dir) { kickT = tNow; kickDir = dir; } });
    const tf = layer(el);
    const depth = [...el.querySelectorAll('[data-depth]')].map(d => ({ z: parseFloat(d.dataset.depth) || 0, L: layer(d) }));
    // ánh phản chiếu: đặt trong mặt thẻ thật (phần tử có nền/viền/kính mờ đầu tiên), bo góc theo thẻ
    let glare = null, gi = null, unpos = () => {};
    if (glareA > 0) {
      let host = o.glareOn ? el.querySelector(o.glareOn) : null;
      if (!host && isVisual(el)) host = el;
      if (!host) {
        const W = el.offsetWidth * .6, H = el.offsetHeight * .6;
        let lvl = [...el.children];
        for (let d = 0; d < 4 && !host && lvl.length; d++) {
          host = lvl.find(c => c.offsetWidth >= W && c.offsetHeight >= H && isVisual(c)) || null;
          lvl = lvl.flatMap(c => [...c.children]);
        }
      }
      host = host || el;
      unpos = keepPos(host);
      glare = make('span', 'fx-tilt-glare'); gi = document.createElement('i'); glare.append(gi);
      glare.style.borderRadius = getComputedStyle(host).borderRadius;
      const fg = FX.color('fg'), bg = FX.color('bg'), light = lum(fg) >= lum(bg) ? fg : bg;   // ánh sáng luôn là màu sáng hơn của phong cách
      glare.style.setProperty('--fx-glare-rgb', light.join(','));
      glare.style.setProperty('--fx-glare-a', glareA);
      if (o.blend) glare.style.setProperty('--fx-glare-blend', o.blend);
      host.append(glare);
    }
    let rx = 0, ry = 0, sc = 1, ga = .5, gx = -.35, gy = -.45, box = null, loop = null, cw = 960, ch = 540;
    function apply() {
      tf.set(`perspective(${persp}px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) scale(${sc.toFixed(4)})`);
      for (const d of depth) d.L.set(`translate3d(${(Math.sin(ry * RAD) * d.z).toFixed(2)}px,${(-Math.sin(rx * RAD) * d.z).toFixed(2)}px,0)`);
      if (gi) { gi.style.transform = `translate(${(gx * 25).toFixed(2)}%,${(gy * 25).toFixed(2)}%)`; gi.style.opacity = ga.toFixed(3); }
    }
    function frame(t, dt) {
      tNow = t;
      let tx = 0, ty = 0, ts = 1, tgx, tgy, tga = .55, eng = false;
      if (pointer && ptr.on && box) {
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        let nx, ny;
        if (range === 'stage') { nx = (ptr.x - cw) / cw; ny = (ptr.y - ch) / ch; eng = true; }   // tâm sân khấu (cả khổ data-stage)
        else { nx = (ptr.x - cx) / (box.w / 2); ny = (ptr.y - cy) / (box.h / 2); eng = Math.abs(ptr.x - cx) <= box.w / 2 + reach && Math.abs(ptr.y - cy) <= box.h / 2 + reach; }
        if (eng) { nx = clamp(nx, -1, 1); ny = clamp(ny, -1, 1); ty = nx * max; tx = -ny * max; ts = lift; tgx = nx; tgy = ny; tga = 1; }
      }
      if (!eng) {                                        // rảnh: trôi chậm theo đường cong Lissajous (không lặp đều, không gây buồn ngủ)
        const s = t * .001 * sp;
        tx = Math.sin(s * .53 + ph) * max * .2 * idle; ty = Math.cos(s * .37 + ph * 1.7) * max * .28 * idle;
        if (beat) { const e = Math.exp(-Math.max(0, t - kickT) / 900); ty += kickDir * beat * e; tx -= beat * .35 * e; }   // nhịp bấm: gật rồi lắng
        tgx = -.35 + ty / max * .8; tgy = -.45 - tx / max * .8;
      }
      const k = 1 - Math.exp(-dt / (eng ? 110 : 520));   // mượt theo thời gian thực (không phụ thuộc tốc độ khung hình)
      rx += (tx - rx) * k; ry += (ty - ry) * k; sc += (ts - sc) * k;
      gx += (tgx - gx) * k; gy += (tgy - gy) * k; ga += (tga - ga) * k;
      apply();
    }
    const halt = () => { if (loop) loop.stop(); loop = null; };
    return {
      play() {
        halt(); SR = null; box = stageBox(el); cw = (stageEl().offsetWidth || 1920) / 2; ch = (stageEl().offsetHeight || 1080) / 2;
        if (FX.reduced) { rx = ry = 0; sc = 1; ga = .55; gx = -.35; gy = -.45; apply(); return; }   // tĩnh: chỉ giữ ánh phản chiếu nhẹ góc trên
        rx = intro * max * .55; ry = -intro * max * .8; apply();
        loop = FX.loop(frame);
      },
      reset() { halt(); rx = ry = 0; sc = 1; kickT = -1e9; apply(); },
      stop() { alive = false; halt(); tf.clear(); depth.forEach(d => d.L.clear()); if (glare) glare.remove(); unpos(); }
    };
  });

  /* =========================================================
     FX.stack — chồng thẻ theo chiều sâu; mỗi nhịp bấm đưa thẻ sau lên trước
     Thẻ = con trực tiếp của phần tử (hoặc opts.cards "selector"). Phần tử phải có kích thước (width/height trong CSS slide).
     Gắn nhịp: thẻ thứ 2, 3… có data-step="k" → tới nhịp k thì thẻ đó lên trước (deck.js đếm được số nhịp).
     opts: layout cascade|deck|fan (cascade) · dx dy dz px, ry rz độ (lệch mỗi tầng, ghi đè layout) · visible số tầng thấy được (3) ·
           dim độ phủ mờ tầng đầu (.5; tầng sau cộng dồn) · peek độ hiện nội dung thẻ phía sau (.15) · exit lift|left|up (lift: nhấc về phía người xem rồi tan) · perspective px (1600) ·
           from nhịp bắt đầu lật khi thẻ không có data-step (0 = không theo nhịp) · auto ms tự lật vòng (0 = tắt) ·
           stagger ms lúc xoè vào (120) · duration ms
     ========================================================= */
  const LAYOUTS = {
    cascade: { dx: 44, dy: -34, dz: 90, ry: -4, rz: 0 },
    deck: { dx: 0, dy: -30, dz: 80, ry: 0, rz: 0 },
    fan: { dx: 34, dy: -6, dz: 40, ry: 0, rz: 4 }
  };
  const EXIT = { lift: (L) => `translate3d(${-L.dx * .4}px,-70px,${L.dz * 1.8}px) rotateX(10deg)`, left: () => 'translate3d(-115%,0,0) rotateY(18deg)',
    up: () => 'translate3d(0,-115%,0) rotateX(-12deg)' };
  FX.register('stack', (el, o, ctx) => {
    const cards = [...(o.cards ? el.querySelectorAll(o.cards) : el.children)].filter(c => !c.classList.contains('fx-sr'));
    const N = cards.length, base = LAYOUTS[o.layout] || LAYOUTS.cascade, sp = ctx.speed || 1;
    const L = { dx: num(o.dx, base.dx), dy: num(o.dy, base.dy), dz: num(o.dz, base.dz), ry: num(o.ry, base.ry), rz: num(o.rz, base.rz) };
    const vis = Math.max(1, num(o.visible, 3)), dimA = num(o.dim, .5), exit = EXIT[o.exit] || EXIT.lift;
    const dur = num(o.duration, FX.ms('--dur-2', 800) * 1.1), stg = num(o.stagger, 120 / sp), ease = FX.prop('--ease-out') || 'cubic-bezier(.16,1,.3,1)';
    const unpos = keepPos(el), cycle = num(o.auto, 0) > 0;
    if (!el.offsetHeight) console.warn('[FX] stack: phần tử chưa có chiều cao — đặt width/height trong CSS slide', el);
    el.classList.add('fx-stack');
    if (o.perspective) el.style.setProperty('--fx-stack-persp', num(o.perspective, 1600) + 'px');
    el.style.setProperty('--fx-stack-dur', dur + 'ms');
    if (o.peek != null) el.style.setProperty('--fx-stack-peek', num(o.peek, .15));   // chữ của thẻ phía sau mờ đi → không lộ qua thẻ kính phía trước
    const dims = cards.map(c => { c.classList.add('fx-stack-card'); const d = make('i', 'fx-stack-dim'); c.append(d); return d; });
    const stepOf = cards.map(c => parseInt(c.dataset.step, 10) || 0), byStep = stepOf.some(Boolean);
    let active = 0, alive = true, playing = false, loop = null;

    function pose(rel) {                                 // trạng thái của thẻ cách thẻ đầu `rel` tầng
      if (rel < 0) return { t: exit(L), o: 0, d: 0, z: N + 1 };
      const k = Math.min(rel, vis);
      return { t: `translate3d(${k * L.dx}px,${k * L.dy}px,${-k * L.dz}px) rotateY(${k * L.ry}deg) rotateZ(${k * L.rz}deg)`,
        o: rel >= vis ? 0 : 1, d: Math.min(.88, 1 - Math.pow(1 - dimA, k)), z: N - rel };   // tối dần theo tầng; đủ đậm để chữ thẻ sau không lộ qua thẻ kính
    }
    function apply(instant, delays) {
      cards.forEach((c, j) => {
        const rel = cycle ? (j - active + N) % N : j - active, p = pose(rel), s = c.style;
        const tr = instant || FX.reduced ? 'none' : `transform ${dur}ms ${ease},opacity ${dur * .8}ms ${ease}`;
        s.transition = tr; s.transitionDelay = delays ? delays[j] + 'ms' : '0ms';
        s.transform = p.t; s.opacity = p.o; s.zIndex = p.z;
        dims[j].style.transition = instant || FX.reduced ? 'none' : `opacity ${dur}ms ${ease}`;
        dims[j].style.transitionDelay = s.transitionDelay; dims[j].style.opacity = p.d;
        c.classList.toggle('is-front', rel === 0);
      });
      el.style.setProperty('--fx-stack-i', active);
    }
    function activeFor(n) {
      if (byStep) { let a = 0; stepOf.forEach((k, j) => { if (k && k <= n) a = Math.max(a, j); }); return a; }
      const f = num(o.from, 0); return f ? clamp(n - f + 1, 0, N - 1) : active;
    }
    const curStep = () => (D() && D().step) || 0;
    function go(i, instant) { active = cycle ? ((i % N) + N) % N : clamp(i, 0, N - 1); apply(instant); }
    if (D() && typeof D().onStep === 'function' && (byStep || num(o.from, 0)))
      D().onStep((n, dir) => { if (alive && playing && dir) go(activeFor(n)); });   // dir 0 (slide chạy lại) do play() lo; deck.js cũ → bỏ qua
    function hidden() {                                  // trạng thái trước khi vào: gom lại, chìm xuống
      cards.forEach((c, j) => {
        const s = c.style; s.transition = 'none'; s.transitionDelay = '0ms';
        s.transform = `translate3d(0,46px,${-L.dz * 1.5}px)`; s.opacity = 0; s.zIndex = N - j; dims[j].style.opacity = 0;
      });
    }
    const inst = {
      cards, get index() { return active; },
      play() {
        if (loop) loop.stop(); loop = null; playing = true;
        active = byStep || num(o.from, 0) ? activeFor(curStep()) : 0;
        if (FX.reduced) { apply(true); return; }
        hidden(); void el.offsetWidth;
        const delays = cards.map((c, j) => { const rel = cycle ? (j - active + N) % N : j - active; return Math.max(0, rel) * stg; });
        apply(false, delays);
        if (cycle) {
          let next = num(o.auto, 0) + dur;
          loop = FX.loop(t => { if (t >= next) { next = t + num(o.auto, 0); go(active + 1); } });
        }
      },
      reset() { if (loop) loop.stop(); loop = null; playing = false; hidden(); },
      next() { go(active + 1); }, prev() { go(active - 1); }, go(i) { go(i); },
      stop() {
        alive = false; playing = false; if (loop) loop.stop(); loop = null;
        dims.forEach(d => d.remove());
        cards.forEach(c => { c.classList.remove('fx-stack-card', 'is-front'); ['transition', 'transition-delay', 'transform', 'opacity', 'z-index'].forEach(p => c.style.removeProperty(p)); });
        el.classList.remove('fx-stack'); ['--fx-stack-i', '--fx-stack-persp', '--fx-stack-dur', '--fx-stack-peek'].forEach(p => el.style.removeProperty(p)); unpos();
      }
    };
    hidden();
    return inst;
  });
})();
