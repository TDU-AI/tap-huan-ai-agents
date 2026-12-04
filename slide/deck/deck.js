/* =========================================================
   deck.js — phần dùng chung cho mọi slide (v2)
   - Co giãn sân khấu 1920×1080
   - Nạp nền: <body data-video="..." data-image="..."> (video trước, ảnh dự phòng)
   - Nhịp bấm ("nhịp nói"): phần tử data-step="1|2|3…" hiện ra ở lần bấm thứ 1, 2, 3… (thêm lớp "step-on")
     → / Space / bấm chuột: nhịp sau · ←: lùi một nhịp · hết nhịp mới sang slide sau
   - R chạy lại (về nhịp 0) · F toàn màn hình · <body data-autostep="2500"> tự tăng nhịp (kiosk)
   - Slide đăng ký phần chuyển động riêng bằng Deck.onPlay(fn), theo nhịp bằng Deck.onStep(fn)
   - Khổ sân khấu khác: <body data-stage="1080x1920"> (dọc điện thoại…) → Deck.size = {w, h}
   - Ảnh tĩnh / in: slide.html?print hoặc #print (#embed&print) → trạng thái cuối ngay, không chuyển động (Deck.print)
   - Ghi chú người nói: <aside class="notes">…</aside> (ẩn) → gửi cho bộ trình chiếu cùng tin "ready"
   - Trong bộ trình chiếu: phím B . O P H ? chuyển lên index.html (màn đen, tổng quan, người trình bày, trợ giúp)
   Hướng dẫn: references/design-system.md mục 6 · references/motion/steps.md
   ========================================================= */
