/* =========================================================
   particles.js — HẠT SÁNG trên nền ảnh AI (skill slide-making v2)
   FX.particles(el, {mode, …}) — 5 kiểu:
     field         bụi sáng / bầu trời sao có chiều sâu (gần to, mờ như bokeh · xa nhỏ, lấp lánh)
     constellation chấm nối dây khi lại gần, nghiêng nhẹ theo chuột (mạng lưới, AI, kết nối)
     stream        dòng hạt có vệt sáng chảy theo đường cong (năng lượng, dữ liệu, chuyển đổi)
     orbit         hạt quay trên các vành elip nghiêng quanh một tâm (lõi sản phẩm, hệ sinh thái)
     rise          bokeh / tàn lửa bốc lên chậm (cảm xúc ấm, lễ kỷ niệm, vàng lá)
   Cần deck/fx/fx-core.js nạp trước. Hướng dẫn đủ tùy chọn: references/motion/particles.md
   Vị trí hạt là HÀM CỦA THỜI GIAN (không cộng dồn) → cùng seed + cùng giây = cùng hình (ảnh chụp ổn định).
   ========================================================= */
(() => {
  'use strict';
  const FX = window.FX;
  if (!FX || !FX.register) { console.warn('[FX] particles.js: cần nạp deck/fx/fx-core.js trước'); return; }

  // Canvas hiện dần khi slide chạy (cùng nhịp nền ảnh); --fx-o = độ đậm cả lớp
  FX.css('particles', `
.fx-pt{opacity:0;transition:opacity var(--dur-3,1.4s) ease}
.fx-pt.on{opacity:var(--fx-o,1)}
@media (prefers-reduced-motion:reduce){.fx-pt{transition:none}}`);

  // ---------- Tiện ích ----------
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mod = (a, n) => ((a % n) + n) % n;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const isLight = () => lum(FX.color('bg')) > 0.5;
  const colorList = v => (Array.isArray(v) && typeof v[0] !== 'number' ? v : [v]);
  const gauss = r => (r() + r() + r() - 1.5) / 1.5;                       // ≈ chuẩn, trong [−1, 1]
  const hash = (i, j) => {                                                // số giả ngẫu nhiên cố định theo (i, j)
    let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(j + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  };

  // Mặt nạ chừa vùng chữ: hiệu ứng nhạt dần về phía chữ (giống data-fx-avoid nhưng mềm hơn)
  const FADES = {
    left: 'linear-gradient(90deg,transparent 0,transparent 30%,rgba(0,0,0,.45) 48%,#000 68%)',
    right: 'linear-gradient(270deg,transparent 0,transparent 30%,rgba(0,0,0,.45) 48%,#000 68%)',
    top: 'linear-gradient(180deg,transparent 0,transparent 20%,rgba(0,0,0,.5) 40%,#000 62%)',
    bottom: 'linear-gradient(0deg,transparent 0,transparent 20%,rgba(0,0,0,.5) 40%,#000 62%)',
    center: 'radial-gradient(ellipse 50% 46% at 50% 50%,transparent 38%,rgba(0,0,0,.5) 68%,#000 100%)',
    edges: 'radial-gradient(ellipse 60% 58% at 50% 50%,#000 42%,rgba(0,0,0,.5) 72%,transparent 100%)'
  };
  const setMask = (node, f) => {
    const m = !f || f === 'none' ? '' : FADES[f] || (/gradient\(/.test(f) ? f : '');
    if (f && f !== 'none' && !m) console.warn('[FX] fade không hợp lệ:', f, '→ dùng left|right|top|bottom|center|edges|none');
    node.style.webkitMaskImage = node.style.maskImage = m;
  };

  // Con trỏ chuột chung (−1…1) tính theo SÂN KHẤU, không theo cửa sổ → màn rộng/dọc có viền đen thì mép sân khấu vẫn là ±1.
  // Khung sân khấu đo lại sau mỗi lần đổi cỡ cửa sổ (không đo trong vòng lặp vẽ).
  const ptr = { x: 0, y: 0 };
  let ptrBox = null;
  addEventListener('resize', () => { ptrBox = null; });
  addEventListener('pointermove', e => {
    if (!ptrBox) {
      const s = typeof Deck !== 'undefined' && Deck.stage;
      ptrBox = s ? s.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    }
    ptr.x = clamp((e.clientX - ptrBox.left) / (ptrBox.width || 1) * 2 - 1, -1, 1);
    ptr.y = clamp((e.clientY - ptrBox.top) / (ptrBox.height || 1) * 2 - 1, -1, 1);
  }, { passive: true });

  // R / bộ trình chiếu vào lại slide: lõi gọi reset() NGAY trong lúc Deck chạy lại → tắt tức thì (chữ cũng về nhịp 0 tức thì).
  // Chỉ khi lùi nhịp (←) mới mờ dần. Đăng ký lúc nạp file → luôn chạy TRƯỚC móc onPlay của lõi (lõi móc khi FX.bind/FX.auto)
  let replaying = false;
  if (typeof Deck !== 'undefined' && Deck.onPlay) Deck.onPlay(() => { replaying = true; Promise.resolve().then(() => { replaying = false; }); });

  // Kiểm tùy chọn: số sai kiểu ("nhiều", null…) / cặp [x,y] sai → báo một lần và dùng mặc định (không vẽ ra NaN âm thầm)
  const PAIRS = ['vp', 'center', 'drift'];
  function tidy(D, def) {
    for (const k in def) {
      const d = def[k], v = D[k];
      if (v === d || d == null) continue;
      let ok;
      if (typeof d === 'number') {
        ok = typeof v === 'string' && v.trim() !== '' ? +v : v;
        if (typeof ok !== 'number' || !Number.isFinite(ok)) ok = undefined;
      } else if (PAIRS.includes(k)) {
        if (k === 'drift' && typeof v === 'number' && Number.isFinite(v)) ok = [v, 0];   // một số = chỉ trôi ngang
        else if (Array.isArray(v) && v.length > 1 && Number.isFinite(+v[0]) && Number.isFinite(+v[1])) ok = [+v[0], +v[1]];
      } else continue;
      if (ok === undefined) { console.warn(`[FX] particles: "${k}" không hợp lệ:`, v, '→ dùng mặc định', d); D[k] = d; } else D[k] = ok;
    }
  }

  // ---------- Sprite: chấm sáng vẽ sẵn MỘT lần, mỗi khung chỉ drawImage ----------
  const sprites = new Map();
  function sprite(rgb, kind, halo) {
    const key = rgb.join() + kind + halo.toFixed(2);
    let s = sprites.get(key); if (s) return s;
    const W = kind === 'streak' ? 128 : 64, H = kind === 'streak' ? 24 : 64;
    s = document.createElement('canvas'); s.width = W; s.height = H;
    const g = s.getContext('2d'), col = a => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${clamp(a, 0, 1).toFixed(3)})`;
    if (kind === 'streak') {                                // vệt sao chổi: đầu sáng bên phải, đuôi nhạt dần
      const lg = g.createLinearGradient(0, 0, W, 0);
      [[0, 0], [.5, .14], [.84, .62], [.93, 1], [1, 0]].forEach(([o, a]) => lg.addColorStop(o, col(a)));
      g.fillStyle = lg; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'destination-in';       // vuốt mỏng hai mép trên/dưới
      const vg = g.createLinearGradient(0, 0, 0, H);
      [[0, 0], [.32, .35], [.5, 1], [.68, .35], [1, 0]].forEach(([o, a]) => vg.addColorStop(o, `rgba(0,0,0,${a})`));
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
    } else {
      const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      // ít quầng (--glow thấp: phong cách phẳng/giấy) → lõi to hơn thành "chấm gọn" — không thì hạt chỉ còn 1–2 px, mất hút.
      // --glow ≥ .35 (halo ≥ 1): giữ nguyên hình cũ
      const k = 1 - Math.min(1, halo);
      const stops = kind === 'bokeh'                      // đĩa mờ ống kính: viền sáng hơn tâm một chút
        ? [[0, .46], [.6, .44], [.82, .34], [.93, .14], [1, 0]]
        : [[0, 1], [.08 + .1 * k, .92 + .03 * k], [.16 + .12 * k, .58 + .27 * k], [.28 + .08 * k, .08 + .26 * halo], [.5, .02 + .09 * halo], [1, 0]];   // lõi + quầng (theo --glow)
      stops.forEach(([o, a]) => rg.addColorStop(o, col(a)));
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    }
    sprites.set(key, s); return s;
  }

  // ---------- Đường cong cho mode "stream" (toạ độ % của lớp) ----------
  const PATHS = {
    sweep: [[[-6, 86], [22, 75], [48, 60], [72, 42], [106, 22]]],
    wave: [[[-6, 60], [18, 50], [40, 61], [62, 48], [84, 57], [106, 46]]],
    converge: [[[-6, 18], [28, 28], [56, 44], [74, 50]], [[-6, 52], [30, 50], [56, 51], [74, 50]], [[-6, 86], [28, 74], [56, 58], [74, 50]]],
    diverge: [[[26, 50], [46, 44], [76, 26], [106, 14]], [[26, 50], [50, 50], [78, 52], [106, 50]], [[26, 50], [46, 57], [76, 74], [106, 88]]]
  };
  // Catmull-Rom qua các điểm → chia lại thành N mẫu cách đều theo chiều dài
  function samplePath(pts, N) {
    const dense = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      for (let k = 0; k < 24; k++) {
        const t = k / 24, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    dense.push(pts[pts.length - 1]);
    const acc = [0];
    for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const L = acc[acc.length - 1] || 1, X = new Float32Array(N), Y = new Float32Array(N), TX = new Float32Array(N), TY = new Float32Array(N);
    for (let n = 0, j = 0; n < N; n++) {
      const d = n / (N - 1) * L;
      while (j < acc.length - 2 && acc[j + 1] < d) j++;
      const u = (d - acc[j]) / ((acc[j + 1] - acc[j]) || 1), a = dense[j], b = dense[j + 1];
      X[n] = a[0] + (b[0] - a[0]) * u; Y[n] = a[1] + (b[1] - a[1]) * u;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; TX[n] = (b[0] - a[0]) / l; TY[n] = (b[1] - a[1]) / l;
    }
    return { X, Y, TX, TY, L, N };
  }

  // ---------- Các kiểu hạt: def (mặc định) · build (tạo hạt) · draw (vẽ 1 khung theo giây s) ----------
  const MODES = {
    // Bụi sáng 3D: z nhỏ = gần (to, mờ như bokeh, trôi nhanh) · z lớn = xa (nhỏ, lấp lánh)
    field: {
      max: 500,                                          // trần số hạt: giữ JS ≤ ~2,5 ms/khung (đo DPR 1.5)
      def: L => ({ count: 140, size: 2.2, depth: .8, drift: [-6, -2.5], forward: 0, vp: [50, 46], parallax: 10, twinkle: .45,
        color: L ? ['fg', 'fg', 'accent'] : ['fg', 'accent-hi', 'fg'] }),
      build(st) {
        const { c, D, r } = st, zMin = st.zMin = clamp(1 - D.depth, .12, .9);
        const vx = c.w * D.vp[0] / 100, vy = c.h * D.vp[1] / 100;
        st.parts = Array.from({ length: st.n }, () => {
          const z = zMin + (1 - zMin) * Math.pow(r(), .8), x = r() * c.w, y = r() * c.h;
          return { x, y, z, qx: vx + (x - vx) * z, qy: vy + (y - vy) * z, ci: st.pick(), a: .55 + .45 * r(),
            ph: r() * TAU, tw: .25 + r() * 1.1, wp: r() * TAU, wf: .03 + r() * .07 };
        });
      },
      draw(st, s) {
        const { c, D, parts, zMin } = st, g = c.ctx, W = c.w, H = c.h, m = 60, span = 1 - zMin;
        const vx = W * D.vp[0] / 100, vy = H * D.vp[1] / 100;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          let z = p.z, x, y, env = 1;
          if (D.forward > 0) {                               // bay về phía người xem (kiểu bầu trời sao)
            const zz = p.z - zMin - D.forward * s, cyc = Math.floor(zz / span);
            z = zMin + zz - cyc * span;
            const qx = cyc ? (hash(i, cyc) * 1.1 - .05) * W - vx : p.qx - vx, qy = cyc ? (hash(i + 9973, cyc) * 1.1 - .05) * H - vy : p.qy - vy;
            x = vx + qx / z; y = vy + qy / z;
            env = smooth(1, .86, z) * smooth(zMin, zMin + .08, z);
          } else {                                           // trôi ngang: gần trôi nhanh hơn xa (thị sai)
            const k0 = .5 / z, w = 10 * k0 * Math.sin(p.wf * TAU * s + p.wp);
            x = mod(p.x + D.drift[0] * k0 * s + w, W + 2 * m) - m;
            y = mod(p.y + D.drift[1] * k0 * s + w * .6, H + 2 * m) - m;
          }
          const k = .5 / z;                                  // hệ số gần/xa: xa .5 → gần ~4
          x -= st.px * D.parallax * k; y -= st.py * D.parallax * k;
          const tw = 1 - D.twinkle * (z > .5 ? 1 : .3) * (.5 + .5 * Math.sin(p.tw * TAU * s + p.ph));
          const sz = D.size * Math.pow(k * 2, 1.25);           // size = cỡ hạt ở xa nhất; gần hơn → to hơn
          if (z < .36) {                                     // rất gần → đĩa bokeh to, mờ (độ sâu trường ảnh)
            const S = sz * 3.2;
            dot(g, st.spr(p.ci, 'bokeh'), x, y, S, p.a * .22 * env * smooth(.12, .3, z) * st.glowA);
          } else {
            const S = sz * 5;
            dot(g, st.spr(p.ci, 'glow'), x, y, S, p.a * tw * env * (.55 + .45 * (1 - (z - .36) / (1.001 - .36))));
          }
        }
      }
    },

    // Chòm sao: điểm rải đều (lưới có xáo trộn), lắc lư quanh chỗ của mình, nối dây khi gần nhau
    constellation: {
      max: 300,                                          // dây nối tăng theo bình phương số điểm: 300 ≈ 1,8 ms/khung, 800 ≈ 4,4 ms (quá ngân sách)
      def: L => ({ count: 70, size: 2.6, link: null, linkAlpha: null, parallax: 16, wander: 34, hubs: .1, twinkle: .25,
        color: L ? 'accent' : 'accent-hi', linkColor: 'fg' }),
      build(st) {
        const { c, D, r } = st, n = st.n, cols = Math.max(1, Math.round(Math.sqrt(n * c.w / c.h))), rows = Math.max(1, Math.ceil(n / cols));
        st.parts = Array.from({ length: n }, (_, i) => {
          const hub = r() < D.hubs;
          return { x: ((i % cols) + .12 + .76 * r()) / cols * c.w, y: (Math.floor(i / cols) + .12 + .76 * r()) / rows * c.h,
            z: .55 + .45 * r(), hub, ci: st.pick(), a: .7 + .3 * r(), ax: (.4 + .6 * r()) * D.wander, ay: (.4 + .6 * r()) * D.wander,
            fx: .025 + .05 * r(), fy: .025 + .05 * r(), px: r() * TAU, py: r() * TAU, ph: r() * TAU, tw: .3 + r() };
        });
        st.xs = new Float32Array(n); st.ys = new Float32Array(n); st.zs = new Float32Array(n);
        st.buckets = [[], [], [], [], []];
        st.linkRGB = FX.color(D.linkColor);
        st.link = D.link != null ? +D.link : 1.5 * Math.sqrt(c.w * c.h / Math.max(1, n));   // tự tính: ~1,5 lần khoảng cách giữa 2 điểm
        st.linkA = D.linkAlpha != null ? D.linkAlpha : clamp(FX.num('--line-alpha', .16, st.el) * 2.4, .12, .6);
      },
      draw(st, s) {
        const { D, parts, xs, ys, zs, buckets } = st, g = st.c.ctx, n = parts.length, Lk = st.link, L2 = Lk * Lk, B = buckets.length;
        for (let i = 0; i < n; i++) {
          const p = parts[i], k = p.z;
          xs[i] = p.x + p.ax * Math.sin(p.fx * TAU * s + p.px) - st.px * D.parallax * k * 1.6;
          ys[i] = p.y + p.ay * Math.sin(p.fy * TAU * s + p.py) - st.py * D.parallax * k * 1.6;
          zs[i] = k;
        }
        for (const b of buckets) b.length = 0;
        for (let i = 0; i < n; i++) {                          // dây nối: chia 5 mức đậm → chỉ 5 lần stroke
          const xi = xs[i], yi = ys[i];
          for (let j = i + 1; j < n; j++) {
            const dx = xs[j] - xi; if (dx > Lk || dx < -Lk) continue;
            const dy = ys[j] - yi; if (dy > Lk || dy < -Lk) continue;
            const d2 = dx * dx + dy * dy; if (d2 >= L2) continue;
            const f = 1 - Math.sqrt(d2) / Lk, w = Math.pow(f, 1.4) * Math.min(zs[i], zs[j]);
            const bi = Math.min(B - 1, Math.floor(w * B)); if (w < .04) continue;
            buckets[bi].push(xi, yi, xs[j], ys[j]);
          }
        }
        const [lr, lg, lb] = st.linkRGB;
        g.lineWidth = 1; g.lineCap = 'round';
        for (let b = 0; b < B; b++) {
          const arr = buckets[b]; if (!arr.length) continue;
          g.strokeStyle = `rgba(${lr},${lg},${lb},${(st.linkA * (b + .6) / B).toFixed(3)})`;
          g.beginPath();
          for (let q = 0; q < arr.length; q += 4) { g.moveTo(arr[q], arr[q + 1]); g.lineTo(arr[q + 2], arr[q + 3]); }
          g.stroke();
        }
        for (let i = 0; i < n; i++) {
          const p = parts[i], tw = 1 - D.twinkle * (.5 + .5 * Math.sin(p.tw * TAU * s + p.ph));
          const S = D.size * (p.hub ? 1.9 : 1) * (.7 + .5 * p.z) * 5;
          dot(g, st.spr(p.ci, 'glow'), xs[i], ys[i], S, p.a * tw * (.55 + .45 * p.z) * (p.hub ? 1 : .85));
        }
      }
    },

    // Dòng năng lượng: hạt có vệt sáng chảy dọc đường cong; giữa dòng nhanh, mép dòng chậm
    stream: {
      max: 500,
      def: L => ({ count: 150, size: 2, trail: 70, flow: 150, spread: 60, path: 'sweep', core: .12, parallax: 0, twinkle: .2,
        color: L ? ['accent', 'accent-2'] : ['accent-hi', 'accent', 'fg'] }),
      build(st) {
        const { c, D, r } = st;
        // một đường = danh sách ≥ 2 điểm [x,y] (% lớp); nhiều đường = danh sách các đường. Sai → báo và dùng "sweep"
        const okPath = q => Array.isArray(q) && q.length > 1 && q.every(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]));
        let P = typeof D.path === 'string' ? PATHS[D.path] : D.path;
        if (okPath(P)) P = [P];                                 // một đường → bọc thành danh sách
        if (!Array.isArray(P) || !P.length || !P.every(okPath)) {
          if (!st.warnedPath) console.warn('[FX] particles stream: path không hợp lệ', D.path, '→ dùng "sweep" (tên có sẵn: sweep|wave|converge|diverge, hoặc [[x,y],[x,y],…] ≥ 2 điểm)');
          st.warnedPath = 1; P = PATHS.sweep;
        }
        st.paths = P.map(pts => samplePath(pts.map(([x, y]) => [x / 100 * c.w, y / 100 * c.h]), 320));
        const tot = st.paths.reduce((a, p) => a + p.L, 0);
        st.parts = Array.from({ length: st.n }, () => {
          let u = r() * tot, pi = 0; while (pi < st.paths.length - 1 && u > st.paths[pi].L) { u -= st.paths[pi].L; pi++; }
          const off = gauss(r) * D.spread, edge = Math.min(1, Math.abs(off) / (D.spread || 1));
          return { pi, s0: r(), off, k: .55 + .75 * r(), v: (.55 + .9 * r()) * (1 - .4 * edge), ci: st.pick(), a: .5 + .5 * r(),
            wa: (4 + 10 * r()), wf: .1 + .25 * r(), wp: r() * TAU };
        });
        st.glowLayer = null;
        if (D.core > 0) {                                      // lõi dòng chảy: dải sáng mờ vẽ sẵn 1 lần (nửa độ phân giải)
          const sc = .5, off = document.createElement('canvas'); off.width = Math.ceil(c.w * sc); off.height = Math.ceil(c.h * sc);
          const g = off.getContext('2d'); g.scale(sc, sc); g.lineCap = 'round'; g.lineJoin = 'round';
          g.filter = `blur(${Math.round(D.spread * .35 * sc + 4)}px)`;
          const rgb = FX.color(st.cols[0]);
          for (const p of st.paths) {
            for (const [w, a] of [[D.spread * 1.8, .35], [D.spread * .55, .7], [3, 1]]) {
              g.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(a * D.core).toFixed(3)})`; g.lineWidth = w;
              g.beginPath(); g.moveTo(p.X[0], p.Y[0]); for (let i = 1; i < p.N; i++) g.lineTo(p.X[i], p.Y[i]); g.stroke();
            }
          }
          st.glowLayer = off;
        }
      },
      draw(st, s) {
        const { c, D, parts, paths } = st, g = c.ctx, dpr = c.dpr, sp = D.flow;
        if (st.glowLayer) { g.globalAlpha = .85 + .15 * Math.sin(s * .9); g.drawImage(st.glowLayer, 0, 0, c.w, c.h); }
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i], P = paths[p.pi], u = mod(p.s0 + p.v * sp * s / P.L, 1);
          const fi = u * (P.N - 1), i0 = fi | 0, i1 = Math.min(P.N - 1, i0 + 1), f = fi - i0;
          const tx = P.TX[i0], ty = P.TY[i0], off = p.off + p.wa * Math.sin(p.wf * TAU * s + p.wp);
          const x = P.X[i0] + (P.X[i1] - P.X[i0]) * f - ty * off - st.px * D.parallax * p.k;
          const y = P.Y[i0] + (P.Y[i1] - P.Y[i0]) * f + tx * off - st.py * D.parallax * p.k;
          const a = p.a * smooth(0, .06, u) * smooth(1, .9, u) * (1 - D.twinkle * (.5 + .5 * Math.sin(s * 3 * p.wf * TAU + p.wp)));
          if (a < .01) continue;
          const len = D.trail * p.k * (.5 + p.v * .7), h = D.size * p.k * 4.5;
          g.setTransform(dpr * tx, dpr * ty, -dpr * ty, dpr * tx, dpr * x, dpr * y);   // xoay vệt theo hướng chảy
          g.globalAlpha = a; g.drawImage(st.spr(p.ci, 'streak'), -len, -h / 2, len * 1.08, h);
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    },

    // Vành quỹ đạo: elip nghiêng (tilt) quanh một tâm; nửa trước sáng/to, nửa sau mờ (chiều sâu)
    orbit: {
      max: 500,
      def: L => ({ count: 160, size: 2.4, center: [50, 50], around: null, rings: 3, radius: [.14, .34], tilt: 68, rotate: -14,
        spin: .1, alternate: false, back: .35, ringAlpha: null, clusters: 3, parallax: 8, twinkle: .2,
        color: L ? ['accent', 'fg'] : ['accent-hi', 'fg', 'accent-hi'] }),
      build(st) {
        const { c, D, r, el } = st;
        let cx = c.w * D.center[0] / 100, cy = c.h * D.center[1] / 100;
        let ar = null;
        if (D.around) {                                        // selector sai cú pháp / không thấy phần tử → báo, dùng center
          try { ar = typeof D.around === 'string' ? document.querySelector(D.around) : D.around; } catch (e) { ar = null; }
          if (!ar || !ar.getBoundingClientRect) {
            if (!st.warnedAround) console.warn('[FX] particles orbit: không thấy phần tử around', D.around, '→ dùng center', D.center);
            st.warnedAround = 1; ar = null;
          }
        }
        if (ar) {                                              // tâm = tâm của phần tử (đo 1 lần lúc dựng)
          const a = ar.getBoundingClientRect(), b = el.getBoundingClientRect(), k = (el.offsetWidth || 1) / (b.width || 1);
          cx = (a.left + a.width / 2 - b.left) * k; cy = (a.top + a.height / 2 - b.top) * k;
        }
        st.cx = cx; st.cy = cy;
        const R = Array.isArray(D.radius) ? D.radius : [D.radius, D.radius], nR = clamp(D.rings | 0, 1, 12);   // > 12 vành: rối mắt, tốn nét
        const px = v => (v > 2 ? v : v * c.w);
        const cosT = Math.cos(D.tilt * Math.PI / 180);
        st.rot = D.rotate * Math.PI / 180; st.cr = Math.cos(st.rot); st.sr = Math.sin(st.rot);
        st.ringsG = Array.from({ length: nR }, (_, j) => {
          const rx = px(R.length > 2 ? R[j % R.length] : R[0] + (R[1] - R[0]) * (nR > 1 ? j / (nR - 1) : 0));
          return { rx, ry: rx * cosT };
        });
        const tot = st.ringsG.reduce((a, q) => a + q.rx, 0), r0 = st.ringsG[0].rx;
        st.parts = [];
        st.ringsG.forEach((q, j) => {
          const cnt = Math.min(Math.round(st.n * q.rx / tot), st.n - st.parts.length), cl = Array.from({ length: Math.max(1, D.clusters) }, () => [r() * TAU, .25 + r() * .7]);
          const w = (D.spin * Math.pow(r0 / q.rx, 1.2)) * (j % 2 && D.alternate ? -1 : 1);
          for (let i = 0; i < cnt; i++) {
            const k = r() < .35 ? null : cl[Math.floor(r() * cl.length)];   // 35% rải đều, còn lại tụ thành cung
            st.parts.push({ j, th: k ? k[0] + gauss(r) * k[1] : r() * TAU, w: w * (.9 + .2 * r()), dr: gauss(r) * 6,
              ci: st.pick(), a: .5 + .5 * r(), sz: .6 + .8 * Math.pow(r(), 2), ph: r() * TAU, tw: .3 + r() });
          }
        });
        st.ringA = D.ringAlpha != null ? D.ringAlpha : clamp(FX.num('--line-alpha', .16, el) * 1.1, .06, .4);
        st.ringRGB = FX.color(st.cols[0]);
      },
      draw(st, s) {
        const { D, parts, ringsG, cr, sr } = st, g = st.c.ctx;
        const cx = st.cx - st.px * D.parallax, cy = st.cy - st.py * D.parallax;
        if (st.ringA > 0) {                                    // vành mảnh: nửa sau nhạt, nửa trước đậm hơn
          const [rr, rg, rb] = st.ringRGB; g.lineWidth = 1;
          for (const q of ringsG) for (const [a0, a1, al] of [[Math.PI, TAU, D.back], [0, Math.PI, 1]]) {
            g.strokeStyle = `rgba(${rr},${rg},${rb},${(st.ringA * al).toFixed(3)})`;
            g.beginPath(); g.ellipse(cx, cy, q.rx, q.ry, st.rot, a0, a1); g.stroke();
          }
        }
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i], q = ringsG[p.j], th = p.th + p.w * s;
          const ex = (q.rx + p.dr) * Math.cos(th), ey = (q.ry + p.dr * .4) * Math.sin(th), d = Math.sin(th);   // d: −1 sau … 1 trước
          const x = cx + ex * cr - ey * sr, y = cy + ex * sr + ey * cr, k = 1 + .4 * d;
          const tw = 1 - D.twinkle * (.5 + .5 * Math.sin(p.tw * TAU * s + p.ph));
          dot(g, st.spr(p.ci, 'glow'), x, y, D.size * p.sz * k * 5, p.a * tw * (D.back + (1 - D.back) * (d + 1) / 2));
        }
      }
    },

    // Bốc lên: tàn lửa nhỏ lấp lánh + đĩa bokeh to mờ, lắc lư nhẹ, tan dần ở phía trên
    rise: {
      max: 500,
      def: L => ({ count: 90, size: 3, lift: 26, sway: 22, bokeh: .3, top: .1, drift: 4, parallax: 6, twinkle: .35,
        color: L ? ['accent', 'accent-2'] : ['accent-hi', 'accent', 'accent-hi'] }),
      build(st) {
        const { c, D, r } = st;
        st.parts = Array.from({ length: st.n }, () => {
          const big = r() < D.bokeh;
          return { x: r() * c.w, y: r(), big, k: big ? 2.2 + 2.8 * r() : .7 + .9 * r(), v: (.6 + .8 * r()) * (big ? .55 : 1),
            ci: st.pick(), a: big ? .16 + .18 * r() : .6 + .4 * r(), sp: r() * TAU, sf: .05 + .12 * r(), ph: r() * TAU, tw: .6 + 1.6 * r() };
        });
      },
      draw(st, s) {
        const { c, D, parts } = st, g = c.ctx, W = c.w, H = c.h, m = 80, span = H + 2 * m;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          const y = H + m - mod(p.y * span + D.lift * p.v * s, span);
          const x = mod(p.x + D.drift * s + D.sway * p.k * .6 * Math.sin(p.sf * TAU * s + p.sp), W + 2 * m) - m - st.px * D.parallax * p.k;
          const env = smooth(H + m * .6, H * .82, y) * smooth(H * D.top - m * .5, H * (D.top + .35), y);   // vào từ đáy, tan ở trên
          if (env < .01) continue;
          if (p.big) dot(g, st.spr(p.ci, 'bokeh'), x, y - st.py * D.parallax * p.k, D.size * p.k * 5, p.a * env * st.glowA);
          else {
            const tw = 1 - D.twinkle * (.5 + .5 * Math.sin(p.tw * TAU * s + p.ph));
            dot(g, st.spr(p.ci, 'glow'), x, y - st.py * D.parallax * p.k, D.size * p.k * 6.5, p.a * tw * env);
          }
        }
      }
    }
  };

  function dot(g, spr, x, y, S, a) {
    if (a < .004 || S < .3) return;
    g.globalAlpha = a > 1 ? 1 : a; g.drawImage(spr, x - S / 2, y - S / 2, S, S);
  }

  // ---------- Module ----------
  FX.register('particles', (el, o, ctx) => {
    const light = isLight();
    const modeName = MODES[o.mode] ? o.mode : 'field';
    if (o.mode != null && !MODES[o.mode]) console.warn('[FX] particles: không có mode', o.mode, '→ dùng "field"');
    const M = MODES[modeName];
    // dpr: độ nét canvas trên màn hi-DPI. Hạt mềm không cần nét cao; dây chòm sao ở DPR 1.5 làm GPU yếu (Intel UHD 630)
    // tụt từ ~50 xuống ~25 khung/giây → mặc định 1 (máy chiếu 1080p vốn là DPR 1, không khác gì)
    const def = Object.assign({ opacity: light ? .6 : .85, blend: 'normal', fade: 'none', speed: 1, glow: null,
      dpr: { field: 1, rise: 1, constellation: 1, stream: 1.25, orbit: 1.25 }[modeName] || 1.25 }, M.def(light));
    const D = Object.assign({}, def, o);
    tidy(D, def);
    const userCount = o.count != null && D.count === +o.count ? D.count : null;   // ghi count hợp lệ → không co theo diện tích
    const glow = D.glow != null && Number.isFinite(+D.glow) ? +D.glow : FX.num('--glow', .35, el);
    const halo = clamp(glow / .35, 0, 2);
    // 'normal' mặc định: với hạt nhỏ trên ảnh tối, trông gần như 'screen' mà nhẹ GPU hơn nhiều (đo trên Intel UHD 630)
    const blend = D.blend === 'auto' ? (light ? 'multiply' : 'screen') : D.blend;


    const st = { el, D, light, px: 0, py: 0, glowA: clamp(.6 + glow, .6, 1.4) };
    st.cols = colorList(D.color).filter(n => n != null && n !== '');
    if (!st.cols.length) { console.warn('[FX] particles: color rỗng → dùng màu mặc định của kiểu', modeName); st.cols = colorList(def.color); }
    const rgbs = st.cols.map(n => FX.color(n));
    st.spr = (ci, kind) => sprite(rgbs[ci], kind, halo);
    const seed0 = (ctx.rand() * 4294967296) >>> 0;              // mỗi lần play() dựng lại từ cùng hạt giống

    const c = FX.canvas(el, { dpr: D.dpr, className: 'fx-pt', onResize: () => { if (st.parts) build(); } });
    st.c = c;
    // hoà trộn: .fx-layer bị "cô lập" (contain:paint) → đặt lên chính lớp; phần tử nội dung → đặt lên canvas
    const host = el.classList.contains('fx-layer') ? el : c.cv, blend0 = host.style.mixBlendMode;
    if (blend && blend !== 'normal') host.style.mixBlendMode = blend;
    c.cv.style.setProperty('--fx-o', clamp(+D.opacity, 0, 1));
    setMask(c.cv, D.fade);

    function build() {
      const r = st.r = FX.rand(seed0);
      st.pick = () => Math.floor(r() * st.cols.length);
      const area = clamp(c.w * c.h / (1920 * 1080), .06, 1);
      const want = Math.round((userCount != null ? userCount : D.count * area) * ctx.density);
      st.n = clamp(want, 0, M.max);
      if (!st.warned && ctx.density <= 0) { st.warned = 1; console.info('[FX] particles: --fx-density = 0 ở phong cách này → không vẽ hạt (đặt style="--fx-density:.5" lên lớp để bật)'); }
      if (!st.warned && want > M.max) { st.warned = 1; console.info(`[FX] particles ${modeName}: tối đa ${M.max} hạt (giữ ≤ 4 ms/khung) → vẽ ${M.max}`); }
      M.build(st);
    }

    let loop = null, offT = 0;
    // Lùi nhịp: lớp mờ đi theo --dur-3 (CSS) trong khi hạt VẪN chạy, hết mờ mới dừng vòng lặp và xoá —
    // không biến mất cái rụp trong lúc chữ còn đang mờ dần (giảm chuyển động: dừng ngay)
    const fadeMs = FX.reduced ? 0 : FX.ms('--dur-3', 1400, el);
    const cancelOff = () => { clearTimeout(offT); offT = 0; };
    const frame = (t, dt) => {
      // làm mượt theo chuột (giảm chuyển động: đứng yên)
      if (D.parallax && dt) { const e = 1 - Math.pow(.94, dt / 16.7); st.px += (ptr.x - st.px) * e; st.py += (ptr.y - st.py) * e; }
      c.clear();
      M.draw(st, t / 1000 * ctx.speed * D.speed);
      c.ctx.globalAlpha = 1;
    };
    const halt = () => { if (loop) loop.stop(); loop = null; };

    const inst = {
      mode: modeName, st,
      play() {
        cancelOff(); halt(); build();
        c.cv.classList.remove('on'); void c.cv.offsetWidth; c.cv.classList.add('on');   // hiện dần lại mỗi lần chạy
        loop = FX.loop(frame);
      },
      reset() {
        cancelOff();
        if (!loop || !fadeMs || replaying) {                  // tắt ngay, không mờ dần
          c.cv.style.transition = 'none'; c.cv.classList.remove('on'); void c.cv.offsetWidth; c.cv.style.transition = '';
          halt(); c.clear(); return;
        }
        c.cv.classList.remove('on');
        offT = setTimeout(() => { offT = 0; halt(); c.clear(); }, fadeMs + 60);
      },
      stop() { cancelOff(); halt(); c.destroy(); host.style.mixBlendMode = blend0; }
    };
    return inst;
  });
})();
