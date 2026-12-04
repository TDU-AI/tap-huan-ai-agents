/* =========================================================
   text.js — hiệu ứng CHỮ (skill slide-making v2)
   FX.split (tách chữ/từ/dòng hiện nối đuôi) · FX.scramble (giải mã) · FX.wipe (mặt nạ quét)
   FX.highlight (vệt nhấn dưới từ khoá) · FX.typewriter (gõ chữ có con trỏ)
   Nạp SAU fx-core.js. Không cần GSAP. Tách theo cụm ký tự → không bao giờ tách dấu tiếng Việt.
   Trình đọc màn hình luôn nhận đủ câu (aria-label + bản chữ ẩn .fx-sr).
   Hướng dẫn: references/motion/text.md
   ========================================================= */
(() => {
  'use strict';
  if (!window.FX || !FX.register) { console.warn('[FX] text.js cần deck/fx/fx-core.js nạp trước'); return; }

  const WS = /^[ \t\n\r\f]+$/, SPLIT_WS = /([ \t\n\r\f]+)/;   // không coi &nbsp; là khoảng trắng → "100&nbsp;%" dính nhau
  const BLOCK = /^(P|DIV|LI|H[1-6]|SECTION|ARTICLE|UL|OL|BLOCKQUOTE|TR|TD|TH|FIGCAPTION|HEADER|FOOTER)$/;
  const easeOut = () => FX.prop('--ease-out') || 'cubic-bezier(.16,1,.3,1)';
  const fontPx = el => parseFloat(getComputedStyle(el).fontSize) || 16;
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const hide = e => (e.setAttribute('aria-hidden', 'true'), e);
  const isWord = ch => !!ch && /[\p{L}\p{N}\p{M}]/u.test(ch);     // chữ cái/số/dấu (mọi ngôn ngữ) → nằm trong một từ

  // ---------- CSS của module (chèn TRƯỚC mọi stylesheet → CSS riêng của slide ghi đè được) ----------
  FX.css('text', `
.fx-sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}
.fx-glue.fx-glue{text-wrap-mode:nowrap}.fx-glue .fx-sp{text-wrap-mode:wrap}
.fx-split .fx-w{display:inline-block;white-space:nowrap}
.fx-split .fx-c,.fx-split .fx-wi{display:inline-block}
.fx-split-mask .fx-w{overflow:hidden;vertical-align:top;padding:.26em .06em .16em;margin:-.26em -.06em -.16em}
.fx-split .fx-p{transition-property:opacity,transform,filter;transition-duration:var(--fx-dur,.8s);transition-timing-function:var(--fx-ease,cubic-bezier(.16,1,.3,1))}
.fx-split-rise .fx-p{opacity:0;transform:translateY(.42em)}
.fx-split-fade .fx-p{opacity:0}
.fx-split-blur .fx-p{opacity:0;filter:blur(.14em);transform:scale(1.08)}
.fx-split-mask .fx-p{transform:translateY(calc(100% + .5em))}
.fx-split.fx-on .fx-p{opacity:1;transform:none;filter:none}
.fx-snap .fx-p,.fx-snap .fx-hl-m{transition:none!important}
[data-fx=highlight] mark:not(.fx-hl-m){background:none;color:inherit}
.fx-hl-m{color:inherit;background-color:transparent;background-repeat:no-repeat;
  background-image:linear-gradient(var(--fx-hl-c),var(--fx-hl-c));background-size:0% var(--fx-hl-h);background-position:var(--fx-hl-pos);
  -webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .1em;margin:0 -.1em;border-radius:calc(.08em * var(--round,1));
  transition:background-size var(--fx-dur,.7s) var(--fx-ease,cubic-bezier(.16,1,.3,1)),color var(--fx-dur,.7s) ease}
.fx-hl-m.fx-hl-on{background-size:100% var(--fx-hl-h)}
.fx-hl-ink .fx-hl-m.fx-hl-on{color:var(--ink-strong,inherit)}
.fx-scr-w{white-space:nowrap}
.fx-scr-cell{display:inline-block;text-align:center;white-space:pre}
.fx-scr-x{color:rgba(var(--accent-hi-rgb),.8)}
/* trạng thái chờ (trước khi slide/nhịp chạy) — lớp lặp 2 lần để thắng [data-step-fx=none]{opacity:1} của deck.css */
.fx-scr-wait.fx-scr-wait,.fx-wipe-pre.fx-wipe-pre,.fx-tw-wait.fx-tw-wait{opacity:0}
.fx-wipe-bar{position:absolute;pointer-events:none;background:var(--accent);transform:scaleX(0)}
.fx-wipe-glow{position:absolute;left:0;pointer-events:none;width:3px;margin-left:-1px;opacity:0;
  background:linear-gradient(180deg,transparent,rgba(var(--accent-hi-rgb),.95) 28%,rgba(var(--accent-hi-rgb),.95) 72%,transparent);
  box-shadow:0 0 18px 3px rgba(var(--accent-rgb),.5)}
.fx-tw-rest{visibility:hidden}
.fx-tw-caret{position:relative;pointer-events:none}
.fx-tw-caret::after{content:'';position:absolute;left:.04em;top:.06em;height:1em;width:.075em;border-radius:.03em;background:var(--accent-hi);
  box-shadow:0 0 .35em rgba(var(--accent-rgb),.5)}
.fx-tw-block .fx-tw-caret::after{width:.52em;opacity:.65;box-shadow:none}
.fx-tw-under .fx-tw-caret::after{top:auto;bottom:-.1em;height:.08em;width:.52em}
.fx-tw-blink .fx-tw-caret::after{animation:fx-tw-blink 1.06s steps(1) infinite}
.fx-tw-idle .fx-tw-caret::after{opacity:0;transition:opacity .6s ease}
@keyframes fx-tw-blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.fx-split .fx-p,.fx-hl-m{transition:none!important}.fx-tw-blink .fx-tw-caret::after{animation:none}}`);

  // ---------- Tiện ích chung ----------
  // Chữ thuần của phần tử (cho trình đọc màn hình): <br>, khối con → khoảng trắng
  function plain(el) {
    let s = '';
    (function walk(n) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.data;
        else if (c.nodeType === 1) {
          if (c.classList.contains('fx-sr') || c.getAttribute('aria-hidden') === 'true' || /^(SCRIPT|STYLE)$/.test(c.tagName)) continue;
          if (c.tagName === 'BR') { s += ' '; continue; }
          const b = BLOCK.test(c.tagName); if (b) s += ' ';
          walk(c); if (b) s += ' ';
        }
      }
    })(el);
    return s.replace(/\s+/g, ' ').trim().normalize('NFC');
  }
  // Các nút chữ bên trong (bỏ qua bản chữ ẩn, script/style, phần tử khớp selector skip)
  function textNodes(el, skip) {
    const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        for (let p = n.parentElement; p && p !== el; p = p.parentElement)
          if (p.classList.contains('fx-sr') || /^(SCRIPT|STYLE)$/.test(p.tagName) || (skip && p.matches(skip))) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  // Chụp nội dung gốc → hàm khôi phục con + aria-label (lớp/kiểu do từng module tự dọn)
  function snapshot(el) {
    const nodes = [...el.childNodes].map(n => n.cloneNode(true)), hadLabel = el.hasAttribute('aria-label');
    return () => { el.replaceChildren(...nodes.map(n => n.cloneNode(true))); if (!hadLabel) el.removeAttribute('aria-label'); };
  }
  // Xuống dòng: hai mảnh inline-block đứng sát nhau LUÔN có chỗ ngắt dòng → từ dính liền qua thẻ
  // (“<b>ước mơ</b>”, <b>35</b>%, <i>Thành</i>Đông) bị tách đôi ở cuối dòng. Cách chữa: phần tử gốc không tự xuống dòng
  // (.fx-glue), chỉ khoảng trắng thật (.fx-sp) được phép ngắt — đúng như chữ gốc. Ngữ cảnh vốn nowrap thì giữ nguyên.
  function spacer() {
    const memo = new Map();
    const wraps = p => {
      if (!memo.has(p)) { const cs = getComputedStyle(p); memo.set(p, cs.textWrapMode ? cs.textWrapMode !== 'nowrap' : !/^(nowrap|pre)$/.test(cs.whiteSpace)); }
      return memo.get(p);
    };
    return (tok, parent) => (wraps(parent) ? make('span', 'fx-sp', tok) : document.createTextNode(tok));
  }
  // Gạch chân / gạch ngang (<u> <s> <a> <del>) KHÔNG tự truyền vào mảnh inline-block → chép sang từng mảnh,
  // tắt ở thẻ gốc (khỏi lộ vệt gạch rời dưới khoảng trắng lúc chữ còn ẩn). undo() trả lại kiểu của chính phần tử gốc.
  function decorator(el) {
    const memo = new Map(), own = new Set();
    const prev = [el.style.getPropertyValue('text-decoration-line'), el.style.getPropertyPriority('text-decoration-line')];
    return {
      of(n) {                                            // n: phần tử cha của nút chữ → kiểu gạch hiệu lực (null = không gạch)
        if (memo.has(n)) return memo.get(n);
        let lines = '', src = null;
        for (let p = n; p; p = p.parentElement) {
          const cs = getComputedStyle(p), l = cs.textDecorationLine;
          if (l && l !== 'none') { lines += ' ' + l; src = src || cs; if (el.contains(p)) own.add(p); }
          if ((p === el || !el.contains(p)) && cs.display !== 'inline') break;   // ra ngoài phần tử gốc: chỉ đi tiếp qua thẻ inline
        }
        const d = src ? { line: [...new Set(lines.trim().split(/\s+/))].join(' '), style: src.textDecorationStyle, color: src.textDecorationColor,
          thick: src.textDecorationThickness } : null;
        memo.set(n, d); return d;
      },
      apply(e, d) { if (!d) return; const s = e.style; s.textDecorationLine = d.line; s.textDecorationStyle = d.style; s.textDecorationColor = d.color; s.textDecorationThickness = d.thick; },
      cancel() { own.forEach(p => p.style.setProperty('text-decoration-line', 'none', 'important')); },
      undo() { if (own.has(el)) { if (prev[0]) el.style.setProperty('text-decoration-line', prev[0], prev[1]); else el.style.removeProperty('text-decoration-line'); } own.clear(); memo.clear(); }
    };
  }
  // Trợ năng: nhãn đủ câu + bản chữ ẩn (các mảnh chữ đã tách đều aria-hidden)
  function a11y(el, label) {
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', label);
    if (!el.querySelector(':scope>.fx-sr')) el.append(make('span', 'fx-sr', label));
  }
  // Hẹn giờ riêng của từng hiệu ứng (huỷ sạch khi reset/stop/play lại)
  function timers() {
    let ids = [];
    return { set(fn, ms) { const id = setTimeout(fn, Math.max(0, ms)); ids.push(id); return id; }, clear() { ids.forEach(clearTimeout); ids = []; } };
  }
  // Thứ tự nối đuôi: start | end | center | edges | random (random có seed)
  function order(n, from, rand) {
    const mid = (n - 1) / 2, idx = [...Array(n).keys()];
    if (from === 'end') return idx.map(i => n - 1 - i);
    if (from === 'center') return idx.map(i => Math.abs(i - mid));
    if (from === 'edges') return idx.map(i => mid - Math.abs(i - mid));
    if (from === 'random') { const p = idx.slice(); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return p; }
    return idx;
  }
  // Vùng chữ thật trong phần tử, đo bằng px bố cục của phần tử (không phụ thuộc tỉ lệ co giãn sân khấu)
  function extent(el) {
    const W = el.offsetWidth, H = el.offsetHeight, er = el.getBoundingClientRect(), s = er.width / (W || 1) || 1;
    const r = document.createRange(); r.selectNodeContents(el);
    let l = Infinity, t = Infinity, R = -Infinity, B = -Infinity;
    for (const q of r.getClientRects()) {
      if (q.width < .5 && q.height < .5) continue;
      l = Math.min(l, q.left); t = Math.min(t, q.top); R = Math.max(R, q.right); B = Math.max(B, q.bottom);
    }
    if (!Number.isFinite(l)) return { x0: 0, x1: W, y0: 0, y1: H, w: W, h: H };
    return { x0: Math.max(-W, (l - er.left) / s), x1: Math.min(2 * W, (R - er.left) / s),
      y0: Math.max(-H, (t - er.top) / s), y1: Math.min(2 * H, (B - er.top) / s), w: W, h: H };
  }
  // Toạ độ bố cục (offsetLeft/Top) của a so với b — không bị transform làm lệch
  function offsetIn(a, b) {
    let x = 0, y = 0, n = a;
    const bp = b.offsetParent;
    while (n && n !== bp && n !== document.body) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x: x - b.offsetLeft, y: y - b.offsetTop };
  }
  // Chỗ đặt lớp trang trí ngay cạnh phần tử (anh em, không bị mặt nạ của phần tử cắt)
  function besideHost(el) {
    const host = el.offsetParent; if (!host) return null;
    const z = parseInt(getComputedStyle(el).zIndex, 10);
    return { host, x: el.offsetLeft, y: el.offsetTop, z: (Number.isFinite(z) ? z : 0) + 1 };
  }

  /* =========================================================
     FX.split — tách chữ theo cụm ký tự / từ / dòng rồi hiện nối đuôi
     opts: by chars|words|lines (words) · reveal rise|blur|mask|fade|none (rise; none = chỉ tách, tự diễn bằng GSAP) · stagger ms · delay ms ·
           duration ms · from start|end|center|edges|random · ease (CSS easing)
     ========================================================= */
  FX.register('split', (el, o, ctx) => {
    const by = /^(chars|words|lines)$/.test(o.by) ? o.by : 'words';
    const kind = /^(rise|blur|mask|fade|none)$/.test(o.reveal || o.style) ? (o.reveal || o.style) : 'rise';   // none = chỉ tách (để GSAP/JS tự diễn)
    const sp = ctx.speed || 1, restore = snapshot(el), label = plain(el), cls = ['fx-split', 'fx-split-' + kind, 'fx-glue'];
    const pieces = [], space = spacer(), deco = decorator(el);   // pieces: {p: phần tử chuyển động, w: hộp của từ}
    for (const tn of textNodes(el)) {
      const frag = document.createDocumentFragment(), d = deco.of(tn.parentElement), n0 = pieces.length;
      for (const tok of tn.data.normalize('NFC').split(SPLIT_WS)) {
        if (!tok) continue;
        if (WS.test(tok)) { frag.append(space(tok, tn.parentElement)); continue; }
        const w = hide(make('span', 'fx-w'));
        const P = kind === 'none' ? '' : ' fx-p';
        if (by === 'chars') for (const g of FX.graphemes(tok)) { const c = make('span', 'fx-c' + P, g); w.append(c); pieces.push({ p: c, w }); }
        else if (kind === 'mask') { const i = make('span', 'fx-wi fx-p', tok); w.append(i); pieces.push({ p: i, w }); }
        else { if (P) w.classList.add('fx-p'); w.textContent = tok; pieces.push({ p: w, w }); }
        frag.append(w);
      }
      for (let i = n0; i < pieces.length; i++) deco.apply(pieces[i].p, d);
      tn.replaceWith(frag);
    }
    deco.cancel();
    a11y(el, label);
    el.classList.add(...cls);

    // Chữ tô gradient (vd .hl: background-clip:text) → mỗi mảnh tự mang đúng đoạn gradient của mình
    const clipHosts = [el, ...el.querySelectorAll('*')].filter(n => {
      const cs = getComputedStyle(n); return cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text';
    }).map(h => ({ h, img: getComputedStyle(h).backgroundImage, prev: h.style.getPropertyValue('background-image'), pri: h.style.getPropertyPriority('background-image') }));
    clipHosts.forEach(c => c.h.style.setProperty('background-image', 'none', 'important'));
    pieces.forEach(x => { x.clip = clipHosts.find(c => c.h === x.p || c.h.contains(x.p)) || null; });

    function layout() {
      // Mảnh mang gradient chỉ tô màu TRONG hộp của nó → nới hộp lên .3em / xuống .12em (lề âm bù lại, chữ không dời)
      // để không cắt phẳng chân g/y/q và dấu nặng (ạ, ị), dấu trên chữ hoa (Ữ, Ẩ). Gradient trải trên hộp host nới cùng cỡ.
      for (const x of pieces) if (x.clip) Object.assign(x.p.style, { paddingTop: '.3em', paddingBottom: '.12em', marginTop: '-.3em', marginBottom: '-.12em' });
      for (const x of pieces) {                          // gradient: kích thước/vị trí nền cho từng mảnh (đọc bố cục mỗi lần play)
        if (!x.clip) continue;
        const h = x.clip.h, off = offsetIn(x.p, h), s = x.p.style;
        const f = parseFloat(getComputedStyle(x.p).fontSize) || 0, pt = .3 * f, pb = .12 * f;
        s.backgroundImage = x.clip.img; s.backgroundRepeat = 'no-repeat';
        s.backgroundSize = `${h.offsetWidth}px ${h.offsetHeight + pt + pb}px`; s.backgroundPosition = `${-off.x}px ${-off.y - pt}px`;
        s.webkitBackgroundClip = 'text'; s.backgroundClip = 'text'; s.color = 'transparent'; s.webkitTextFillColor = 'transparent';
      }
      let idx;
      if (by === 'lines') {                              // gom các từ cùng hàng (theo offsetTop) thành một dòng
        const tol = fontPx(el) * .35; let line = -1, last = -1e9;
        idx = pieces.map(x => {                          // mảnh gradient đã nới hộp lên trên → cộng lại phần nới để so đúng hàng
          const t = offsetIn(x.w, el).y + (x.clip && x.p === x.w ? parseFloat(getComputedStyle(x.w).paddingTop) || 0 : 0);
          if (Math.abs(t - last) > tol) { line++; last = t; } return line;
        });
      } else idx = order(pieces.length, o.from, FX.rand(o.seed != null ? o.seed : 'split' + (el.id || '')));   // gieo lại mỗi lần → thứ tự random cố định
      // nhịp: số ghi tay dùng nguyên; mặc định lấy từ --dur-2/--stagger của phong cách (đã là nhịp của phong cách),
      // riêng hằng số của module (28, 130 ms) nhân theo --fx-speed
      const stg = o.stagger != null ? +o.stagger : by === 'chars' ? 28 / sp : by === 'lines' ? 130 / sp : FX.ms('--stagger', 80);
      const dur = o.duration != null ? +o.duration : FX.ms('--dur-2', 800) * (kind === 'mask' ? 1.35 : 1);
      const d0 = +o.delay || 0;
      el.style.setProperty('--fx-dur', dur + 'ms');
      el.style.setProperty('--fx-ease', o.ease || easeOut());
      // chỉ đặt độ trễ khi module tự diễn: ở chế độ none, transition-delay (với transition-property mặc định "all")
      // làm MỌI thay đổi kiểu bị trễ → GSAP đọc nhầm giá trị cũ sau revert()
      if (kind !== 'none') pieces.forEach((x, i) => { x.p.style.transitionDelay = (d0 + idx[i] * stg) + 'ms'; });
      inst.duration = d0 + Math.max(0, ...idx) * stg + dur;
    }
    let fontWait = null;
    const inst = {
      pieces: pieces.map(x => x.p), duration: 0,
      play() {
        layout();
        if (kind === 'none') return;
        el.classList.add('fx-snap'); el.classList.remove('fx-on'); void el.offsetWidth;   // về trạng thái đầu tức thì
        el.classList.remove('fx-snap'); el.classList.add('fx-on');
        if (document.fonts && document.fonts.status !== 'loaded' && !fontWait)
          fontWait = document.fonts.ready.then(() => { fontWait = null; if (el.classList.contains('fx-on')) layout(); });   // font về muộn → đo lại
      },
      reset() { el.classList.add('fx-snap'); el.classList.remove('fx-on'); },
      stop() {
        restore(); deco.undo(); el.classList.remove(...cls, 'fx-on', 'fx-snap'); el.style.removeProperty('--fx-dur'); el.style.removeProperty('--fx-ease');
        clipHosts.forEach(c => { if (c.h.isConnected) c.h.style.setProperty('background-image', c.prev, c.pri); });
      }
    };
    if (kind === 'none') { layout(); if (document.fonts) document.fonts.ready.then(() => { if (el.isConnected) layout(); }); }   // chỉ tách: chữ gradient phải hiện ngay
    return inst;
  });

  /* =========================================================
     FX.scramble — ký tự "giải mã" rồi dừng đúng chữ thật (giữ nguyên dấu tiếng Việt)
     opts: duration ms (1100) · delay ms · rate ms đổi ký tự (55) · mode decode|type (decode) ·
           chars "bộ ký tự nhiễu" (mặc định tự chọn theo hoa/thường/số/chữ hẹp) · keep "ký tự giữ nguyên"
     ========================================================= */
  const SETS = { up: 'ABCDEFGHKLMNOPRSTUVXYĐ', low: 'abcdeghkmnopqrsuvxyđ', narrow: 'iljtfrI1!|', num: '0123456789' };
  FX.register('scramble', (el, o, ctx) => {
    const restore = snapshot(el), label = plain(el), sp = ctx.speed || 1, seed = o.seed != null ? o.seed : 'scramble' + (el.id || '');
    let r = ctx.rand;
    const keep = o.keep != null ? String(o.keep) : '.,;:!?…—–-()[]"\'“”%/·';
    const custom = o.chars ? FX.graphemes(String(o.chars)) : null;
    const cells = [], deco = decorator(el);              // cells: {c: ô, g: cụm ký tự thật, set: bộ nhiễu}
    let built = false, loop = null;
    const T = timers();
    const clean = () => { restore(); deco.undo(); el.classList.remove('fx-glue'); };
    function build() {                                   // chữ gốc → các ô ký tự giữ đúng bề rộng (chữ không xô lệch khi nhiễu)
      clean(); a11y(el, label); cells.length = 0;
      const space = spacer(), rg = document.createRange();
      // bề rộng mỗi ô = khoảng tiến của cụm ký tự ĐO TRÊN CHỮ GỐC (có kerning, số lẻ) → lúc trả về chữ gốc không bị giật
      // (đo ô rời bằng offsetWidth: mất kerning + làm tròn → tiêu đề 112px lệch ~8px ở cuối dòng)
      const er = el.getBoundingClientRect(), k = (el.offsetWidth ? er.width / el.offsetWidth : 0) || 1, ws = [];
      for (const tn of textNodes(el)) {
        const frag = document.createDocumentFragment(), d = deco.of(tn.parentElement);
        if (tn.data !== tn.data.normalize('NFC')) tn.data = tn.data.normalize('NFC');   // chữ dán từ Word/Mac (dấu rời)
        let off = 0;
        const adv = g => { rg.setStart(tn, off); rg.setEnd(tn, off + g.length); off += g.length; return rg.getBoundingClientRect().width / k; };
        for (const tok of tn.data.split(SPLIT_WS)) {
          if (!tok) continue;
          if (WS.test(tok)) { off += tok.length; frag.append(space(tok, tn.parentElement)); continue; }
          const w = hide(make('span', 'fx-scr-w'));      // từ không bị ngắt dòng giữa chừng
          deco.apply(w, d);
          for (const g of FX.graphemes(tok)) {
            if (keep.includes(g)) { off += g.length; w.append(g); continue; }
            const c = make('span', 'fx-scr-cell', g); deco.apply(c, d); ws.push(adv(g)); cells.push({ c, g }); w.append(c);
          }
          frag.append(w);
        }
        tn.replaceWith(frag);
      }
      deco.cancel(); el.classList.add('fx-glue');
      const fs = fontPx(el);
      cells.forEach((x, i) => {
        if (ws[i]) x.c.style.width = ws[i].toFixed(2) + 'px';
        const lo = x.g.toLocaleLowerCase('vi'), up = x.g.toLocaleUpperCase('vi');
        x.set = custom || FX.graphemes(/\d/.test(x.g) ? SETS.num : ws[i] && ws[i] < fs * .36 ? SETS.narrow : (x.g === up && x.g !== lo) ? SETS.up : SETS.low);
      });
      built = true;
    }
    const unbuild = () => { if (built) { clean(); a11y(el, label); built = false; } };
    const halt = () => { T.clear(); if (loop) loop.stop(); loop = null; };
    const inst = {
      duration: 0,
      play() {
        halt(); el.classList.remove('fx-scr-wait');
        if (FX.reduced) { unbuild(); return; }
        build(); r = FX.rand(seed);                      // gieo lại → mỗi lần chạy giống hệt nhau (ảnh chụp ổn định)
        const n = cells.length, dur = o.duration != null ? +o.duration : 1100 / sp, d0 = +o.delay || 0;
        const rate = Math.max(30, o.rate != null ? +o.rate : 55 / sp), type = o.mode === 'type', lead = Math.min(dur * .35, 380);
        cells.forEach((x, i) => {                        // mốc dừng: trái → phải + lệch ngẫu nhiên có seed
          x.at = d0 + (n > 1 ? i / (n - 1) : 1) * dur * .78 + r() * dur * .22;
          x.on = type ? x.at - lead : d0; x.next = 0; x.done = false;
          x.c.textContent = r.pick(x.set); x.c.classList.add('fx-scr-x'); x.c.style.visibility = type ? 'hidden' : '';
        });
        inst.duration = d0 + dur;
        let left = n;
        loop = FX.loop(t => {
          for (const x of cells) {
            if (x.done) continue;
            if (t >= x.at) { x.c.textContent = x.g; x.c.classList.remove('fx-scr-x'); x.c.style.visibility = ''; x.done = true; left--; continue; }
            if (t < x.on) continue;
            if (x.c.style.visibility) x.c.style.visibility = '';
            if (t >= x.next) { x.c.textContent = r.pick(x.set); x.next = t + rate * (.7 + r() * .6); }
          }
          if (!left) { halt(); unbuild(); }              // xong → trả về chữ gốc (đúng kerning, đúng từng dấu)
        });
      },
      reset() { halt(); unbuild(); el.classList.add('fx-scr-wait'); },
      stop() { halt(); clean(); el.classList.remove('fx-scr-wait'); }
    };
    a11y(el, label);
    el.classList.add('fx-scr-wait');                     // ẩn tới khi slide chạy (như .anim)
    return inst;
  });

  /* =========================================================
     FX.wipe — chữ hiện qua mặt nạ quét theo hướng
     opts: from left|right|top|bottom|center (left) · edge hard|soft|glow (hard) · bar true (khối màu nhấn quét trước) ·
           feather (độ mềm mép, theo cỡ chữ, 1.2) · duration ms · delay ms · ease
     ========================================================= */
  FX.register('wipe', (el, o, ctx) => {
    const from = /^(left|right|top|bottom|center)$/.test(o.from) ? o.from : 'left';
    const edge = /^(hard|soft|glow)$/.test(o.edge) ? o.edge : 'hard';
    const horiz = from === 'left' || from === 'right' || from === 'center';
    const MASK = ['clip-path', 'mask-image', '-webkit-mask-image', 'mask-size', 'mask-repeat', 'mask-position'];
    let anims = [], extra = [], unextend = null;
    const T = timers();
    const cleanup = () => {
      T.clear(); anims.forEach(a => a.cancel()); anims = []; extra.forEach(e => e.remove()); extra = [];
      MASK.forEach(p => el.style.removeProperty(p));
      if (unextend) { unextend(); unextend = null; }
    };
    // Mặt nạ CSS bị cắt ở mép hộp viền → dấu chồng (Ỗ, Ẫ) bị mất. Nới hộp lên/xuống bằng padding + margin âm bằng nhau
    // (chữ đứng yên, bố cục không đổi) trong lúc quét, xong trả lại.
    function extendBox(fs) {
      const cs = getComputedStyle(el), s = el.style, P = Math.round(fs * .6), inline = cs.display === 'inline';
      const keys = ['padding-top', 'padding-bottom', 'margin-top', 'margin-bottom', 'height', 'min-height', 'max-height'], saved = keys.map(k => [k, s.getPropertyValue(k), s.getPropertyPriority(k)]);
      const H = parseFloat(cs.height);                   // đo TRƯỚC khi nới (border-box: chiều cao gồm cả padding)
      s.setProperty('padding-top', `calc(${cs.paddingTop} + ${P}px)`); s.setProperty('padding-bottom', `calc(${cs.paddingBottom} + ${P}px)`);
      if (!inline) {
        s.setProperty('margin-top', `calc(${cs.marginTop} - ${P}px)`); s.setProperty('margin-bottom', `calc(${cs.marginBottom} - ${P}px)`);
        // hộp có chiều cao cố định (box-sizing:border-box) → padding thêm sẽ ăn vào chỗ chữ, dòng cuối bị mặt nạ cắt → nới luôn chiều cao
        if (cs.boxSizing === 'border-box' && Number.isFinite(H)) { s.setProperty('height', H + 2 * P + 'px'); s.setProperty('min-height', '0px'); s.setProperty('max-height', 'none'); }
      }
      return () => saved.forEach(([k, v, p]) => (v ? s.setProperty(k, v, p) : s.removeProperty(k)));
    }
    function clipFrames(E, fs) {                         // vùng nhìn thấy [L,R]×[T,B] → inset(); lề rộng cho dấu tiếng Việt + bóng chữ
      const M = 48, W = E.w, H = E.h, t = -(fs * .5 + M), b = H + fs * .35 + M;
      const X = fs * .15 + M, l = horiz ? E.x0 - X : Math.min(E.x0, 0) - X, r = horiz ? E.x1 + X : Math.max(E.x1, W) + X;
      const box = (L, R, Tp, Bt) => ({ clipPath: `inset(${Tp}px ${W - R}px ${H - Bt}px ${L}px)` });
      if (from === 'left') return [box(l, l, t, b), box(l, r, t, b)];
      if (from === 'right') return [box(r, r, t, b), box(l, r, t, b)];
      if (from === 'center') { const c = (l + r) / 2; return [box(c, c, t, b), box(l, r, t, b)]; }
      if (from === 'top') return [box(l, r, t, t), box(l, r, t, b)];
      return [box(l, r, b, b), box(l, r, t, b)];
    }
    function maskFrames(E, fs) {                         // mép mềm: ảnh gradient trượt qua chữ (hộp đã được nới bằng extendBox)
      const F = Math.max(40, fs * (o.feather != null ? +o.feather : 1.2)), pad = fs * .2, s = el.style;
      const lo = horiz ? E.x0 - pad : 0, hi = horiz ? E.x1 + pad : E.h, L = hi - lo, IW = 2 * L + F;
      const pos = v => (horiz ? `${v}px 0` : `0 ${v}px`);
      let img, frames;
      if (from === 'center') {
        const c = (lo + hi) / 2;
        img = `linear-gradient(90deg,transparent 0,#000 ${F}px,#000 calc(100% - ${F}px),transparent 100%)`;
        frames = [{ maskSize: '0px 100%', maskPosition: `${c}px 0` }, { maskSize: `${L + 2 * F}px 100%`, maskPosition: `${lo - F}px 0` }];
      } else {
        // ảnh dài IW: phần đen dài L ở đầu (left/top) hoặc ở cuối (right/bottom), dải chuyển F; trượt cho dải chuyển đi hết vùng chữ
        const fwd = from === 'left' || from === 'top', deg = { left: 90, right: 270, top: 180, bottom: 0 }[from];
        img = `linear-gradient(${deg}deg,#000 0,#000 ${L}px,transparent ${L + F}px)`;
        const size = horiz ? `${IW}px 100%` : `100% ${IW}px`;
        frames = fwd ? [{ maskSize: size, maskPosition: pos(lo - L - F) }, { maskSize: size, maskPosition: pos(hi - L) }]
                     : [{ maskSize: size, maskPosition: pos(hi - L) }, { maskSize: size, maskPosition: pos(lo - L - F) }];
      }
      s.setProperty('mask-image', img); s.setProperty('-webkit-mask-image', img);
      s.setProperty('mask-repeat', horiz ? 'no-repeat repeat' : 'repeat no-repeat');
      // kiểu nền = trạng thái CUỐI (chữ hiện đủ); animation fill:'backwards' lo phần đầu → lỡ không dọn được, chữ vẫn hiện
      s.setProperty('mask-size', frames[1].maskSize); s.setProperty('mask-position', frames[1].maskPosition);
      return frames;
    }
    const inst = {
      duration: 0,
      play() {
        cleanup(); el.classList.remove('fx-wipe-pre');
        if (FX.reduced) return;
        const fs = fontPx(el), d0 = +o.delay || 0;
        if (edge === 'soft' && !o.bar) unextend = extendBox(fs);
        const E = extent(el);
        const dur = o.duration != null ? +o.duration : FX.ms('--dur-3', 1400) * (o.bar ? 1 : .8);
        const ease = o.ease || (o.bar ? 'cubic-bezier(.77,0,.18,1)' : easeOut());
        const side = besideHost(el);
        inst.duration = d0 + dur;
        if (o.bar && side) {                             // khối màu nhấn mọc ra → chữ hiện dưới khối → khối rút về phía kia
          const b = hide(make('i', 'fx-wipe-bar')), pad = fs * .1;
          const y0 = horiz ? Math.max(0, E.y0) - fs * .03 : -pad, y1 = horiz ? Math.min(E.h, E.y1) + fs * .03 : E.h + pad;   // khối gọn trong dòng chữ
          Object.assign(b.style, { left: side.x + E.x0 - pad + 'px', top: side.y + y0 + 'px', width: E.x1 - E.x0 + 2 * pad + 'px',
            height: y1 - y0 + 'px', zIndex: side.z, borderRadius: `calc(${fs * .04}px * var(--round,1))` });
          side.host.append(b); extra.push(b);
          const S = horiz ? 'scaleX' : 'scaleY';
          const o1 = { left: '0 50%', right: '100% 50%', center: '50% 50%', top: '50% 0', bottom: '50% 100%' }[from];
          const o2 = { left: '100% 50%', right: '0 50%', center: '50% 50%', top: '50% 100%', bottom: '50% 0' }[from];
          anims.push(b.animate([
            { transform: `${S}(0)`, transformOrigin: o1, offset: 0, easing: ease }, { transform: `${S}(1)`, transformOrigin: o1, offset: .5 },
            { transform: `${S}(1)`, transformOrigin: o2, offset: .5001, easing: ease }, { transform: `${S}(0)`, transformOrigin: o2, offset: 1 }
          ], { duration: dur, delay: d0, fill: 'both' }));
          anims.push(el.animate([{ clipPath: 'inset(0 0 100% 0)', offset: 0 }, { clipPath: 'inset(0 0 100% 0)', offset: .5 },
            { clipPath: 'none', offset: .5001 }, { clipPath: 'none', offset: 1 }], { duration: dur, delay: d0, fill: 'backwards' }));
        } else if (edge === 'soft') {
          anims.push(el.animate(maskFrames(E, fs), { duration: dur, delay: d0, easing: ease, fill: 'backwards' }));
        } else {
          anims.push(el.animate(clipFrames(E, fs), { duration: dur, delay: d0, easing: ease, fill: 'backwards' }));
          if (edge === 'glow' && horiz && side) {         // vệt sáng chạy theo mép mặt nạ
            const g = hide(make('i', 'fx-wipe-glow'));
            const y0 = Math.max(-fs * .25, E.y0 - fs * .12), y1 = Math.min(E.h + fs * .25, E.y1 + fs * .08);
            Object.assign(g.style, { top: side.y + y0 + 'px', height: y1 - y0 + 'px', zIndex: side.z });
            side.host.append(g); extra.push(g);
            const X = fs * .15 + 48, xs = from === 'right' ? [E.x1 + X, E.x0 - X] : from === 'center' ? [(E.x0 + E.x1) / 2, E.x1 + X] : [E.x0 - X, E.x1 + X];
            anims.push(g.animate([{ transform: `translateX(${side.x + xs[0]}px)`, opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: .85, offset: .55 },
              { transform: `translateX(${side.x + xs[1]}px)`, opacity: 0 }], { duration: dur, delay: d0, easing: ease, fill: 'both' }));
          }
        }
        T.set(cleanup, d0 + dur + 60);                   // xong → bỏ mặt nạ (bóng chữ, dấu không bị cắt; khỏi tốn máy)
      },
      reset() { cleanup(); el.classList.add('fx-wipe-pre'); },
      stop() { cleanup(); el.classList.remove('fx-wipe-pre'); }
    };
    el.classList.add('fx-wipe-pre');                     // ẩn tới khi slide chạy
    return inst;
  });

  /* =========================================================
     FX.highlight — vệt bút nhấn quét dưới từ khoá (màu nhấn của phong cách)
     Chọn từ: <mark>từ khoá</mark> trong phần tử, hoặc opts.words ["từ 1","từ 2"], không có thì nhấn cả phần tử.
     opts: kind marker|underline|block (marker) · color accent|accent-2|ok|… (accent) · alpha · delay ms · stagger ms (350) ·
           duration ms · dir ltr|rtl · ink true (chữ được nhấn chuyển sang --ink-strong) · target "selector"
     ========================================================= */
  const HL = { marker: { h: '.42em', pos: 'left 0 bottom .06em', a: .42 }, underline: { h: '.09em', pos: 'left 0 bottom -.02em', a: 1 },
    block: { h: '100%', pos: 'left 0 top 0', a: .24 } };
  FX.register('highlight', (el, o, ctx) => {
    const restore = snapshot(el), kind = HL[o.kind] ? o.kind : 'marker', K = HL[kind], sp = ctx.speed || 1;
    if (Array.isArray(o.words) && o.words.length) {      // bọc các từ cần nhấn (không phân biệt hoa/thường, đúng dấu)
      const words = o.words.map(w => String(w).normalize('NFC').toLocaleLowerCase('vi')).filter(Boolean);
      for (const tn of textNodes(el, 'mark,.fx-hl-m')) {
        const s = tn.data.normalize('NFC'), low = s.toLocaleLowerCase('vi'), hits = [];
        for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) {
          // chỉ nhận trọn từ: "AI" không được khớp vào giữa "hai", "tai"; từ khoá bắt đầu/kết thúc bằng ký hiệu (24/7, +38%) thì thôi xét
          if ((isWord(w[0]) && isWord(low[i - 1])) || (isWord(w[w.length - 1]) && isWord(low[i + w.length]))) continue;
          if (!hits.some(h => i < h[1] && i + w.length > h[0])) hits.push([i, i + w.length]);
        }
        if (!hits.length) continue;
        hits.sort((a, b) => a[0] - b[0]);
        const frag = document.createDocumentFragment(); let p = 0;
        for (const [a, b] of hits) { if (a > p) frag.append(s.slice(p, a)); frag.append(make('mark', '', s.slice(a, b))); p = b; }
        if (p < s.length) frag.append(s.slice(p));
        tn.replaceWith(frag);
      }
    }
    let marks = [...el.querySelectorAll(o.target || 'mark,.fx-hl,[data-hl]')];
    if (!marks.length) marks = [el];
    // vệt nhấn chỉ chạy theo TỪNG DÒNG chữ trên phần tử inline; phần tử khối (p, div, li…) thì cả khối chỉ có
    // một vệt dưới đáy, dài hết bề ngang → bọc nội dung khối vào một span inline (khối lồng khối: xuống từng khối con)
    const inlineOf = m => {
      if (getComputedStyle(m).display === 'inline') return [m];
      const kids = [...m.children].filter(c => getComputedStyle(c).display !== 'inline');
      if (kids.length) return kids.flatMap(inlineOf);
      const s = make('span', 'fx-hl-in'); s.append(...m.childNodes); m.append(s); return [s];
    };
    marks = marks.flatMap(inlineOf);
    // nền tối cần vệt đậm hơn (màu nhấn pha lên nền tối dễ thành màu bùn); nền sáng nhạt hơn để chữ đen vẫn rõ
    const bg = FX.color('bg'), darkBg = .2126 * bg[0] + .7152 * bg[1] + .0722 * bg[2] < 128;
    const col = String(o.color || 'accent').replace(/^--/, '');
    let alpha = o.alpha != null ? +o.alpha : kind === 'underline' ? 1 : K.a + (darkBg ? .14 : -.04);
    // Chữ phải còn đọc rõ TRÊN vệt (qa_gate G3 ≥ 4,5:1, +15% dự phòng máy chiếu = 5,2:1): màu nhấn rất sáng (xanh lơ cyber-hud) ở độ đậm mặc định làm chữ trắng
    // chỉ còn ~4,3:1 → tự hạ độ đậm vệt tới khi đạt (thấp nhất .24 để vệt vẫn thấy). Ghi "alpha" thì dùng đúng số đó.
    if (o.alpha == null && kind !== 'underline') {
      const lin = v => ((v /= 255) <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4));
      const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(getComputedStyle(marks[0]).color);
      const ink = o.ink ? FX.color('ink-strong') : m ? [+m[1], +m[2], +m[3]] : FX.color('ink');
      const acc = FX.color(col), mix = a => bg.map((v, i) => v + (acc[i] - v) * a);
      while (alpha > .24 && ratio(ink, mix(alpha)) < 5.2) alpha = Math.round((alpha - .02) * 100) / 100;
    }
    const pos = o.dir === 'rtl' ? K.pos.replace('left 0', 'right 0') : K.pos;
    marks.forEach(m => {
      m.classList.add('fx-hl-m');
      m.style.setProperty('--fx-hl-c', `rgba(var(--${col}-rgb),${alpha})`);
      m.style.setProperty('--fx-hl-h', K.h); m.style.setProperty('--fx-hl-pos', pos);
    });
    if (o.ink) el.classList.add('fx-hl-ink');
    const dur = o.duration != null ? +o.duration : FX.ms('--dur-2', 800) * .9;
    el.style.setProperty('--fx-dur', dur + 'ms'); el.style.setProperty('--fx-ease', o.ease || easeOut());
    const T = timers();
    const off = () => { T.clear(); el.classList.add('fx-snap'); marks.forEach(m => m.classList.remove('fx-hl-on')); };
    return {
      marks, duration: 0,
      play() {
        off(); void el.offsetWidth; el.classList.remove('fx-snap');
        const d0 = +o.delay || 0, stg = o.stagger != null ? +o.stagger : 350 / sp;
        this.duration = d0 + (marks.length - 1) * stg + dur;
        marks.forEach((m, i) => { if (FX.reduced) m.classList.add('fx-hl-on'); else T.set(() => m.classList.add('fx-hl-on'), d0 + i * stg); });
      },
      reset: off,
      stop() {
        T.clear(); el.classList.remove('fx-snap', 'fx-hl-ink'); el.style.removeProperty('--fx-dur'); el.style.removeProperty('--fx-ease');
        if (marks[0] === el) { el.classList.remove('fx-hl-m', 'fx-hl-on'); ['--fx-hl-c', '--fx-hl-h', '--fx-hl-pos'].forEach(p => el.style.removeProperty(p)); }
        restore();
      }
    };
  });

  /* =========================================================
     FX.typewriter — gõ từng cụm ký tự, có con trỏ; chữ chưa gõ vẫn giữ chỗ (dòng không xô)
     opts: speed ms/ký tự (42) · delay ms · jitter 0–1 (.35, nhịp tay người) · pause ms sau dấu câu (220) ·
           caret bar|block|under|false (bar) · hold ms con trỏ còn nháy sau khi gõ xong (2400; -1 = mãi) ·
           skip "selector phần hiện sẵn, không gõ" ([data-tw-skip])
     ========================================================= */
  FX.register('typewriter', (el, o, ctx) => {
    const restore = snapshot(el), label = plain(el), r = ctx.rand, sp = ctx.speed || 1;
    const caretKind = o.caret === false || o.caret === 'none' ? null : /^(bar|block|under)$/.test(o.caret) ? o.caret : 'bar';
    const segs = [];                                     // {on: phần đã gõ, rest: phần giữ chỗ, g: cụm ký tự, k: đã gõ}
    for (const tn of textNodes(el, o.skip || '[data-tw-skip]')) {
      if (WS.test(tn.data)) continue;
      const g = FX.graphemes(tn.data), on = hide(make('span', 'fx-tw-on')), rest = hide(make('span', 'fx-tw-rest', g.join('')));
      tn.replaceWith(on, rest); segs.push({ on, rest, g, k: 0 });
    }
    a11y(el, label);
    const cls = ['fx-tw'].concat(caretKind && caretKind !== 'bar' ? ['fx-tw-' + caretKind] : []);
    el.classList.add(...cls);
    const caret = hide(make('span', 'fx-tw-caret'));
    const total = segs.reduce((n, s) => n + s.g.length, 0), times = [];
    {                                                    // mốc gõ từng cụm (có seed → ảnh chụp ổn định)
      const step = Math.max(8, o.speed != null ? +o.speed : 42 / sp), jit = o.jitter != null ? +o.jitter : .35, pause = o.pause != null ? +o.pause : 220;
      let t = 0;
      for (const s of segs) for (const ch of s.g) { times.push(t); t += step * (1 - jit / 2 + r() * jit) + (/[,.;:!?…—]/.test(ch) ? pause : 0); }
    }
    let shown = -1, loop = null;
    const T = timers();
    function render(k) {                                 // hiện k cụm ký tự đầu, đặt con trỏ ngay sau
      if (k === shown) return; shown = k;
      let left = k, cur = null;
      for (const s of segs) {
        const n = Math.max(0, Math.min(s.g.length, left)); left -= n;
        if (n !== s.k) { s.on.textContent = s.g.slice(0, n).join(''); s.rest.textContent = s.g.slice(n).join(''); s.k = n; }
        if (!cur && n < s.g.length) cur = s;
      }
      cur = cur || segs[segs.length - 1];
      if (caretKind && cur && caret.previousSibling !== cur.on) cur.on.after(caret);
    }
    const halt = () => { T.clear(); if (loop) loop.stop(); loop = null; };
    const inst = {
      duration: 0,
      play() {
        halt(); el.classList.remove('fx-tw-wait', 'fx-tw-idle'); el.classList.add('fx-tw-blink');
        const d0 = +o.delay || 0, hold = o.hold != null ? +o.hold : 2400;
        if (FX.reduced || !segs.length) { render(total); caret.remove(); el.classList.remove('fx-tw-blink'); return; }
        shown = -1; render(0);
        inst.duration = d0 + (times.length ? times[times.length - 1] : 0);
        loop = FX.loop(t => {
          const tt = t - d0;
          if (tt < 0) return;
          el.classList.remove('fx-tw-blink');            // đang gõ: con trỏ đứng yên, không nháy
          let k = Math.max(0, shown); while (k < total && times[k] <= tt) k++;
          render(k);
          if (k >= total) {
            halt(); el.classList.add('fx-tw-blink');
            if (hold >= 0) T.set(() => { el.classList.add('fx-tw-idle'); el.classList.remove('fx-tw-blink'); }, hold);
          }
        });
      },
      reset() { halt(); render(0); el.classList.add('fx-tw-wait'); el.classList.remove('fx-tw-blink', 'fx-tw-idle'); },
      stop() { halt(); caret.remove(); restore(); el.classList.remove(...cls, 'fx-tw-wait', 'fx-tw-blink', 'fx-tw-idle'); }
    };
    render(0); el.classList.add('fx-tw-wait');           // ẩn tới khi slide chạy
    return inst;
  });
})();