const Deck = (() => {
  const stage = document.getElementById('stage');
  const body = document.body, root = document.documentElement;
  // Cờ trên địa chỉ: ?print · #print · #embed · #embed&print (tách theo ? # & ; ,)
  const flags = new Set((location.search + '&' + location.hash).toLowerCase().split(/[?#&;,]+/).map(s => s.split('=')[0]).filter(Boolean));
  const embedded = flags.has('embed');                   // nằm trong bộ trình chiếu index.html (slide.html#embed)
  const print = flags.has('print');                      // ảnh tĩnh / in: hiện ngay trạng thái cuối
  if (print) root.classList.add('print');
  const reduced = print || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hooks = [], stepHooks = [], hideHooks = [];
  let timers = [], anims = [];
  let step = 0;                                          // nhịp hiện tại (0 = chưa hiện nhịp nào)
  let active = !embedded || print;                       // slide đang được chiếu? (mở lẻ / ảnh tĩnh: luôn đúng)
  const safe = (fn, ...a) => { try { fn(...a); } catch (e) { console.error('[Deck]', e); } };

  // Khổ sân khấu: mặc định 1920×1080; <body data-stage="1080x1920"> (hoặc RỘNGxCAO bất kỳ) → biến --stage-w/--stage-h
  const size = (() => {
    const m = /^\s*(\d{3,5})\s*[x×*]\s*(\d{3,5})\s*$/i.exec(body.dataset.stage || '');
    return m ? { w: +m[1], h: +m[2] } : { w: 1920, h: 1080 };
  })();
  if (size.w !== 1920 || size.h !== 1080) {
    body.style.setProperty('--stage-w', size.w + 'px'); body.style.setProperty('--stage-h', size.h + 'px');
    const pg = document.createElement('style');           // in/xuất PDF: một trang đúng khổ sân khấu
    pg.textContent = `@page{size:${size.w}px ${size.h}px;margin:0}@media print{html,body{background:var(--bg)}}`;
    document.head.appendChild(pg);
  }

  // Co giãn sân khấu vừa mọi màn hình
  const scale = () => Math.min(innerWidth / size.w, innerHeight / size.h);
  const fit = () => { stage.style.transform = `translate(-50%,-50%) scale(${scale()})`; };
  addEventListener('resize', fit); fit();

  // Nạp nền: thử lần lượt từng file, hết thì gọi onFail
  function tryLoad(el, srcs, readyEvt, flag, onFail){
    let i = 0;
    const next = () => { if (i < srcs.length) el.src = srcs[i++]; else if (onFail) onFail(); };
    el.addEventListener('error', next);
    const stem = s => (s || '').split(/[\\/]/).pop().replace(/\.[^.]*$/, '');
    el.addEventListener(readyEvt, () => {
      el.classList.add('ready'); body.classList.add('has-bg', flag);
      // nền đang MƯỢN ảnh của slide khác (file đầu chuỗi chưa có) → giữ nhãn "chưa có ảnh nền" để không tưởng là đã xong
      if (i > 1 && stem(srcs[i - 1]) !== stem(srcs[0])) body.classList.add('bg-muon');
      // video nền: chỉ phát khi slide đang được chiếu; slide còn ẩn trong bộ trình chiếu thì dừng ở khung đầu (play() gọi resumeVideo để phát)
      if (el.play) { if (active) el.play().catch(() => {}); else el.pause(); }
    });
    next();
  }
  const list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
  const bgVid = document.getElementById('bgVid'), bgImg = document.getElementById('bgImg');
  const loadImage = () => bgImg && tryLoad(bgImg, list(body.dataset.image), 'load', 'has-img');
  // ảnh tĩnh / in (#print): luôn dùng ảnh, không dùng video, để ảnh chụp và bản PDF lần nào cũng giống nhau
  if (!print && bgVid && list(body.dataset.video).length) { bgVid.autoplay = false; tryLoad(bgVid, list(body.dataset.video), 'loadeddata', 'has-vid', loadImage); }
  else loadImage();

  // Chrome tạm dừng video khi tab bị ẩn → tự phát lại khi slide hiện ra (chỉ slide đang chiếu)
  const resumeVideo = () => { if (bgVid && bgVid.classList.contains('ready') && bgVid.paused) bgVid.play().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && active) resumeVideo(); });

  // Hẹn giờ / animation JS có theo dõi để huỷ sạch khi chạy lại
  // Chế độ ảnh tĩnh (print): hẹn giờ không chờ — xếp vào "đồng hồ ảo" rồi chạy ngay theo đúng thứ tự thời gian
  // (hẹn giờ lồng nhau tính tiếp từ mốc của hẹn giờ cha) → slide ra đúng trạng thái cuối như khi chạy thật
  let vq = [], vnow = 0, vseq = 0, vbusy = false, vsched = false;
  function flushVirtual(){
    if (vbusy) return; vbusy = true; vsched = false;
    let n = 0;
    while (vq.length && n++ < 20000) {
      let k = 0;
      for (let i = 1; i < vq.length; i++) if (vq[i].t < vq[k].t || (vq[i].t === vq[k].t && vq[i].i < vq[k].i)) k = i;
      const it = vq.splice(k, 1)[0];
      vnow = it.t; safe(it.fn);
    }
    vq = []; vnow = 0; vbusy = false;
  }
  const later = (fn, ms) => {
    if (print) {
      vq.push({ t: vnow + (Math.max(0, +ms) || 0), i: vseq++, fn });
      if (!vbusy && !vsched) { vsched = true; Promise.resolve().then(flushVirtual); }
      return 0;
    }
    const t = setTimeout(fn, ms); timers.push(t); return t;
  };
  const track = a => {
    anims.push(a);
    if (print && a) { try { a.finish(); } catch (e) { try { a.pause(); } catch (_) {} } }   // ảnh tĩnh: nhảy tới khung cuối (vòng lặp vô hạn: đứng yên)
    return a;
  };
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; anims.forEach(a => safe(() => a.cancel())); anims = []; if (!vbusy) vq = []; };

  // Đếm số: Deck.countTo(el, 0, 23689740, {delay, dur, fmt})
  const vnd = n => Math.round(n).toLocaleString('vi-VN');
  function countTo(el, from, to, { delay = 0, dur = 1400, fmt = n => Math.round(n) } = {}){
    const tok = el._tok = (el._tok || 0) + 1;
    el.textContent = fmt(from);
    // ảnh tĩnh / giảm chuyển động: không cuộn số — hiện thẳng số đích (đúng mốc delay; ảnh tĩnh thì ngay)
    if (reduced) { later(() => { if (el._tok === tok) el.textContent = fmt(to); }, delay); return; }
    later(() => {
      const t0 = performance.now();
      const tick = t => {
        if (el._tok !== tok) return;
        const p = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
        el.textContent = fmt(from + (to - from) * e);
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, delay);
  }

  // Gõ chữ từng ký tự từ mốc t0 (ms); trả về thời điểm gõ xong
  function type(el, text, t0, step = 55){
    el.textContent = '';
    [...text].forEach((ch, i) => later(() => { el.textContent += ch; }, t0 + i * step));
    return t0 + text.length * step;
  }

  // Toạ độ của một phần tử trong hệ toạ độ sân khấu (1920×1080 hoặc khổ data-stage)
  function toStage(el){
    const r = el.getBoundingClientRect(), sr = stage.getBoundingClientRect(), s = sr.width / size.w;
    return { x: (r.left - sr.left) / s, y: (r.top - sr.top) / s, w: r.width / s, h: r.height / s };
  }

  // ---------- Gửi tin lên bộ trình chiếu index.html (chỉ khi nằm trong nó) ----------
  const send = msg => { if (embedded) parent.postMessage(Object.assign({ deck: 1 }, msg), '*'); };

  // Thông tin cho bộ trình chiếu: ghi chú người nói <aside class="notes"> · tiêu đề (h1/h2 đầu tiên hoặc <title>) · kiểu chuyển cảnh
  const clean = s => (s || '').replace(/[ \t\u00a0]+/g, ' ').trim();
  function meta(){
    const n = document.querySelector('aside.notes');
    const notes = n ? n.textContent.split('\n').map(clean).join('\n').replace(/\n{3,}/g, '\n\n').trim() : '';
    const h = (stage && stage.querySelector('h1,h2')) || document.querySelector('h1,h2');
    let title = '';
    if (h) {
      const lines = h.querySelectorAll('.line');                 // tiêu đề nhiều dòng .mask>.line → nối bằng dấu cách
      title = clean(h.getAttribute('aria-label') || (lines.length ? [...lines].map(l => l.textContent).join(' ') : h.textContent).replace(/\s+/g, ' '));
    }
    // bg = chuỗi ảnh nền (data-image, đường dẫn tính từ slide) → bộ trình chiếu làm ảnh thu nhỏ cho Tổng quan / màn hình người trình bày
    return { notes, title: title || clean(document.title), transition: body.dataset.transition || '', bg: list(body.dataset.image) };
  }

  // ---------- Nhịp bấm: data-step="k" (k ≥ 1) hiện khi nhịp hiện tại ≥ k ----------
  // data-step rỗng/0 = luôn hiện. Đếm lại mỗi lần cần → phần tử data-step do JS thêm sau vẫn được tính.
  const stepOf = el => parseInt(el.dataset.step, 10) || 0;
  const stepEls = () => document.querySelectorAll('[data-step]');
  function countSteps(){ let m = 0; for (const el of stepEls()) m = Math.max(m, stepOf(el)); return m; }
  function paint(n){ for (const el of stepEls()) el.classList.toggle('step-on', stepOf(el) <= n); }
  const report = () => send({ step, steps: countSteps() });

  // Tự tăng nhịp (kiosk): <body data-autostep="2500"> — bấm tay thì đếm lại từ đầu
  const autoMs = parseInt(body.dataset.autostep, 10) || 0;
  let autoT = 0;
  function armAuto(){
    clearTimeout(autoT); autoT = 0;
    if (autoMs > 0 && active && step < countSteps()) autoT = setTimeout(() => { autoT = 0; next(); }, autoMs);
  }

  function goStep(n){
    n = Math.max(0, Math.min(countSteps(), Math.round(+n) || 0));
    if (n === step) return false;
    const dir = n > step ? 1 : -1;
    step = n; paint(n);
    stepHooks.forEach(fn => safe(fn, n, dir));
    report(); armAuto();
    return true;
  }
  const next = () => step < countSteps() && goStep(step + 1);   // true = đã dùng một nhịp
  const prev = () => step > 0 && goStep(step - 1);               // true = đã lùi một nhịp

  // Chạy (lại) slide. play({end:true}) = vào theo chiều lùi → hiện sẵn mọi nhịp
  function play(o){
    const end = print || !!(o && o.end === true);         // ảnh tĩnh: luôn hiện sẵn mọi nhịp
    clearAll();
    stage.classList.add('step-instant');                 // về nhịp 0 tức thì, không chạy chuyển tiếp ngược
    step = 0; paint(0);
    // bgNow: bộ trình chiếu tự làm chuyển cảnh (wipe/zoom/blur/cut) → nền hiện ngay, không mờ dần 1,4s (deck.css .bg-now)
    stage.classList.toggle('bg-now', !!(o && o.bgNow));
    stage.classList.remove('play'); void stage.offsetWidth; stage.classList.add('play');
    stage.classList.remove('step-instant');
    if (end) { step = countSteps(); paint(step); }
    resumeVideo();
    hooks.forEach(fn => safe(fn));
    stepHooks.forEach(fn => safe(fn, step, 0));          // dir 0 = đặt lại nhịp khi slide chạy
    if (print) flushVirtual();                            // ảnh tĩnh: chạy hết hẹn giờ ngay → trạng thái cuối
    report(); armAuto();
  }

  // Bộ trình chiếu ẩn slide này: dừng hẹn giờ, video; vòng lặp hiệu ứng FX tự dừng theo Deck.active
  function hide(){
    active = false; early = null;
    clearTimeout(autoT); autoT = 0;
    clearAll();
    if (bgVid && !bgVid.paused) bgVid.pause();
    hideHooks.forEach(fn => safe(fn));
  }

  // Mọi thao tác điều khiển xếp hàng SAU lần chạy đang chờ (phím đến trước lệnh play thì không bị đặt lại mất)
  let pending = Promise.resolve();
  const queue = fn => { pending = pending.then(fn).catch(e => console.error('[Deck]', e)); };

  // Phím/bấm tới lúc slide CHƯA được chiếu (bộ trình chiếu vừa đổi sang, lệnh play còn trên đường tới):
  // không xử lý trên nhịp cũ của lần chiếu trước (dễ nhảy cóc slide) → giữ thao tác cuối, làm ngay sau khi slide chạy
  let early = null;

  // Tiến/lùi: dùng nhịp trước; hết nhịp → xin bộ trình chiếu đổi slide (mở lẻ thì thôi)
  function advance(dir, skip){
    if (embedded && !active) { early = [dir, skip]; return; }
    if (!skip && (dir > 0 ? next() : prev())) return;
    send({ nav: dir });
  }

  // Parallax nhẹ theo chuột: data-parallax="x,y" (số âm = lùi ra sau)
  const layers = print ? [] : [...document.querySelectorAll('[data-parallax]')].map(el => [el, el.dataset.parallax.split(',').map(Number)]);
  if (layers.length) addEventListener('mousemove', e => {
    const nx = e.clientX / innerWidth * 2 - 1, ny = e.clientY / innerHeight * 2 - 1;
    for (const [el, [kx, ky]] of layers) el.style.transform = `translate(${nx * kx}px,${ny * ky}px)`;
  });

  const toggleFs = () => {
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(() => {});
  };
  const NEXT = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'], PREV = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];
  // Gõ/bấm vào ô nhập, link, hoặc phần tử có data-nonav → không chuyển nhịp/slide
  const noNav = t => !!(t && t.closest && t.closest('[data-nonav],a[href],input,select,textarea,[contenteditable]'));
  // Phím của bộ trình chiếu (B hoặc . màn đen · O tổng quan · P người trình bày · H hoặc ? trợ giúp): trong bộ trình chiếu thì
  // chuyển lên index.html {deck:1, key}. Đọc cả e.code → vẫn nhận khi bộ gõ tiếng Việt đang bật.
  const RKEY = { KeyB: 'b', Period: '.', KeyO: 'o', KeyP: 'p', KeyH: 'h' };
  const runnerKey = e => { const k = (e.key || '').toLowerCase(); return k.length === 1 && 'b.oph?'.includes(k) ? k : (RKEY[e.code] || ''); };

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || noNav(e.target)) return;
    const k = e.key;
    if (embedded && runnerKey(e)) { e.preventDefault(); return send({ key: runnerKey(e) }); }
    if (k === 'r' || k === 'R') return queue(() => play());
    if (k === 'f' || k === 'F') return embedded ? send({ fs: 1 }) : toggleFs();
    if (embedded && (k === 'Home' || k === 'End')) { e.preventDefault(); return send({ jump: k === 'Home' ? 0 : -1 }); }
    const dir = NEXT.includes(k) ? 1 : PREV.includes(k) ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    queue(() => advance(dir, e.shiftKey));               // Shift + mũi tên: bỏ qua nhịp, sang slide luôn
  });
  if (embedded) document.addEventListener('click', e => { if (!noNav(e.target)) queue(() => advance(1)); });
  else stage.addEventListener('click', e => { if (!noNav(e.target)) queue(() => { if (!next()) play(); }); });   // không còn nhịp → chạy lại như cũ

  // Chờ font tải xong (chữ tiếng Việt không nhảy) VÀ trang đọc xong (script riêng của slide đã kịp đăng ký Deck.onPlay), rồi chạy
  const domReady = new Promise(r => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r, { once: true }) : r()));
  const fontsReady = Promise.all([domReady, Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))])]);
  const frame = () => new Promise(r => requestAnimationFrame(r));

  // Trong bộ trình chiếu (index.html nạp slide với #embed): slide chờ lệnh "play", báo số nhịp,
  // tự xử lý phím/bấm/vuốt theo nhịp; hết nhịp thì xin đổi slide bằng tin {nav: ±1}
  if (embedded) {
    addEventListener('message', e => {
      const d = e.data;
      if (!d || e.source !== parent) return;
      if (d.deck === 'play') {
        if (active && print && stage.classList.contains('play')) return;   // ảnh tĩnh đã ở trạng thái cuối → không chạy lại
        active = true;
        pending = pending.then(() => fontsReady).then(frame).then(() => {
          if (!active) return;
          play({ end: d.end === true, bgNow: d.bgNow === true });
          const q = early; early = null;
          if (q) advance(q[0], q[1]);                     // thao tác đến sớm (xem advance)
        }).catch(err => console.error('[Deck]', err));
      } else if (d.deck === 'key') queue(() => advance(d.dir < 0 ? -1 : 1, !!d.skip));
      else if (d.deck === 'hide') hide();
    });
    let tx = null, lastMove = 0;
    addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
    addEventListener('touchend', e => {
      if (tx === null) return;
      const dx = e.changedTouches[0].clientX - tx; tx = null;
      if (Math.abs(dx) > 40) queue(() => advance(dx < 0 ? 1 : -1));
    }, { passive: true });
    addEventListener('mousemove', () => { const t = Date.now(); if (t - lastMove > 400) { lastMove = t; send({ move: 1 }); } });
    // "sẵn sàng" kèm ghi chú người nói, tiêu đề, kiểu chuyển cảnh (bộ trình chiếu cũ bỏ qua các trường lạ — không sao)
    fontsReady.then(() => send(Object.assign({ ready: 1, v: 2, steps: countSteps() }, meta())));
    if (print) pending = fontsReady.then(frame).then(() => play());   // ảnh tĩnh trong bộ trình chiếu: hiện trạng thái cuối ngay, không chờ lệnh
  } else pending = fontsReady.then(frame).then(() => play());

  return {
    stage, embedded, reduced, print, size,
    onPlay: fn => hooks.push(fn), onStep: fn => stepHooks.push(fn), onHide: fn => hideHooks.push(fn),
    later, track, countTo, vnd, type, toStage, play, meta,
    next, prev, goStep,
    get active(){ return active; },                       // slide này đang được chiếu?
    get step(){ return step; },                           // nhịp hiện tại (0 = chưa hiện nhịp nào)
    get steps(){ return countSteps(); }                   // tổng số nhịp (data-step lớn nhất; 0 = không có)
  };
})();
