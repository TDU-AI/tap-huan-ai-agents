/* =========================================================
   charts.js — BIỂU ĐỒ TỰ VẼ + SỐ ĐẾM (module của fx-core · skill slide-making v2)
   FX.chart(el, opts)    line · area · bar · hbar · donut · gauge · sparkline (SVG thuần, không thư viện)
   FX.counter(el, opts)  số lớn đếm lên, định dạng kiểu Việt Nam (bọc Deck.countTo)
   FX.format(n, opts)    1.234.567 · "1,2 tỷ" · "3,4 triệu" · "45,5%" · "23.689.740 đ"
   SVG có viewBox = đúng kích thước phần tử (px sân khấu) → nét, chữ đúng cỡ đã đặt dù màn hình to nhỏ.
   Nạp SAU fx-core.js. Hướng dẫn đầy đủ: references/motion/charts.md
   ========================================================= */
(() => {
  'use strict';
  const FX = window.FX;
  if (!FX || !FX.register) { console.warn('[FX] charts.js: cần nạp deck/fx/fx-core.js trước'); return; }
  if (FX.chart) return;                                   // lỡ nạp 2 lần

  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const f1 = v => Math.round(v * 10) / 10;
  const deck = () => (typeof Deck !== 'undefined' ? Deck : null);
  const warned = new Set();
  const warnOnce = m => { if (!warned.has(m)) { warned.add(m); console.warn('[FX] ' + m); } };
  let uid = 0;

  // ================= 1. ĐỊNH DẠNG SỐ KIỂU VIỆT NAM =================
  const UNITS = {
    vi: [[1e12, 'nghìn tỷ'], [1e9, 'tỷ'], [1e6, 'triệu'], [1e3, 'nghìn']],
    en: [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  };
  const decOf = v => {                                    // số chữ số thập phân (tối đa 2)
    if (!isFinite(v)) return 0;
    const s = String(Math.abs(+(+v).toFixed(6))), i = s.indexOf('.');
    return i < 0 || /e/i.test(s) ? 0 : Math.min(2, s.length - i - 1);
  };
  // Trả về hàm n → chuỗi. Số lẻ và đơn vị rút gọn (tỷ/triệu) CHỐT theo `ref` (giá trị đích)
  // → khi đếm 0 → 1,2 tỷ chữ không nhảy đơn vị giữa chừng.
  function fmtFor(o, ref) {
    if (o == null) o = {};
    if (typeof o === 'string' || typeof o === 'function') o = { format: o };
    if (typeof o.format === 'function') return o.format;
    const loc = o.locale || 'vi-VN', vi = /^vi/i.test(loc), kind = o.format || 'number';
    const pre = o.prefix || '', suf = o.suffix || '', a = Math.abs(+ref || 0);
    let d = o.decimals, div = 1, unit = '';
    if (kind === 'compact') {
      const U = vi ? UNITS.vi : UNITS.en, d0 = d;
      const pick = u => {
        div = u ? u[0] : 1; unit = u ? (vi ? ' ' : '') + u[1] : '';
        d = d0 != null ? d0 : a / div >= 100 ? 0 : Math.min(1, decOf(Math.round(a / div * 10) / 10));
      };
      let ui = U.findIndex(x => a >= x[0]);
      pick(U[ui]);
      // làm tròn vượt 1.000 (999.999.999 → "1.000 triệu") → lên đơn vị lớn hơn: "1 tỷ"
      const p10 = Math.pow(10, d);
      if (Math.round(a / div * p10) / p10 >= 1000) { ui = ui < 0 ? U.length - 1 : ui - 1; if (ui >= 0) pick(U[ui]); }
    } else if (d == null) d = decOf(ref);
    let nf;
    try { nf = new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: o.group !== false }); }
    catch (e) { nf = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
    const tail = kind === 'percent' ? '%' : kind === 'vnd' ? (vi ? ' đ' : ' VND') : unit;
    return n => {
      n = +n || 0;
      let s = nf.format(n / div);
      if (/^[-−]0([.,]0+)?$/.test(s)) s = s.slice(1);    // "-0" → "0"
      return pre + (o.signed && n > 0 ? '+' : '') + s + tail + suf;
    };
  }
  FX.format = (n, o) => fmtFor(o, n)(n);

  // Đọc số viết sẵn trong HTML: "23.689.740" · "45,5%" · "1,2 tỷ" · "+12%" → {pre, value, suf, decimals, group}
  function parseNum(txt, loc) {
    const m = /^([\s\S]*?)([-−+]?)(\d(?:[\d.,]*\d)?)([\s\S]*)$/.exec(String(txt).trim());
    if (!m) return null;
    const vi = /^vi/i.test(loc || 'vi-VN'), dec = vi ? ',' : '.', grp = vi ? '.' : ',';
    let num = m[3], ip = num, fp = '';
    const grouped = new RegExp('^\\d{1,3}(\\' + grp + '\\d{3})+$');
    if (num.includes(dec)) { const k = num.lastIndexOf(dec); ip = num.slice(0, k); fp = num.slice(k + 1); }
    else if (num.includes(grp) && !grouped.test(num)) { const k = num.lastIndexOf(grp); ip = num.slice(0, k); fp = num.slice(k + 1); }
    const value = parseFloat(ip.replace(/[.,]/g, '') + (fp ? '.' + fp : '')) * (m[2] === '-' || m[2] === '−' ? -1 : 1);
    return { pre: m[1], value, suf: m[4], decimals: fp.length, group: ip.includes(grp), signed: m[2] === '+' };
  }

  // ================= 2. ĐƯỜNG CONG CHUYỂN ĐỘNG (đọc --ease-out của phong cách) =================
  const easeCache = new Map();
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t, ds = t => (3 * ax * t + 2 * bx) * t + cx;
    return x => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x, d = ds(t); if (Math.abs(e) < 1e-5) return sy(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;                          // dự phòng: chia đôi
      for (let i = 0; i < 30; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      return sy(t);
    };
  }
  function easing(str) {
    str = (str || '').trim();
    if (!easeCache.has(str)) {
      const m = /cubic-bezier\(([^)]+)\)/.exec(str), a = m ? m[1].split(',').map(Number) : [];
      easeCache.set(str, a.length === 4 && a.every(isFinite) ? bezier(...a) : (p => 1 - Math.pow(1 - p, 3)));
    }
    return easeCache.get(str);
  }

  // ================= 3. TIỆN ÍCH SVG + HÌNH HỌC =================
  function S(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const set = (e, k, v) => { if (e['_' + k] !== v) { e['_' + k] = v; e.setAttribute(k, v); } };   // chỉ ghi khi đổi
  const vis = (e, on) => set(e, 'visibility', on ? 'visible' : 'hidden');
  const op = (e, a) => set(e, 'opacity', f1(a * 100) / 100);

  function niceStep(range, count) {
    const raw = range / Math.max(1, count), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  // Thang đo trục giá trị: lo/hi tròn số đẹp + các vạch
  function scale(vals, o, zero, tight) {
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (tight) { if (hi === lo) { hi += 1; lo -= 1; } return { lo: o.min != null ? +o.min : lo, hi: o.max != null ? +o.max : hi, ticks: [] }; }
    const flat = hi === lo;                              // mọi giá trị bằng nhau (vd 1 điểm) → lấy mốc 0 làm gốc
    if (o.min != null) lo = +o.min; else if (zero || flat || (lo >= 0 && lo <= hi * .5)) lo = Math.min(0, lo);
    if (o.max != null) hi = +o.max; else if ((zero || flat) && hi < 0) hi = 0;
    if (hi === lo) hi = lo + 1;
    const step = niceStep(hi - lo, o.ticks || 4);
    if (o.min == null) lo = Math.floor(lo / step + 1e-9) * step;
    if (o.max == null) hi = Math.ceil(hi / step - 1e-9) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
    return { lo, hi, step, ticks };
  }
  // Nội suy đơn điệu (Fritsch–Carlson): đường cong mềm mà KHÔNG vọt quá điểm dữ liệu
  function monotone(P) {
    const n = P.length, dx = [], m = [], t = new Array(n);
    for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; m[i] = (P[i + 1][1] - P[i][1]) / (dx[i] || 1); }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    return P.slice(0, -1).map((p, i) => [p, [p[0] + dx[i] / 3, p[1] + t[i] * dx[i] / 3],
      [P[i + 1][0] - dx[i] / 3, P[i + 1][1] - t[i + 1] * dx[i] / 3], P[i + 1]]);
  }
  // Đường nối các điểm → {d, pts, cum, len}: pts là điểm lấy mẫu dọc đường để tìm "đầu bút" khi vẽ
  function curve(P, kind) {
    const pts = [], f = p => f1(p[0]) + ',' + f1(p[1]);
    let d;
    if (P.length < 2) { d = P.length ? 'M' + f(P[0]) : ''; pts.push(...P); }
    else if (kind !== 'linear' && kind !== 'step' && P.length > 2) {
      d = 'M' + f(P[0]); pts.push(P[0]);
      for (const [p0, c1, c2, p1] of monotone(P)) {
        d += 'C' + f(c1) + ' ' + f(c2) + ' ' + f(p1);
        for (let k = 1; k <= 16; k++) {
          const t = k / 16, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
          pts.push([a * p0[0] + b * c1[0] + c * c2[0] + e * p1[0], a * p0[1] + b * c1[1] + c * c2[1] + e * p1[1]]);
        }
      }
    } else {
      let Q = P;
      if (kind === 'step') { Q = []; P.forEach((p, i) => { if (i) { const xm = (P[i - 1][0] + p[0]) / 2; Q.push([xm, P[i - 1][1]], [xm, p[1]]); } Q.push(p); }); }
      d = 'M' + Q.map(f).join('L'); pts.push(...Q);
    }
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { d, pts, cum, len: cum[cum.length - 1] || 0 };
  }
  function pointAt(c, frac) {                             // điểm ở frac (0..1) chiều dài đường
    const { pts, cum, len } = c;
    if (pts.length < 2) return pts[0] || [0, 0];
    const s = clamp(frac) * len;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const t = (s - cum[lo]) / ((cum[hi] - cum[lo]) || 1);
    return [lerp(pts[lo][0], pts[hi][0], t), lerp(pts[lo][1], pts[hi][1], t)];
  }
  // Thanh mọc từ đường gốc: đầu dữ liệu bo tròn r, chân vuông. Dọc: gốc (x,y), rộng w, cao h (h>0 lên). Ngang: gốc (x,y)=mép trên, dày w, dài h (h>0 sang phải)
  function barD(x, y, w, h, r, horiz) {
    const L = Math.abs(h), rr = Math.max(0, Math.min(r, w / 2, L));
    if (L < .05) return '';
    const R = rr ? (ex, ey, sw) => `A${f1(rr)},${f1(rr)} 0 0 ${sw} ${f1(ex)},${f1(ey)}` : (ex, ey) => `L${f1(ex)},${f1(ey)}`;
    if (!horiz) {
      const up = h >= 0, top = up ? y - L : y + L, s = up ? 1 : -1, sw = up ? 1 : 0;
      return `M${f1(x)},${f1(y)}V${f1(top + s * rr)}` + R(x + rr, top, sw) + `H${f1(x + w - rr)}` + R(x + w, top + s * rr, sw) + `V${f1(y)}Z`;
    }
    const rt = h >= 0, end = rt ? x + L : x - L, s = rt ? 1 : -1, sw = rt ? 1 : 0;
    return `M${f1(x)},${f1(y)}H${f1(end - s * rr)}` + R(end, y + rr, sw) + `V${f1(y + w - rr)}` + R(end - s * rr, y + w, sw) + `H${f1(x)}Z`;
  }
  const arcD = (cx, cy, r, a0, a1) => {                    // cung tròn (radian, 0 = 3 giờ, chiều kim đồng hồ)
    a1 = Math.min(a1, a0 + Math.PI * 2 - 1e-4);
    const p = a => f1(cx + r * Math.cos(a)) + ',' + f1(cy + r * Math.sin(a));
    return `M${p(a0)}A${f1(r)},${f1(r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`;
  };

  // ================= 4. CSS CỦA MODULE (CSS riêng của slide luôn ghi đè được) =================
  FX.css('charts', `
.fx-chart-svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;font-family:inherit}
.fx-chart-svg text{font-variant-numeric:tabular-nums;fill:var(--muted)}
.fx-chart-svg .fx-c-tick{font-family:var(--font-label,inherit);font-weight:500;fill:var(--muted)}
.fx-chart-svg .fx-c-cat{font-weight:500;fill:var(--muted)}
.fx-chart-svg .fx-c-cat.hl{font-weight:700;fill:var(--ink)}
.fx-chart-svg .fx-c-val{font-weight:700;fill:var(--ink)}
.fx-chart-svg .fx-c-hl{font-weight:800;fill:var(--ink-strong)}
.fx-chart-svg .fx-c-leg{font-weight:500;fill:var(--muted)}
.fx-chart-svg .fx-c-ann{font-weight:600;fill:var(--muted)}
.fx-chart-svg text.fx-c-ann{paint-order:stroke;stroke:rgba(var(--bg-rgb),.72);stroke-width:6px;stroke-linejoin:round}
.fx-chart-svg .fx-c-sub{font-weight:500;fill:var(--muted)}
.fx-chart-svg .fx-c-hero{font-family:var(--font-title,inherit);font-weight:var(--title-weight,800);letter-spacing:-.02em;fill:var(--ink-strong)}
.fx-chart.on-photo .fx-chart-svg text{paint-order:stroke;stroke:rgba(var(--bg-rgb),.62);stroke-width:5px;stroke-linejoin:round}
.fx-c-pulse{transform-box:fill-box;transform-origin:center;opacity:0}
.fx-c-pulse.on{animation:fx-c-pulse 2.4s cubic-bezier(.2,.6,.3,1) infinite}
@keyframes fx-c-pulse{0%{transform:scale(1);opacity:.8}100%{transform:scale(3.2);opacity:0}}
.fx-counter{font-variant-numeric:tabular-nums}
@media (prefers-reduced-motion:reduce){.fx-c-pulse.on{animation:none;opacity:0}}`);

  // ================= 5. BỘ CHẠY: danh sách "rãnh" {at, dur, fn(e, p)} tua theo thời gian =================
  function engine(tracks, ease) {
    const end = tracks.reduce((m, k) => Math.max(m, k.at + k.dur), 0);
    const apply = (k, p) => {
      if (p === k.p) return; k.p = p;
      try { k.fn(k.linear ? p : ease(p), p); } catch (e) { console.error('[FX] chart: lỗi khi vẽ', e); }
    };
    return {
      end,
      seek(t) { for (const k of tracks) apply(k, k.dur > 0 ? clamp((t - k.at) / k.dur) : (t >= k.at ? 1 : 0)); return t >= end; },
      resetAll() { for (const k of tracks) { k.p = -1; apply(k, 0); } }
    };
  }

  // ================= 6. DỮ LIỆU → MÔ HÌNH CHUNG =================
  const DEF_COLORS = ['accent', 'accent-2', 'fg@.72', 'fg@.5', 'fg@.32', 'fg@.2'];
  function model(o) {
    let labels = Array.isArray(o.labels) ? o.labels.map(String) : null, series;
    if (Array.isArray(o.series) && o.series.length) series = o.series.map(s => (Array.isArray(s) ? { data: s } : Object.assign({}, s)));
    else if (Array.isArray(o.data) && o.data.length && typeof o.data[0] === 'object' && o.data[0] && !Array.isArray(o.data[0])) {
      labels = labels || o.data.map(d => String(d.label != null ? d.label : ''));
      series = [{ name: o.name, data: o.data.map(d => d.value), color: o.color }];
    } else series = [{ name: o.name, data: Array.isArray(o.data) ? o.data : (o.value != null ? [o.value] : []), color: o.color }];
    // giá trị: số · chuỗi kiểu Việt "1,5" / "1.234.567" / "45,5%" · null/"" ở CUỐI = chưa có số liệu (đường dừng sớm)
    const num = v => {
      if (v == null || v === '') return null;
      if (typeof v === 'number') return isFinite(v) ? v : null;
      const p = parseNum(String(v), o.locale); return p && isFinite(p.value) ? p.value : null;
    };
    series.forEach((s, i) => {
      const d = (Array.isArray(s.data) ? s.data : []).map(num);
      while (d.length && d[d.length - 1] == null) d.pop();
      if (d.some(v => v == null)) warnOnce('chart: có ô dữ liệu trống/không phải số ở giữa chuỗi → tạm tính là 0');
      s.data = d.map(v => (v == null ? 0 : v));
      s.name = s.name != null ? String(s.name) : (series.length > 1 ? 'Chuỗi ' + (i + 1) : '');
      s.spec = s.color || (o.colors && o.colors[i]) || DEF_COLORS[Math.min(i, DEF_COLORS.length - 1)];
    });
    const len = Math.max(0, ...series.map(s => s.data.length));
    // nhãn ít hơn số liệu → điền số thứ tự; nhiều hơn → trục vẫn đủ nhãn (vd 12 tháng, số liệu mới tới tháng 8)
    const n = Math.max(len, labels && len ? labels.length : 0);
    labels = Array.from({ length: n }, (_, i) => (labels && labels[i] != null ? labels[i] : String(i + 1)));
    return { series, labels, n, len, all: series.flatMap(s => s.data) };
  }

  // ================= 7. FX.chart =================
  FX.register('chart', (el, o, ctx) => {
    const type = String(o.type || 'line').toLowerCase();
    const BUILD = { line: buildLine, area: buildLine, sparkline: buildLine, bar: buildBars, hbar: buildBars, donut: buildDonut, gauge: buildGauge };
    if (!BUILD[type]) warnOnce(`chart: không có kiểu "${type}" — dùng line|area|bar|hbar|donut|gauge|sparkline`);
    el.classList.add('fx-chart');
    if (o.onPhoto) el.classList.add('on-photo');
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';

    let svg = null, eng = null, loop = null, state = 'idle', built = '', fontsWaiting = false, ro = null, dead = false;
    const stopLoop = () => { if (loop) { loop.stop(); loop = null; } };

    function build() {
      if (svg) svg.remove();
      const W = Math.round(el.offsetWidth) || +o.width || 0, H = Math.round(el.offsetHeight) || +o.height || 0;
      built = W + 'x' + H;
      svg = S('svg', { class: 'fx-chart-svg', width: W || 1, height: H || 1, viewBox: `0 0 ${W || 1} ${H || 1}`, role: 'img' });
      el.appendChild(svg);
      if (!W || !H) {                                    // slide đang ẩn (iframe ẩn của bộ trình chiếu) → chờ hiện ra rồi tự dựng lại, không báo lỗi
        if (innerWidth > 0 && el.getClientRects().length) warnOnce('chart: phần tử chưa có kích thước — đặt width/height trong CSS của slide');
        eng = engine([], x => x); return;
      }
      const A = api(el, o, ctx, svg, W, H, type);
      if (!A.M.len && !(type === 'gauge' && o.value != null)) warnOnce('chart: chưa có số liệu ("data" rỗng) → không vẽ gì');
      let tracks = [];
      try { tracks = (BUILD[type] || buildLine)(A); } catch (e) { console.error('[FX] chart: lỗi khi dựng', e); }
      svg.setAttribute('aria-label', A.aria || 'Biểu đồ');
      eng = engine(tracks, A.ease);
      if (A.pending.size && !fontsWaiting) {             // đo lại khi font đã về (chỉ thử 1 lần — font hỏng thì thôi)
        fontsWaiting = true;
        Promise.all([...A.pending].map(f => document.fonts.load(f).catch(() => {}))).then(() => {
          if (!dead) build();                            // fontsWaiting giữ true → không tải lại lần nữa
        });
      }
      if (state === 'done' || (FX.reduced && state !== 'reset')) eng.seek(Infinity);
      else if (state !== 'play') eng.resetAll();
    }
    const stale = () => built !== Math.round(el.offsetWidth) + 'x' + Math.round(el.offsetHeight);

    build();
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => { if (!dead && stale()) build(); });
      ro.observe(el);
    }

    const inst = {
      get svg() { return svg; },
      opts: o,
      play() {
        if (dead) return;                                 // đã stop() → không dựng lại
        stopLoop();
        if (stale()) build();
        eng.resetAll();
        if (FX.reduced) { eng.seek(Infinity); state = 'done'; return; }
        state = 'play';
        loop = FX.loop(t => { if (eng.seek(t)) { stopLoop(); state = 'done'; } });
      },
      reset() { stopLoop(); state = 'reset'; if (eng) eng.resetAll(); },
      finish() { stopLoop(); state = 'done'; if (eng) eng.seek(Infinity); },   // nhảy tới hình cuối
      // tua tới tỉ lệ p (0..1) của cả màn diễn — để GSAP / thanh trượt điều khiển (dùng tween tuyến tính, đặt "delay":0)
      progress(p) { if (dead) return; stopLoop(); if (stale()) build(); state = p >= 1 ? 'done' : 'manual'; eng.seek(clamp(+p || 0) * eng.end); },
      get duration() { return eng ? eng.end : 0; },        // ms, gồm cả delay
      // đổi số liệu rồi vẽ lại; biểu đồ đang chờ nhịp bấm (reset) thì chỉ dựng lại, vẫn chờ tới nhịp
      update(next) { if (dead) return; Object.assign(o, next || {}); const wait = state === 'reset'; state = wait ? 'reset' : 'idle'; build(); if (!wait) inst.play(); },
      stop() { dead = true; stopLoop(); if (ro) ro.disconnect(); if (svg) svg.remove(); svg = null; el.classList.remove('fx-chart', 'on-photo'); }
    };
    return inst;
  });

  // Bộ công cụ dựng dùng chung cho mọi kiểu biểu đồ
  function api(el, o, ctx, svg, W, H, type) {
    const cs = getComputedStyle(el);
    const fam = { body: cs.fontFamily, label: FX.prop('--font-label', el) || cs.fontFamily, title: FX.prop('--font-title', el) || cs.fontFamily };
    const k = +o.fontScale || 1;
    const fs = { tick: 18 * k, cat: 20 * k, val: 22 * k, hl: 26 * k, leg: 18 * k, ann: 18 * k, sub: 20 * k };
    const KIND = { tick: ['fx-c-tick', 500, 'label'], cat: ['fx-c-cat', 500, 'body'], val: ['fx-c-val', 700, 'body'], hl: ['fx-c-hl', 800, 'body'],
      leg: ['fx-c-leg', 500, 'body'], ann: ['fx-c-ann', 600, 'body'], sub: ['fx-c-sub', 500, 'body'], hero: ['fx-c-hero', FX.prop('--title-weight', el) || 800, 'title'] };
    const mctx = document.createElement('canvas').getContext('2d'), mcache = new Map(), pending = new Set();
    const measure = (txt, kind, size) => {
      const [, w, f] = KIND[kind] || KIND.val, sz = size || fs[kind] || fs.val, key = kind + sz + '|' + txt;
      if (!mcache.has(key)) {
        const font = `${w} ${sz}px ${fam[f]}`;
        // font web chưa tải → canvas đo bằng font dự phòng: ghi lại để tải rồi dựng lại cho đúng
        try { if (document.fonts && !document.fonts.check(font, String(txt))) pending.add(font); } catch (e) { /* chuỗi font lạ */ }
        mctx.font = font; mcache.set(key, mctx.measureText(String(txt)).width * 1.02);
      }
      return mcache.get(key);
    };
    const text = (parent, kind, x, y, str, attrs) => {
      const t = S('text', Object.assign({ class: KIND[kind][0], x: f1(x), y: f1(y), 'font-size': f1((attrs && attrs.size) || fs[kind] || fs.val) }, attrs, { size: null }), parent);
      t.textContent = str; return t;
    };
    const col = spec => {
      if (spec && typeof spec === 'object' && !Array.isArray(spec) && spec.c) return spec;
      if (Array.isArray(spec)) return { c: spec.slice(0, 3), a: 1 };
      const [n, a] = String(spec).split('@');
      return { c: FX.color(n.trim()), a: a != null && isFinite(+a) ? +a : 1 };
    };
    const css = (c, mult = 1) => `rgba(${c.c[0]},${c.c[1]},${c.c[2]},${f1(clamp(c.a * mult) * 1000) / 1000})`;
    const has = n => !!FX.prop('--' + n + '-rgb', el);
    const bg = FX.color('bg'), light = (bg[0] * .299 + bg[1] * .587 + bg[2] * .114) / 255 > .55;
    const lineA = FX.num('--line-alpha', .16, el);
    // lưới luôn mảnh và nhạt hơn dữ liệu: phong cách kẻ đậm (--line-alpha .85 như Swiss) vẫn chỉ tới .35
    const gridC = { c: has('grid') ? FX.color('grid') : FX.color('fg'), a: clamp(lineA, .1, .35) };
    const trackC = { c: gridC.c, a: clamp(lineA, .1, .16) };   // rãnh nền của vành khuyên / đồng hồ: luôn nhạt
    const speed = ctx.speed || 1;
    const M = model(o);
    M.series.forEach(s => { s.color = col(s.spec); });
    const legendOn = o.legend == null || o.legend === 'auto' ? M.series.length > 1 : !!o.legend;
    const A = {
      el, o, ctx, svg, W, H, type, fs, M, measure, text, col, css, light, gridC, trackC, legendOn, pending,
      defs: S('defs', null, svg),
      ease: easing(FX.prop('--ease-out', el)),
      // thời lượng theo phong cách ÷ --fx-speed, nhưng có trần: số liệu là nội dung, vẽ quá ~2,6 s là lê thê (phong cách chậm như mau-nuoc)
      dur2: Math.min(FX.ms('--dur-2', 800, el) / speed, 1400), dur3: Math.min(FX.ms('--dur-3', 1400, el) / speed, 2000),
      stagger: o.stagger != null ? +o.stagger : FX.ms('--stagger', 80, el) * 1.5 / speed,
      delay: o.delay != null ? +o.delay : (ctx.step ? 0 : 500),
      frameIn: o.frameIn != null ? !!o.frameIn : !ctx.step,
      glow: FX.num('--glow', .35, el),
      round: FX.num('--round', 1, el),
      blur(sd) {                                          // bộ lọc làm nhoè (quầng sáng) — vùng lọc = cả biểu đồ để không bị cắt
        const id = 'fxb' + (++uid), fl = S('filter', { id, filterUnits: 'userSpaceOnUse', x: -20, y: -20, width: W + 40, height: H + 40 }, A.defs);
        S('feGaussianBlur', { stdDeviation: sd }, fl); return id;
      },
      // cỡ chữ lớn nhất để chuỗi vừa bề rộng w (số lớn giữa vành khuyên / đồng hồ)
      fit(str, kind, w, max) { const k = A.measure(str, kind, 100) / 100; return Math.max(16, Math.min(max, k ? w / k : max)); },
      neutral: has('series-neutral') ? { c: FX.color('series-neutral'), a: .85 } : { c: FX.color('fg'), a: light ? .22 : .26 },
      bgC: { c: bg, a: 1 },
      fmtFor: ref => fmtFor(o, ref),
      // Nhãn trục: CẢ TRỤC chung một đơn vị theo vạch lớn nhất (không lẫn "15 nghìn" với "5.000"); vạch 0 ghi "0"
      tickFmt(v, ticks) {
        const big = Math.max(0, ...(ticks || [v]).map(t => Math.abs(+t) || 0));
        const auto = o.format !== 'percent' && o.format !== 'vnd' && typeof o.format !== 'function';
        const compact = o.format === 'compact' || (auto && big >= 1e4);
        const base = Object.assign({}, o, { decimals: null, signed: false, format: compact ? 'compact' : o.format });
        if (!compact) return fmtFor(base, v)(v);
        if (!+v) return fmtFor(Object.assign(base, { format: 'number', decimals: 0 }), 0)(0);
        const U = /^vi/i.test(o.locale || 'vi-VN') ? UNITS.vi : UNITS.en, u = U.find(x => big >= x[0]), div = u ? u[0] : 1;
        return fmtFor(Object.assign(base, { decimals: Math.min(2, decOf(+v / div)) }), big)(v);
      },
      hiIndex(data, h) {
        if (h == null || h === false || h === 'none') return -1;
        if (h === 'last') return data.length - 1;
        if (h === 'first') return 0;
        if (h === 'max') return data.indexOf(Math.max(...data));
        if (h === 'min') return data.indexOf(Math.min(...data));
        if (typeof h === 'number') return h >= 0 && h < data.length ? h : -1;
        return M.labels.indexOf(String(h));
      },
      // Chú giải: hàng ngang ở mép trên — ô màu cạnh tên (chữ luôn màu chữ, không mang màu chuỗi)
      // legendLayout: tính chỗ trước (nhiều chuỗi → xuống nhiều dòng) để biểu đồ chừa đúng chiều cao
      legendLayout(items, x, maxW) {
        let cx = x, cy = 0; const rowH = fs.leg * 1.6, pos = [];
        for (const it of items) {
          const name = A.ellipsis(it.name, 'leg', Math.max(60, maxW - 30));
          const w = 30 + measure(name, 'leg');
          if (cx > x && cx + w > x + maxW) { cx = x; cy += rowH; }
          pos.push({ it, name, x: cx, dy: cy });
          cx += w + 26;
        }
        return { pos, h: cy + rowH };
      },
      legend(parent, items, x, y, maxW) {
        const g = S('g', { class: 'fx-c-legend' }, parent), L = A.legendLayout(items, x, maxW);
        for (const { it, name, x: cx, dy } of L.pos) {
          const cy = y + dy, mid = cy - fs.leg * .34;
          if (it.kind === 'line') S('rect', { x: cx, y: mid - 2, width: 20, height: 4, rx: 2, fill: css(it.color) }, g);
          else S('rect', { x: cx + 3, y: mid - 7, width: 14, height: 14, rx: 3 * A.round, fill: css(it.color) }, g);
          text(g, 'leg', cx + 28, cy, name);
        }
        return { g, h: L.h };
      },
      // Cắt chữ quá dài cho vừa bề rộng w, thêm "…" (tên đầy đủ vẫn nằm trong aria-label)
      ellipsis(str, kind, w, size) {
        str = String(str);
        if (measure(str, kind, size) <= w) return str;
        const gs = FX.graphemes ? FX.graphemes(str) : Array.from(str);
        let lo = 0, hi = gs.length;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (measure(gs.slice(0, mid).join('').trimEnd() + '…', kind, size) <= w) lo = mid; else hi = mid - 1; }
        return lo ? gs.slice(0, lo).join('').trimEnd() + '…' : '…';
      },
      // Chia nhãn dài thành tối đa 2 dòng vừa bề rộng w
      wrap(str, w, kind) {
        if (measure(str, kind) <= w) return [str];
        const words = str.split(/\s+/); let a = '', lines = [];
        for (const wd of words) { const t = a ? a + ' ' + wd : wd; if (measure(t, kind) > w && a) { lines.push(a); a = wd; } else a = t; }
        lines.push(a);
        return lines.length > 2 ? [lines[0], lines.slice(1).join(' ')] : lines;
      }
    };
    return A;
  }

  // ---------- 7a. ĐƯỜNG · VÙNG · ĐƯỜNG MINI ----------
  function buildLine(A) {
    const { svg, W, H, o, M, fs } = A;
    const spark = A.type === 'sparkline', area = A.type === 'area' || (spark && !!o.area);
    const n = M.n, ns = M.series.length;
    if (!M.len) return [];
    // mỗi chuỗi có thể ngắn hơn trục (vd "Thực tế" mới tới tháng 8, "Kế hoạch" đủ 12 tháng) → dùng điểm cuối CỦA CHUỖI
    const lastI = M.series.map(s => s.data.length - 1), lastV = M.series.map(s => s.data[s.data.length - 1]);
    const grid = o.grid != null ? !!o.grid : !spark, axis = o.axis != null ? !!o.axis : !spark;
    const xl = o.xLabels != null ? !!o.xLabels : !spark;
    let show = o.showValues || (spark ? 'none' : 'end');
    const sw = +o.stroke || (spark ? 3 : 4), dotR = +o.dotSize || (spark ? 4.5 : 7);
    const hiI = ns === 1 ? A.hiIndex(M.series[0].data, o.highlight !== undefined ? o.highlight : (spark ? null : 'last')) : -1;
    const L0 = lastI[0];
    const anns = Array.isArray(o.annotations) ? o.annotations : [];
    const sc = scale(M.all.concat(anns.filter(a => a.y != null).map(a => +a.y)), o, false, spark);
    const ticks = axis || grid ? sc.ticks : [];
    // "all" mà điểm quá dày (nhãn số chồng nhau) → chỉ ghi số cuối
    if (show === 'all' && n > 1) {
      const wmax = Math.max(...M.series.flatMap(s => s.data.map(v => A.measure(A.fmtFor(v)(v), 'val'))));
      if (wmax + 8 > W * .88 / (n - 1)) { warnOnce('chart: showValues "all" — điểm quá dày, nhãn số sẽ chồng nhau → chỉ ghi số cuối'); show = 'end'; }
    }

    // ----- lề: chừa chỗ cho nhãn trục, chú giải, nhãn giá trị -----
    const tickTxt = ticks.map(v => A.tickFmt(v, ticks));
    const padL = axis && ticks.length ? Math.max(...tickTxt.map(t => A.measure(t, 'tick'))) + 16 : (spark ? dotR + 3 : 4);
    const legX = padL > 8 ? padL : 0, legItems = M.series.map(s => ({ name: s.name, color: s.color, kind: 'line' }));
    const legH = A.legendOn ? A.legendLayout(legItems, legX, W - legX).h + 14 : 0;   // chú giải nhiều dòng → chừa đủ
    const padT = spark ? dotR + 3 : legH + (show !== 'none' ? fs.val + 26 : 14);
    const padB = spark ? dotR + 3 : xl ? fs.cat + 20 : 10;
    const endRight = show === 'end' && ns > 1;
    const lastTxt = M.series.map((s, i) => A.fmtFor(lastV[i])(lastV[i]));
    const SWW = 16;                                      // ô màu nhỏ trước số cuối mỗi chuỗi (biết số nào của đường nào khi nhãn bị dời)
    const padR = endRight ? Math.max(...lastTxt.map(t => A.measure(t, 'val'))) + dotR + 18 + SWW : (spark ? dotR + 3 : 8);
    const catW = xl ? M.labels.map(t => A.measure(t, 'cat')) : [];
    const inL = spark ? 0 : Math.max(dotR + 2, xl ? catW[0] / 2 - padL + 2 : 0);
    const inR = spark ? 0 : Math.max(dotR + 2, xl ? catW[n - 1] / 2 - padR + 2 : 0);
    const x0 = padL + inL, x1 = W - padR - inR, yB = H - padB, yT = Math.min(padT, yB - 20);   // khung quá thấp: không lộn ngược
    const X = i => (n > 1 ? x0 + (x1 - x0) * i / (n - 1) : (x0 + x1) / 2);
    const Y = v => yB - (v - sc.lo) / ((sc.hi - sc.lo) || 1) * (yB - yT);
    const tracks = [], frame = [];
    if (!spark && yB - yT < 60) warnOnce('chart: khung quá thấp — chú giải/nhãn chiếm gần hết chỗ vẽ (tăng chiều cao khung hoặc bớt chuỗi)');
    // vùng vẽ thấp → vạch trục thưa bớt để số trên trục không chồng nhau
    const tk = ticks.length > 1 ? Math.max(1, Math.ceil(fs.tick * 1.3 / Math.abs(Y(ticks[1]) - Y(ticks[0])))) : 1;

    // ----- khung: lưới, nhãn trục, nhãn danh mục, chú giải -----
    const gF = S('g', { class: 'fx-c-frame', visibility: o.frame === false ? 'hidden' : null }, svg);
    if (grid) ticks.forEach((v, i) => {
      if (i % tk) return;
      const y = f1(Y(v)), ln = S('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: A.css(A.gridC, v === 0 && sc.lo < 0 ? 2 : 1), 'stroke-width': 1 }, gF);
      frame.push({ el: ln, a: padL, b: W - padR });
    });
    if (axis) ticks.forEach((v, i) => { if (!(i % tk)) frame.push({ el: A.text(gF, 'tick', padL - 14, Y(v) + fs.tick * .35, tickTxt[i], { 'text-anchor': 'end' }) }); });
    if (xl) {
      const gap = n > 1 ? (x1 - x0) / (n - 1) : 1e9, k = Math.max(1, Math.ceil((Math.max(...catW) + 18) / gap));
      M.labels.forEach((lab, i) => {
        if (i % k && i !== n - 1) return;
        if (i === n - 1 && i % k && X(i) - X(i - (i % k)) < (catW[i] + catW[i - (i % k)]) / 2 + 12) return;
        frame.push({ el: A.text(gF, 'cat', X(i), yB + fs.cat + 14, lab, { 'text-anchor': 'middle', class: 'fx-c-cat' + (i === hiI && !spark ? ' hl' : '') }) });
      });
    }
    if (A.legendOn) frame.push({ el: A.legend(gF, legItems, legX, fs.leg, W - legX).g });

    // ----- chú thích: đường mốc ngang {y}, vạch dọc {x}, ghi chú tại điểm {at} -----
    const gA = S('g', { class: 'fx-c-ann' }, svg), passAnn = [];
    anns.forEach(a => {
      if (a.y != null) {
        const y = f1(Y(+a.y)), c = A.col(a.color || 'fg@.55'), right = a.align === 'right';
        const ln = S('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: A.css(c), 'stroke-width': 2, 'stroke-dasharray': '8 8' }, gA);
        const t = A.text(gA, 'ann', right ? W - padR : x0 + 4, y - 10, a.text != null ? a.text : A.fmtFor(+a.y)(+a.y), { 'text-anchor': right ? 'end' : 'start' });
        tracks.push({ at: A.delay, dur: A.dur2, fn: e => { set(ln, 'x2', f1(padL + (W - padR - padL) * e)); op(t, e); } });
      } else {
        const i = +(a.x != null ? a.x : a.at), si = +a.series || 0, s = M.series[si];
        if (!(i >= 0 && i < n) || !s) return;
        const g = S('g', null, gA), x = X(i);
        if (a.x != null) {
          S('line', { x1: f1(x), x2: f1(x), y1: yT - 6, y2: yB, stroke: A.css(A.col(a.color || 'fg@.35')), 'stroke-width': 1.5 }, g);
          const right = x > W * .72;
          A.text(g, 'ann', right ? x - 10 : x + 10, yT + fs.ann * .4, a.text || '', { 'text-anchor': right ? 'end' : 'start' });
        } else {
          if (i > lastI[si]) return;                     // chuỗi chưa có số liệu tại mốc này
          const lifted = show === 'all' || (i === hiI && hiI !== L0 && show !== 'none') || (i === lastI[si] && show === 'end' && ns === 1);
          const y = Y(s.data[i]) - (lifted ? fs.val + 14 : 0);   // điểm đã có nhãn số → đặt ghi chú cao hơn nhãn
          S('line', { x1: f1(x), x2: f1(x), y1: f1(y - dotR - 4), y2: f1(y - dotR - 16), stroke: A.css(A.col('fg@.5')), 'stroke-width': 1.5 }, g);
          A.text(g, 'ann', x, y - dotR - 24, a.text || '', { 'text-anchor': 'middle' });
        }
        passAnn.push({ g, x, si });
      }
    });

    // ----- các chuỗi -----
    const gS = S('g', { class: 'fx-c-series' }, svg), gM = S('g', { class: 'fx-c-marks' }, svg), gL = S('g', { class: 'fx-c-labels' }, svg);
    const base = Y(clamp(0, sc.lo, sc.hi));
    const glowOn = o.glow != null ? !!o.glow : (!spark && !A.light && ns === 1 && A.glow >= .2);
    const ringC = A.css(A.bgC, A.light ? .95 : .9);
    // nhãn cuối của nhiều chuỗi (cùng kết thúc ở mốc cuối): tránh chồng nhau (dời dọc tối thiểu), không tràn khung;
    // quá nhiều chuỗi không đủ chỗ → chỉ ghi số của chuỗi đầu
    const endDy = M.series.map(() => 0), endOn = M.series.map(s => s.data.length > 0);
    if (endRight) {
      const gapY = fs.val + 4, minY = legH + fs.val * .5, maxY = H - fs.val * .6;
      const order = M.series.map((s, i) => ({ i, y: Y(lastV[i]) })).filter(r => lastI[r.i] === n - 1).sort((a, b) => a.y - b.y);
      for (let j = 1; j < order.length; j++) if (order[j].y - order[j - 1].y < gapY) order[j].y = order[j - 1].y + gapY;
      if (order.length && order[order.length - 1].y > maxY) {
        order[order.length - 1].y = maxY;
        for (let j = order.length - 2; j >= 0; j--) order[j].y = Math.min(order[j].y, order[j + 1].y - gapY);
      }
      if (order.length && order[0].y < minY) {
        warnOnce('chart: quá nhiều chuỗi để ghi số cuối từng đường → chỉ ghi số của chuỗi đầu (nên ≤ 4 chuỗi)');
        order.forEach(r => { if (r.i) endOn[r.i] = false; });
        order.length = 0;
      }
      order.forEach(r => { endDy[r.i] = r.y - Y(lastV[r.i]); });
    }
    M.series.forEach((s, si) => {
      if (!s.data.length) return;
      const ln = lastI[si];
      const P = s.data.map((v, i) => [X(i), Y(v)]), c = curve(P, o.curve || 'smooth'), col = s.color;
      const lw = si === 0 ? sw : Math.max(3, sw - .5);
      let clip = null;
      if (area && (si === 0 || o.areaAll)) {
        const id = 'fxc' + (++uid), fa = f1((o.fillAlpha != null ? +o.fillAlpha : .26) * col.a * 100) / 100;
        // vùng tô đậm ở phía xa gốc 0, nhạt dần về đường 0 — đúng cả khi số âm (vùng nằm dưới 0) hay lẫn âm dương
        const fb = clamp((base - yT) / ((yB - yT) || 1));
        const gr = S('linearGradient', { id: id + 'g', x1: 0, x2: 0, y1: yT, y2: yB, gradientUnits: 'userSpaceOnUse' }, A.defs);
        if (fb > 0) S('stop', { offset: 0, 'stop-color': `rgb(${col.c})`, 'stop-opacity': fa }, gr);
        S('stop', { offset: f1(fb * 1000) / 1000, 'stop-color': `rgb(${col.c})`, 'stop-opacity': 0 }, gr);
        if (fb < 1) S('stop', { offset: 1, 'stop-color': `rgb(${col.c})`, 'stop-opacity': fa }, gr);
        clip = S('rect', { x: x0 - sw, y: 0, width: 0, height: H }, S('clipPath', { id: id + 'c' }, A.defs));
        S('path', { d: c.d + `L${f1(P[ln][0])},${f1(base)}L${f1(P[0][0])},${f1(base)}Z`, fill: `url(#${id}g)`, 'clip-path': `url(#${id}c)` }, gS);
      }
      const dash = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 2', 'stroke-dashoffset': 1 };
      const under = [];
      if (o.onPhoto) under.push(S('path', Object.assign({ d: c.d, stroke: A.css(A.bgC, .45), 'stroke-width': lw + 6 }, dash), gS));
      if (glowOn) under.push(S('path', Object.assign({ d: c.d, stroke: A.css(col, clamp(A.glow * 1.6)), 'stroke-width': lw * 2.2, filter: `url(#${A.blur(7)})` }, dash), gS));
      const line = S('path', Object.assign({ d: c.d, stroke: A.css(col), 'stroke-width': lw, class: 'fx-c-line' }, dash), gS);

      // điểm dữ liệu (dots) + nhãn từng điểm (showValues:'all')
      const dots = (o.dots || show === 'all') ? P.map(p => S('circle', { cx: f1(p[0]), cy: f1(p[1]), r: f1(dotR * .72), fill: A.css(col, 1 / col.a), stroke: ringC, 'stroke-width': 2.5, opacity: 0 }, gM)) : [];
      const fmtS = s.data.map(v => A.fmtFor(v));
      const ptLab = show === 'all' ? P.map((p, i) => A.text(gL, 'val', p[0], p[1] - dotR - 12, fmtS[i](s.data[i]), { 'text-anchor': 'middle', opacity: 0 })) : [];
      // điểm nhấn (highlight) + vòng toả nhịp
      let hiDot = null, pulse = null, hiLab = null;
      if (si === 0 && hiI >= 0) {
        const p = P[hiI];
        pulse = S('circle', { cx: f1(p[0]), cy: f1(p[1]), r: dotR, fill: 'none', stroke: A.css(col, 1 / col.a), 'stroke-width': 2.5, class: 'fx-c-pulse' }, gM);
        if (hiI !== ln) {
          hiDot = S('circle', { cx: f1(p[0]), cy: f1(p[1]), r: dotR, fill: A.css(col, 1 / col.a), stroke: ringC, 'stroke-width': 3, opacity: 0 }, gM);
          if (show !== 'none' && show !== 'all') hiLab = A.text(gL, 'hl', p[0], p[1] - dotR - 14, fmtS[hiI](s.data[hiI]), { 'text-anchor': 'middle', opacity: 0 });
        }
      }
      // đầu bút: chấm chạy theo nét vẽ, ở lại làm chấm cuối
      const head = (show === 'end' || spark || o.dots || hiI === ln) && !(spark && o.dot === false)
        ? S('circle', { r: dotR, fill: A.css(col, 1 / col.a), stroke: ringC, 'stroke-width': spark ? 2 : 3, visibility: 'hidden' }, gM) : null;
      // nhãn giá trị chạy theo đầu bút (đếm số đồng bộ với nét vẽ)
      const lastFmt = fmtS[ln];
      // chuỗi kết thúc sớm (vd "Thực tế" tới T8): số cuối ghi trên/dưới điểm cuối, về phía KHÔNG có đường khác
      const early = endRight && ln < n - 1;
      let earlyBelow = false;
      if (early) {
        const oth = M.series.filter((t, j) => j !== si && t.data.length > ln).map(t => Y(t.data[ln]));
        earlyBelow = oth.length > 0 && oth.reduce((a, b) => a + b, 0) / oth.length < Y(s.data[ln]);
      }
      const hk = ns === 1 && hiI === ln ? 'hl' : 'val';
      let labW = show === 'end' && !spark ? A.measure(lastTxt[si], hk) : 0, labSz = fs[hk];
      if (labW > W - 4 && !endRight) { labSz *= (W - 4) / labW; labW = W - 4; }   // khung rất hẹp: số cuối thu nhỏ cho vừa
      const headLab = show === 'end' && !spark && endOn[si] ? A.text(gL, hk, 0, 0, '', { 'text-anchor': endRight && !early ? 'start' : 'middle', visibility: 'hidden', size: labSz }) : null;
      const swatch = headLab && endRight && !early ? S('rect', { width: 11, height: 4, rx: 2, fill: A.css(col, 1 / col.a), visibility: 'hidden' }, gL) : null;
      const xe = X(ln);                                  // x của điểm cuối chuỗi này
      const valueAt = x => {
        if (ln < 1) return s.data[0];
        const u = clamp((x - x0) / ((xe - x0) || 1)) * ln, i = Math.min(ln - 1, Math.floor(u)), t = u - i;
        return o.curve === 'step' ? s.data[t < .5 ? i : i + 1] : lerp(s.data[i], s.data[i + 1], t);
      };
      const dur = o.duration != null ? +o.duration : A.dur3 * 1.3;
      tracks.push({
        at: A.delay + si * (o.seriesStagger != null ? +o.seriesStagger : 180), dur,
        fn: e => {
          for (const p of [line, ...under]) { set(p, 'stroke-dashoffset', f1((1 - e) * 1e4) / 1e4); vis(p, e > 0); }
          const h = pointAt(c, e), hx = h[0];
          if (clip) set(clip, 'width', f1(Math.max(0, hx - (x0 - sw))));
          if (head) { vis(head, e > 0); set(head, 'cx', f1(h[0])); set(head, 'cy', f1(h[1])); }
          if (headLab) {
            vis(headLab, e > 0);
            headLab.textContent = e >= 1 ? lastFmt(lastV[si]) : lastFmt(valueAt(hx));
            if (endRight && !early) {
              const ly = h[1] + fs.val * .35 + endDy[si] * e;
              set(headLab, 'x', f1(h[0] + dotR + 10 + SWW)); set(headLab, 'y', f1(ly));
              if (swatch) { vis(swatch, e > 0); set(swatch, 'x', f1(h[0] + dotR + 9)); set(swatch, 'y', f1(ly - fs.val * .35 - 2)); }
            }
            else if (early) {
              set(headLab, 'x', f1(clamp(h[0], labW / 2 + 2, W - labW / 2 - 2)));
              set(headLab, 'y', f1(earlyBelow ? h[1] + dotR + 12 + fs.val * .8 : h[1] - dotR - 12));
            } else {
              const above = h[1] - dotR - 14 > fs.val + 2 || h[1] + dotR + 14 + fs.val > yB + padB ? true : false;
              set(headLab, 'x', f1(clamp(h[0], labW / 2 + 2, W - labW / 2 - 2)));
              set(headLab, 'y', f1(above ? h[1] - dotR - 14 : h[1] + dotR + 14 + fs.val));
            }
          }
          const reveal = x => clamp((hx - x) / 26 + 1);
          dots.forEach((d, i) => op(d, reveal(P[i][0])));
          ptLab.forEach((t, i) => op(t, reveal(P[i][0])));
          if (hiDot) op(hiDot, reveal(P[hiI][0]));
          if (hiLab) op(hiLab, reveal(P[hiI][0]));
          if (pulse) pulse.classList.toggle('on', e > 0 && hx >= P[hiI][0] - .5 && (hiI !== ln || e >= 1));
          passAnn.forEach(a => { if (a.si === si) op(a.g, reveal(a.x)); });
        }
      });
    });
    // khung hiện dần (lưới kẻ từ trái sang, chữ mờ dần vào) — tắt khi biểu đồ chờ nhịp bấm
    if (A.frameIn && o.frame !== false) tracks.push({ at: 0, dur: A.dur2, fn: e => frame.forEach(f => (f.b != null ? set(f.el, 'x2', f1(f.a + (f.b - f.a) * e)) : op(f.el, e))) });
    A.aria = `Biểu đồ ${spark ? 'mini' : A.type === 'area' ? 'vùng' : 'đường'}: ` + ariaData(A);
    return tracks;
  }
  // mô tả số liệu cho trình đọc màn hình (tối đa 60 mốc mỗi chuỗi — 1.000 điểm thì tóm tắt)
  function ariaData(A) {
    const { M } = A;
    return M.series.map(s => (s.name ? s.name + ' — ' : '') + s.data.slice(0, 60).map((v, i) => M.labels[i] + ': ' + A.fmtFor(v)(v)).join('; ') +
      (s.data.length > 60 ? `; … (${s.data.length} mốc, cuối: ${A.fmtFor(s.data[s.data.length - 1])(s.data[s.data.length - 1])})` : '')).join(' | ');
  }

  // ---------- 7b. CỘT ĐỨNG (bar) · THANH NGANG (hbar) ----------
  function buildBars(A) {
    const { svg, W, H, o, M, fs } = A;
    const horiz = A.type === 'hbar', n = M.n, ns = M.series.length;
    if (!M.len) return [];
    const anns = (Array.isArray(o.annotations) ? o.annotations : []).filter(a => a.y != null);
    const sc = scale(M.all.concat(anns.map(a => +a.y)), o, true);
    const hiI = A.hiIndex(M.series[0].data, o.highlight);
    const fewer = hiI >= 0 ? 'highlight' : ns === 1 ? 'max' : 'none';   // không ghi được số mọi cột → cột nhấn / cột cao nhất
    let show = o.showValues || (n * ns <= 16 ? 'all' : fewer), labK = 1;   // labK: thu nhỏ nhãn số khi cột hẹp
    const emph = o.emphasis != null ? !!o.emphasis : hiI >= 0 && ns === 1;
    const r = o.radius != null ? +o.radius : 6 * A.round;
    const fmtV = M.series.map(s => s.data.map(v => A.fmtFor(v)));
    const valW = Math.max(0, ...M.series.flatMap((s, si) => s.data.map((v, i) => A.measure(fmtV[si][i](v), i === hiI ? 'hl' : 'val'))));
    const legItems = M.series.map(s => ({ name: s.name, color: s.color, kind: 'box' }));
    const legH = A.legendOn ? A.legendLayout(legItems, 0, W).h + 14 : 0;
    if (show === 'all') {                                 // ước lượng trước: nhãn số có vừa không (≥ 16px cột đứng · ≥ 14px thanh ngang)
      const room = horiz ? (H - legH - fs.tick - 16) / n / ns * .95 : W / n / ns - 10;
      if (horiz ? fs.val * Math.min(1, room / fs.val) < 14 : valW + 10 > room + 10 && fs.val * room / valW < 16) show = fewer;
    }
    // không ghi được số nào (nhiều chuỗi, nhiều cột, không có cột nhấn) và người dùng không chủ ý tắt số
    // → bật trục số + lưới để người xem vẫn đọc được giá trị (biểu đồ không số, không trục = vô nghĩa)
    const autoAx = show === 'none' && !o.showValues;
    const axis = o.axis != null ? !!o.axis : autoAx, grid = o.grid != null ? !!o.grid : autoAx;
    const tracks = [], frame = [];
    const gF = S('g', { class: 'fx-c-frame', visibility: o.frame === false ? 'hidden' : null }, svg), gB = S('g', { class: 'fx-c-bars' }, svg), gL = S('g', { class: 'fx-c-labels' }, svg);
    const colorOf = (si, i) => (emph && ns === 1 ? (i === hiI ? M.series[0].color : A.neutral) : M.series[si].color);
    const tickTxt = axis || grid ? sc.ticks.map(v => A.tickFmt(v, sc.ticks)) : [];
    const hlCat = i => 'fx-c-cat' + (i === hiI && emph ? ' hl' : '');
    let geo;                                              // mỗi thanh: {x, y, w, len, lab:{...}}

    if (!horiz) {
      const padL = axis ? Math.max(...tickTxt.map(t => A.measure(t, 'tick'))) + 16 : 0;
      const slot = (W - padL) / n;
      if (show === 'all' && valW + 10 > slot / ns) {     // nhãn số rộng hơn cột → thu nhỏ; quá nhỏ thì chỉ ghi số của cột nhấn / cột cao nhất
        labK = (slot / ns - 10) / valW;
        if (fs.val * labK < 16) { show = fewer; labK = 1; }
      }
      // tên cột: xuống tối đa 2 dòng; vẫn không vừa (nhiều cột, tên dài) → thưa bớt: cứ k cột ghi 1 tên,
      // luôn giữ tên cột nhấn (hoặc cột cuối)
      let lines = M.labels.map(t => A.wrap(t, slot - 14, 'cat')), kCat = 1;
      if (lines.some(ls => ls.some(t => A.measure(t, 'cat') > slot - 6))) {
        kCat = Math.max(1, Math.ceil((Math.max(...M.labels.map(t => A.measure(t, 'cat'))) + 16) / slot));
        lines = M.labels.map(t => [A.ellipsis(t, 'cat', kCat * slot - 16)]);
      }
      const anchorI = hiI >= 0 ? hiI : n - 1, catOn = i => (i - anchorI) % kCat === 0;
      const nl = Math.max(1, ...lines.map(l => l.length));
      // cột âm có nhãn số nằm DƯỚI đầu cột → chừa thêm một hàng trước tên cột (không đè nhau)
      const negRoom = show !== 'none' && sc.lo < 0 ? fs.val + 12 : 0;
      const padT = legH + (show !== 'none' ? (show === 'all' || hiI < 0 ? fs.val : fs.hl) + 18 : 10);
      const padB = (o.xLabels === false ? 8 : nl * fs.cat * 1.25 + 16) + negRoom;
      const yB = H - padB, yT = Math.min(padT, yB - 20), Y = v => yB - (v - sc.lo) / ((sc.hi - sc.lo) || 1) * (yB - yT), y0 = Y(clamp(0, sc.lo, sc.hi));
      const bw = Math.min(+o.barWidth || 72, slot * .58 / ns), gapS = ns > 1 ? Math.min(8, bw * .15) : 0, gw = bw * ns + gapS * (ns - 1);
      const cx = i => padL + slot * (i + .5);
      const tk = sc.ticks.length > 1 ? Math.max(1, Math.ceil(fs.tick * 1.3 / Math.abs(Y(sc.ticks[1]) - Y(sc.ticks[0])))) : 1;   // trục thấp → thưa vạch
      if (grid) sc.ticks.forEach((v, i) => { if (i % tk) return; const y = f1(Y(v)); frame.push({ el: S('line', { x1: padL, x2: W, y1: y, y2: y, stroke: A.css(A.gridC), 'stroke-width': 1 }, gF), a: padL, b: W }); });
      if (axis) sc.ticks.forEach((v, i) => { if (!(i % tk)) frame.push({ el: A.text(gF, 'tick', padL - 14, Y(v) + fs.tick * .35, tickTxt[i], { 'text-anchor': 'end' }) }); });
      if (o.baseline !== false) frame.push({ el: S('line', { x1: padL, x2: W, y1: f1(y0), y2: f1(y0), stroke: A.css(A.gridC, 2.2), 'stroke-width': 1.5 }, gF), a: padL, b: W });
      if (o.xLabels !== false) lines.forEach((ls, i) => catOn(i) && ls.forEach((t, j) => {
        const tw = A.measure(t, 'cat') / 2 + 2;             // tên ở cột sát mép: không tràn ra ngoài khung
        frame.push({ el: A.text(gF, 'cat', clamp(cx(i), tw, W - tw), yB + negRoom + fs.cat + 8 + j * fs.cat * 1.25, t, { 'text-anchor': 'middle', class: hlCat(i) }) });
      }));
      geo = (si, i, v) => ({ x: cx(i) - gw / 2 + si * (bw + gapS), y: y0, w: bw, len: y0 - Y(v),
        lab: (len, tw) => (len >= 0 ? [cx(i) - gw / 2 + si * (bw + gapS) + bw / 2, y0 - len - 12] : [cx(i) - gw / 2 + si * (bw + gapS) + bw / 2, y0 - len + fs.val + 8]), anchor: 'middle' });
    } else {
      const padB = axis ? fs.tick + 16 : 4;
      const yT = legH, yB = H - padB, rowH = (yB - yT) / n;
      // nhiều thanh trong khung thấp: chữ tên thu nhỏ theo hàng (≥ 12px) — nên ≤ 12 thanh
      const cs = Math.min(fs.cat, Math.max(12, rowH * .8));
      if (cs < fs.cat) warnOnce('chart: hbar quá nhiều thanh cho chiều cao khung → chữ bị thu nhỏ (nên ≤ 12 thanh hoặc khung cao hơn)');
      const catW0 = Math.max(...M.labels.map(t => A.measure(t, 'cat', cs)));
      let pos = o.labelPos || (catW0 <= W * .3 ? 'left' : 'top');
      if (pos === 'top' && rowH < cs + 26) pos = 'left';  // hàng quá thấp để đặt tên phía trên → bên trái (tên dài cắt "…")
      const catW = pos === 'left' ? Math.min(catW0, W * .38) : catW0;
      if (show === 'all' && fs.val > rowH / ns * .95) {   // hàng thấp → nhãn số nhỏ lại; quá nhỏ thì chỉ ghi số thanh nhấn / dài nhất
        labK = rowH / ns * .95 / fs.val;
        if (fs.val * labK < 14) { show = fewer; labK = 1; }
      }
      const padL = pos === 'left' ? catW + 20 : 0, padR = show !== 'none' ? valW * (show === 'all' ? labK : 1) + 18 : 8;
      // giá trị âm: chừa chỗ bên trái thanh cho nhãn số (không đè lên tên danh mục)
      const negW = show !== 'none' && sc.lo < 0 ? Math.max(0, ...M.series.flatMap((s, si) => s.data.map((v, i) => (v < 0 ? A.measure(fmtV[si][i](v), i === hiI ? 'hl' : 'val') + 14 : 0)))) : 0;
      const pl = padL + negW;
      const X = v => pl + (v - sc.lo) / ((sc.hi - sc.lo) || 1) * (W - padR - pl), x0 = X(clamp(0, sc.lo, sc.hi));
      const room = pos === 'top' ? rowH - cs - 14 : rowH;
      const bh = Math.max(4, Math.min(+o.barWidth || (pos === 'top' ? 32 : 44), room * .66 / ns)), gapS = ns > 1 ? Math.min(6, bh * .15) : 0, gh = bh * ns + gapS * (ns - 1);
      const top = i => (pos === 'top' ? yT + rowH * i + cs + 12 + (room - gh) / 2 : yT + rowH * i + (rowH - gh) / 2);
      // tên phía trên thanh: bắt đầu ở gốc 0; có số âm (gốc nằm giữa) → bắt đầu từ mép trái; dài quá thì cắt "…"
      const tx = sc.lo < 0 ? 0 : x0;
      // số trục ngang rộng hơn khoảng cách vạch → thưa bớt
      const tk = sc.ticks.length > 1 && tickTxt.length ? Math.max(1, Math.ceil((Math.max(...tickTxt.map(t => A.measure(t, 'tick'))) + 14) / Math.abs(X(sc.ticks[1]) - X(sc.ticks[0])))) : 1;
      if (grid) sc.ticks.forEach((v, i) => { if (i % tk) return; const x = f1(X(v)); frame.push({ el: S('line', { x1: x, x2: x, y1: yT, y2: yB, stroke: A.css(A.gridC), 'stroke-width': 1 }, gF) }); });
      if (axis) sc.ticks.forEach((v, i) => { if (i % tk) return; const tw = A.measure(tickTxt[i], 'tick') / 2 + 2; frame.push({ el: A.text(gF, 'tick', clamp(X(v), tw, W - tw), H - 4, tickTxt[i], { 'text-anchor': 'middle' }) }); });
      if (o.baseline !== false) frame.push({ el: S('line', { x1: f1(x0), x2: f1(x0), y1: yT, y2: yB, stroke: A.css(A.gridC, 2.2), 'stroke-width': 1.5 }, gF) });
      M.labels.forEach((t, i) => frame.push({ el: pos === 'left'
        ? A.text(gF, 'cat', padL - 16, top(i) + gh / 2 + cs * .36, A.ellipsis(t, 'cat', catW, cs), { 'text-anchor': 'end', class: hlCat(i), size: cs })
        : A.text(gF, 'cat', tx, top(i) - 12, A.ellipsis(t, 'cat', W - tx - 12, cs), { 'text-anchor': 'start', class: hlCat(i), size: cs }) }));
      const lsz = fs.val * (show === 'all' ? labK : 1);
      geo = (si, i, v) => ({ x: x0, y: top(i) + si * (bh + gapS), w: bh, len: X(v) - x0,
        lab: len => [x0 + len + (len >= 0 ? 12 : -12), top(i) + si * (bh + gapS) + bh / 2 + lsz * .36], anchor: v >= 0 ? 'start' : 'end' });
    }
    if (A.legendOn) frame.push({ el: A.legend(gF, legItems, 0, fs.leg, W).g });

    const dur = o.duration != null ? +o.duration : A.dur3;
    // nhiều cột: rút độ trễ nối đuôi để cả lượt mọc không quá ~1 nhịp --dur-3 (40 cột không phải chờ 6 giây)
    const stg = Math.min(A.stagger, A.dur3 / Math.max(1, n - 1 + (ns - 1) * .5));
    M.series.forEach((s, si) => s.data.forEach((v, i) => {
      const g = geo(si, i, v), c = v < 0 && o.negColor ? A.col(o.negColor) : colorOf(si, i), isHi = i === hiI;
      const bar = S('path', { d: '', fill: A.css(c) }, gB);
      const showLab = show === 'all' || (show === 'highlight' && isHi) || (show === 'max' && v === Math.max(...s.data));
      const lk = isHi && emph ? 'hl' : 'val', lsz = fs[lk] * (show === 'all' ? labK : 1);
      const lab = showLab ? A.text(gL, lk, 0, 0, '', { 'text-anchor': g.anchor, size: lsz }) : null;
      const lw = lab ? A.measure(fmtV[si][i](v), lk, lsz) / 2 + 2 : 0;
      const f = fmtV[si][i];
      tracks.push({
        at: A.delay + i * stg + si * stg * .5, dur,
        fn: e => {
          const len = g.len * e;
          set(bar, 'd', barD(g.x, g.y, g.w, len, r, horiz) || 'M0,0');
          vis(bar, e > 0);
          if (lab) {
            const [lx, ly] = g.lab(len);
            set(lab, 'x', f1(horiz ? lx : clamp(lx, lw, W - lw))); set(lab, 'y', f1(horiz ? clamp(ly, lsz, H - lsz * .25) : ly));
            lab.textContent = f(e >= 1 ? v : v * e); op(lab, clamp(e * 3));
          }
        }
      });
    }));
    anns.forEach(a => {                                   // đường mục tiêu (chỉ cho cột đứng)
      if (horiz) return;
      const y = parseFloat(geo(0, 0, +a.y).y - geo(0, 0, +a.y).len), c = A.col(a.color || 'fg@.55');
      const ln = S('line', { x1: 0, x2: W, y1: f1(y), y2: f1(y), stroke: A.css(c), 'stroke-width': 2, 'stroke-dasharray': '8 8' }, gL);
      const t = A.text(gL, 'ann', W, y - 10, a.text != null ? a.text : A.fmtFor(+a.y)(+a.y), { 'text-anchor': 'end' });
      tracks.push({ at: A.delay, dur: A.dur2, fn: e => { set(ln, 'x2', f1(W * e)); op(t, e); } });
    });
    if (A.frameIn && o.frame !== false) tracks.push({ at: 0, dur: A.dur2, fn: e => frame.forEach(f => (f.b != null ? set(f.el, 'x2', f1(f.a + (f.b - f.a) * e)) : op(f.el, e))) });
    A.aria = `Biểu đồ ${horiz ? 'thanh ngang' : 'cột'}: ` + ariaData(A);
    return tracks;
  }

  // ---------- 7c. VÀNH KHUYÊN (donut) ----------
  function buildDonut(A) {
    const { svg, W, H, o, M, fs } = A;
    const vals0 = M.series[0].data.map(v => Math.max(0, v));
    if (!vals0.length) return [];
    const legOn = o.legend !== false, lv = o.legendValue || 'percent';
    const fmtP = p => fmtFor({ format: 'percent', decimals: o.decimals != null ? o.decimals : decOf(Math.round(p * 10) / 10) > 0 ? 1 : 0 }, p)(p);
    const rowMax = fs.cat * 1.9, minR = Math.min(W, H) * .25;
    const legTxtOf = (v, pct, lv) => v.map((x, i) => lv === 'none' ? '' : lv === 'value' ? A.fmtFor(x)(x) : lv === 'both' ? `${A.fmtFor(x)(x)} · ${fmtP(pct[i])}` : fmtP(pct[i]));
    const widest = arr => Math.max(0, ...arr.map(t => A.measure(t, 'hl', fs.val)));
    // Bố cục chú giải: thử bên phải (khung ngang) rồi bên dưới. Khung hẹp mà số dài ("5,2 tỷ · 56,5%") → mỗi mục 2 dòng (tên / số).
    // Nhiều phần quá không đủ hàng → gộp các phần cuối thành "Khác"; tên quá dài → cắt "…" (tên đủ vẫn trong aria-label).
    // Mục tiêu: không bao giờ tràn khung, không chồng chữ.
    const plan = (side, lv) => {
      let v = vals0.slice(), lab = M.labels.slice(0, v.length), hi = A.hiIndex(vals0, o.highlight), merged = 0;
      const s0 = v.reduce((a, b) => a + b, 0), valW0 = widest(legTxtOf(v, v.map(x => x / (s0 || 1) * 100), lv));
      const stack = legOn && !side && lv !== 'none' && W - (52 + valW0) < 70;
      const rMin = stack ? fs.cat * 1.2 + fs.val * 1.15 : fs.cat * 1.32, tail = stack ? fs.val * 1.4 : fs.cat * .3;
      const maxRows = !legOn ? Infinity : Math.max(2, 1 + Math.floor(side ? (H - 8 - fs.cat * 1.1) / rMin : (H - 2 * minR - 36 - fs.cat * .8 - tail) / rMin));
      if (v.length > maxRows) {
        const keep = maxRows - 1; merged = v.length - keep;
        v = v.slice(0, keep).concat(v.slice(keep).reduce((a, b) => a + b, 0));
        lab = lab.slice(0, keep).concat(o.otherLabel || 'Khác');
        if (hi >= keep) hi = -1;
      }
      const sum = v.reduce((a, b) => a + b, 0), pct = v.map(x => x / (sum || 1) * 100);
      const legTxt = legTxtOf(v, pct, lv), valW = widest(legTxt);
      const fixed = stack ? 30 : 30 + 22 + valW;
      let nameW = Math.max(...lab.map(t => A.measure(t, 'cat'))) * 1.04;   // ×1.04: tên phần nhấn in đậm hơn
      if (legOn && side) { const room = W - 2 * Math.min(H / 2 - 8, W * .2) - 56 - fixed; if (room < 60) return null; nameW = Math.min(nameW, room); }
      else if (legOn) nameW = Math.min(nameW, W - fixed);
      const names = lab.map(t => A.ellipsis(t, 'cat', nameW / 1.04));
      return { v, lab, names, hi, sum, pct, legTxt, valW, nameW, merged, stack, rMin, tail };
    };
    let side = legOn && (o.legendPos ? o.legendPos === 'right' : W / H >= 1.3), P = plan(side, lv);
    if (!P) { side = false; P = plan(false, lv); }
    if (P.merged && lv === 'both') {                     // "số · %" làm phải gộp phần → bớt số, chỉ ghi % (giữ đủ các phần)
      let Q = plan(side, 'percent'), qs = side;
      if (!Q) { Q = plan(false, 'percent'); qs = false; }
      if (Q.merged < P.merged) { warnOnce('chart: donut khung nhỏ → chú giải chỉ ghi % (bỏ giá trị) để đủ chỗ cho mọi phần'); P = Q; side = qs; }
    }
    if (P.merged) warnOnce(`chart: donut có quá nhiều phần cho khung → gộp ${P.merged} phần cuối thành "${o.otherLabel || 'Khác'}" (nên ≤ 5 phần)`);
    const vals = P.v, n = vals.length, hiI = P.hi, pct = P.pct, legTxt = P.legTxt, total = P.sum || 1, stack = P.stack;
    const SLICE = ['accent', 'accent-2', 'fg@.62', 'fg@.4', 'fg@.26', 'fg@.16'];
    const colors = vals.map((_, i) => A.col((o.colors && o.colors[i]) || (o.emphasis && hiI >= 0 ? (i === hiI ? 'accent' : SLICE[Math.min(i + 2, 5)]) : SLICE[Math.min(i, 5)])));
    const itemW = stack ? 30 + Math.max(P.nameW, P.valW) : 30 + P.nameW + 22 + P.valW;
    let R, cx, cy, lx, ly, rowH = stack ? P.rMin : rowMax;
    if (!legOn) { R = Math.min(W, H) / 2 - 8; cx = W / 2; cy = H / 2; }
    else if (side) {
      rowH = clamp((H - 8 - fs.cat * 1.1) / Math.max(1, n - 1), P.rMin, rowMax);
      R = Math.min(H / 2 - 8, (W - itemW - 56) / 2);
      const tw = 2 * R + 56 + itemW, sx = Math.max(0, (W - tw) / 2);
      cx = sx + R; cy = H / 2; lx = sx + 2 * R + 56; ly = cy - (n - 1) * rowH / 2 + fs.cat * .3;
    } else {
      // vành ở trên, danh sách bên dưới: chiều cao danh sách = (n−1)·hàng + dòng đầu + đuôi (dòng số nếu 2 dòng)
      const need = r => H - 2 * r - 36 - fs.cat * .8 - P.tail;
      if (!stack && need(minR) < (n - 1) * rowH) rowH = Math.max(P.rMin, need(minR) / Math.max(1, n - 1));
      R = Math.min(W / 2 - 8, (H - 36 - fs.cat * .8 - P.tail - (n - 1) * rowH) / 2);
      cx = W / 2; cy = R + 8; lx = Math.max(0, (W - itemW) / 2); ly = 2 * R + 32 + fs.cat * .8;
    }
    R = Math.max(20, R);
    const th = +o.thickness || Math.max(14, R * .2), rm = R - th / 2 - (hiI >= 0 ? 4 : 0);
    const gap = n > 1 ? (o.gap != null ? +o.gap : 4) / rm : 0, start = -Math.PI / 2;
    let acc = start;
    const segs = vals.map((v, i) => { const a0 = acc; acc += v / total * Math.PI * 2; return { a0, a1: acc, i }; });
    S('circle', { cx: f1(cx), cy: f1(cy), r: f1(rm), fill: 'none', stroke: A.css(A.trackC), 'stroke-width': f1(th) }, svg);   // rãnh nền
    const gS = S('g', null, svg);
    const paths = segs.map(sg => S('path', { d: '', fill: 'none', stroke: A.css(colors[sg.i]), 'stroke-width': f1(sg.i === hiI ? th + 10 : th), visibility: 'hidden' }, gS));
    // số lớn ở giữa: phần được nhấn (%), hoặc tổng, hoặc center.value
    const cen = o.center === false ? false : (o.center || {});   // center:false → bỏ số giữa
    const heroV = cen.value != null ? +cen.value : hiI >= 0 ? pct[hiI] : P.sum;   // tổng thật (mọi phần = 0 → "0", không phải "1")
    const heroF = cen.value != null ? fmtFor(Object.assign({}, o, cen), heroV) : hiI >= 0 ? (p => fmtP(p)) : A.fmtFor(P.sum);
    const subTxt = !cen ? '' : cen.label != null ? String(cen.label) : hiI >= 0 ? P.lab[hiI] : (o.centerLabel || 'Tổng');
    const inner = 2 * (rm - th / 2 - (hiI >= 0 ? 5 : 0));
    const heroSize = !cen ? 0 : +cen.size || A.fit(heroF(heroV), 'hero', inner * .72, Math.min(inner * .36, 140));
    const subSize = subTxt ? A.fit(subTxt, 'sub', inner * .7, Math.max(18, heroSize * .26)) : 0;
    const subFit = subTxt ? A.ellipsis(subTxt, 'sub', inner * .8, subSize) : '';   // tên dài ("Công nghệ thông tin…") không tràn qua vành
    const hero = cen === false ? null : A.text(svg, 'hero', cx, cy + heroSize * .3 - (subTxt ? subSize * .55 : 0), '', { 'text-anchor': 'middle', size: heroSize });
    const sub = hero && subTxt ? A.text(svg, 'sub', cx, cy + heroSize * .3 + subSize * .8, subFit, { 'text-anchor': 'middle', size: subSize }) : null;
    // chú giải dạng danh sách: ô màu + tên + giá trị (khung hẹp: giá trị xuống dòng dưới tên)
    const items = [];
    if (legOn) segs.forEach((sg, i) => {
      const g = S('g', { opacity: 0 }, svg), y = ly + i * rowH;
      S('rect', { x: f1(lx), y: f1(y - fs.cat * .72), width: 16, height: 16, rx: 4 * A.round, fill: A.css(colors[i]) }, g);
      A.text(g, 'cat', lx + 30, y, P.names[i], { class: 'fx-c-cat' + (i === hiI ? ' hl' : '') });
      if (legTxt[i]) A.text(g, i === hiI ? 'hl' : 'val', stack ? lx + 30 : lx + itemW, stack ? y + fs.val * 1.15 : y, legTxt[i], { 'text-anchor': stack ? 'start' : 'end', size: fs.val });
      items.push(g);
    });
    const dur = o.duration != null ? +o.duration : A.dur3 * 1.15;
    const sweepEase = A.ease;
    const tracks = [{
      at: A.delay, dur, linear: true,
      fn: p => {
        const e = sweepEase(p), sweep = start + e * Math.PI * 2;
        segs.forEach((sg, i) => {
          const a0 = sg.a0 + gap / 2, a1 = Math.min(sg.a1 - gap / 2, sweep), on = a1 > a0 + 1e-3;
          vis(paths[i], on); if (on) set(paths[i], 'd', arcD(cx, cy, rm, a0, a1));
          if (items[i]) op(items[i], clamp((sweep - sg.a0) / .5));
        });
        if (hero) { hero.textContent = heroF(p >= 1 ? heroV : heroV * e); op(hero, clamp(p * 4)); }
        if (sub) op(sub, clamp(p * 3 - .3));
      }
    }];
    A.aria = 'Biểu đồ vành khuyên: ' + P.lab.map((l, i) => `${l}: ${legTxt[i] || A.fmtFor(vals[i])(vals[i])}`).join('; ');
    return tracks;
  }

  // ---------- 7d. ĐỒNG HỒ ĐO (gauge) ----------
  function buildGauge(A) {
    const { svg, W, H, o, M, fs } = A;
    const min = o.min != null ? +o.min : 0, max = o.max != null ? +o.max : 100;
    const v = o.value != null ? +o.value : (M.series[0].data[0] || 0);
    const frac = x => clamp((x - min) / ((max - min) || 1));
    const fo = Object.assign({}, o);
    if (fo.format == null && !fo.suffix && min === 0 && max === 100) fo.format = 'percent';
    const fmt = x => fmtFor(fo, x)(x), fmtV = fmtFor(fo, v);   // fmtV: số lẻ chốt theo giá trị đích → không nhảy khi đếm
    const spanDeg = clamp(+o.arc || 240, 60, 300), span = spanDeg * Math.PI / 180;
    const a0 = -Math.PI / 2 - span / 2, a1 = -Math.PI / 2 + span / 2;
    const below = Math.max(0, Math.sin(a0));            // phần cung thòng xuống dưới tâm (240° → 0,5R)
    const endLab = o.endLabels !== false;
    const tTxt = o.target != null ? (o.targetLabel != null ? String(o.targetLabel) : 'Mục tiêu ' + fmt(+o.target)) : '';
    const tw = tTxt ? A.measure(tTxt, 'ann') : 0, cosE = Math.abs(Math.cos(a0));
    const wEnd = endLab ? Math.max(A.measure(fmt(min), 'tick'), A.measure(fmt(max), 'tick')) : 0;
    // Chiều cao dùng = nét trên + R·(1+below) + nét dưới + các hàng chữ dưới đầu cung (số min/max, nhãn mục tiêu)
    let rows = endLab || tTxt ? fs.tick * 1.28 + 6 : 4;
    const th = +o.thickness || Math.max(12, Math.min((W - 16) / 2, (H - 12 - rows) / (1 + below + .12)) * .15);
    const fitR = () => Math.min((W - th - 16) / 2, (H - th - 4 - rows) / (1 + below),
      cosE > .05 && wEnd ? (W / 2 - 4 - wEnd / 2) / cosE : Infinity);   // số min/max ở 2 đầu cung không tràn ngang
    let R = fitR();
    // nhãn mục tiêu: đặt cạnh vạch nếu đủ chỗ (không phải thu cung quá 15%), không thì ghi ở hàng dưới cùng;
    // hàng dưới mà đụng số min/max → xuống thêm một hàng
    let tSide = false, tRow2 = false, topRoom = 0;
    if (tTxt) {
      const ta = a0 + span * frac(+o.target), c = Math.abs(Math.cos(ta)), up = Math.sin(ta) < 0;
      const Rs = c >= .3 ? (W / 2 - 4 - tw) / c - th / 2 - 18 : (H - th - 4 - rows - fs.ann - 20) / (1 + below);
      if (o.targetPos === 'side' || (o.targetPos !== 'bottom' && Rs >= R * .85)) {
        tSide = true; R = Math.min(R, Rs);
        if (c < .3 && up) topRoom = fs.ann * .5 + 22;    // vạch mục tiêu gần đỉnh cung → nhãn nằm TRÊN cung: chừa chỗ phía trên
      }
      else if (endLab && tw / 2 + 14 > R * cosE - wEnd / 2) { tRow2 = true; rows += fs.ann + 10; R = fitR(); }
    }
    R = Math.max(30, R);
    const used = topRoom + th + R * (1 + below) + rows, cx = W / 2, cy = (H - used) / 2 + topRoom + th / 2 + R;
    const yRow = cy + R * below + th / 2 + fs.tick + 6;   // hàng chữ dưới 2 đầu cung
    const cap = A.round > 0 && o.cap !== 'butt' ? 'round' : 'butt';
    const zones = Array.isArray(o.zones) ? o.zones : null;
    const zone = zones ? (zones.find(z => z.to == null || v <= +z.to) || zones[zones.length - 1]) : null;
    const col = A.col(o.color || (zone && zone.color) || 'accent');
    S('path', { d: arcD(cx, cy, R, a0, a1), fill: 'none', stroke: A.css(A.trackC), 'stroke-width': f1(th), 'stroke-linecap': cap }, svg);
    const glowOn = o.glow != null ? !!o.glow : !A.light && A.glow >= .3;
    const glow = glowOn ? S('path', { d: '', fill: 'none', stroke: A.css(col, clamp(A.glow * 1.5)), 'stroke-width': f1(th), 'stroke-linecap': cap, filter: `url(#${A.blur(th * .6)})`, visibility: 'hidden' }, svg) : null;
    const arc = S('path', { d: '', fill: 'none', stroke: A.css(col), 'stroke-width': f1(th), 'stroke-linecap': cap, visibility: 'hidden' }, svg);
    const frame = [];
    if (endLab) [[a0, min], [a1, max]].forEach(([a, x]) => frame.push(A.text(svg, 'tick', cx + R * Math.cos(a), cy + R * Math.sin(a) + th / 2 + fs.tick + 6, fmt(x), { 'text-anchor': 'middle' })));    if (o.target != null) {
      const ta = a0 + span * frac(+o.target), c = Math.cos(ta), s = Math.sin(ta), r1 = R - th / 2 - 6, r2 = R + th / 2 + 6;
      const g = S('g', null, svg);
      S('line', { x1: f1(cx + r1 * c), y1: f1(cy + r1 * s), x2: f1(cx + r2 * c), y2: f1(cy + r2 * s), stroke: 'var(--ink)', 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
      const tr = r2 + 12;
      if (tSide) A.text(g, 'ann', cx + tr * c, cy + tr * s + fs.ann * .35, tTxt, { 'text-anchor': Math.abs(c) < .3 ? 'middle' : c > 0 ? 'start' : 'end' });
      else A.text(g, 'ann', cx, yRow + (tRow2 ? fs.ann + 10 : 0), tTxt, { 'text-anchor': 'middle' });
      frame.push(g);
    }
    const heroSize = +o.heroSize || A.fit(fmtV(v), 'hero', 2 * (R - th / 2) * .74, Math.min(R * (spanDeg > 200 ? .46 : .42), 170));
    const subSize = o.label ? A.fit(String(o.label), 'sub', 2 * (R - th / 2) * .8, Math.max(18, heroSize * .24)) : 0;
    // khe số lớn ↔ nhãn: chừa phần thò xuống của số (dấu phẩy thập phân "87,4%") + dấu tiếng Việt của nhãn ("trả lời đúng…")
    // (trước 12/10/2026 khe cố định 10px → ở số 170px dấu phẩy đè lên chữ của nhãn)
    const gap = o.label ? Math.max(10, heroSize * .22) : 0;
    const hy = spanDeg > 200 ? cy + heroSize * .32 - (o.label ? (subSize + gap) * .4 : 0) : cy - (o.label ? subSize + gap + 6 : 8);
    const hero = A.text(svg, 'hero', cx, hy, '', { 'text-anchor': 'middle', size: heroSize });
    const sub = o.label ? A.text(svg, 'sub', cx, hy + subSize + gap, String(o.label), { 'text-anchor': 'middle', size: subSize }) : null;
    const dur = o.duration != null ? +o.duration : A.dur3 * 1.2;
    const tracks = [{
      at: A.delay, dur,
      fn: (e, p) => {
        const a = a0 + span * frac(v) * e, on = e > 0 && a > a0 + 1e-3;
        vis(arc, on); if (on) set(arc, 'd', arcD(cx, cy, R, a0, a));
        if (glow) { vis(glow, on); if (on) set(glow, 'd', arcD(cx, cy, R, a0, a)); }
        hero.textContent = fmtV(p >= 1 ? v : min + (v - min) * e); op(hero, clamp(p * 4));
        if (sub) op(sub, clamp(p * 3 - .3));
      }
    }];
    if (A.frameIn) tracks.push({ at: 0, dur: A.dur2, fn: e => frame.forEach(el => op(el, e)) });
    A.aria = `Đồng hồ đo: ${o.label ? o.label + ' ' : ''}${fmt(v)} (từ ${fmt(min)} đến ${fmt(max)}${o.target != null ? ', mục tiêu ' + fmt(+o.target) : ''})`;
    return tracks;
  }

  // ================= 8. FX.counter — số đếm lên (bọc Deck.countTo) =================
  // <b data-fx="counter">23.689.740</b> → tự đọc số đích, tiền tố/hậu tố, số lẻ ngay trong chữ
  FX.register('counter', (el, o, ctx) => {
    const txt0 = el.textContent, loc = o.locale || 'vi-VN', fo = Object.assign({}, o);
    let to = o.to;
    if (to == null) {
      const p = parseNum(txt0, loc);
      if (p) {
        to = p.value;
        if (fo.prefix == null) fo.prefix = p.pre;
        if (fo.suffix == null) fo.suffix = p.suf;
        if (fo.decimals == null && (fo.format == null || fo.format === 'number')) fo.decimals = p.decimals;
        if (fo.group == null) fo.group = p.group || Math.abs(p.value) < 1000;
        if (p.signed && fo.signed == null) fo.signed = true;
      } else { warnOnce('counter: không đọc được số trong "' + txt0.trim().slice(0, 30) + '" — thêm "to" vào data-fx-opts'); to = 0; }
    }
    to = +to || 0;
    const from = o.from != null ? +o.from : 0;
    const fmt = fmtFor(fo, Math.abs(to) >= Math.abs(from) ? to : from);
    const dur = o.duration != null ? +o.duration : Math.min(FX.ms('--dur-3', 1400, el) / (ctx.speed || 1), 2400);
    const delay = o.delay != null ? +o.delay : 0;
    const ease = easing(FX.prop('--ease-out', el));
    el.classList.add('fx-counter');
    let L = null;
    const cancel = () => { el._tok = (el._tok || 0) + 1; if (L) { L.stop(); L = null; } };
    const show = v => { el.textContent = fmt(v); };
    show(FX.reduced ? to : from);
    return {
      play() {
        cancel();
        if (FX.reduced) return show(to);
        const D = deck();
        if (D && typeof D.countTo === 'function' && !o.ownEase) return D.countTo(el, from, to, { delay, dur, fmt });
        show(from);
        L = FX.loop(t => { const p = clamp((t - delay) / dur); show(p >= 1 ? to : lerp(from, to, ease(p))); if (p >= 1) { L.stop(); L = null; } });
      },
      reset() { cancel(); show(from); },
      finish() { cancel(); show(to); },
      stop() { cancel(); el.textContent = txt0; el.classList.remove('fx-counter'); }
    };
  });
})();
