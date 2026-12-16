// فواصل فيديو سينمائية (بيئة فقط، بلا أشخاص).
// playCine(url | [urls], caption, onEnd)
// - الانتقال بين المقاطع: تلاشٍ متقاطع (لا قطع مفاجئ).
// - الخروج إلى اللعبة: يبدأ onEnd أثناء التلاشي، فتظهر البيئة تحت الفيديو تدريجياً.
window.playCine = function (url, caption, onEnd) {
  const list = Array.isArray(url) ? url : [url], RATE = 0.6, XF = 1.0, OUT = 1.4;
  let k = 0, cur = null, finished = false;
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;opacity:0;transition:opacity .9s ease';
  const mk = src => {
    const v = document.createElement('video');
    v.src = src; v.playsInline = true; v.defaultPlaybackRate = RATE; v.playbackRate = RATE;
    v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity ' + XF + 's ease';
    ov.insertBefore(v, ov.firstChild); return v;
  };
  const grade = document.createElement('div'); // vignette + warm tone so every clip sits in the same world as the game
  grade.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,.55) 100%),linear-gradient(rgba(255,196,120,.07),rgba(255,196,120,.07))';
  const cap = document.createElement('div');
  cap.textContent = caption || ''; cap.style.cssText = 'position:absolute;bottom:9%;left:0;right:0;text-align:center;color:#f3e8d0;font:600 24px "Segoe UI",Tahoma,sans-serif;text-shadow:0 2px 10px #000;letter-spacing:1px;opacity:0;transition:opacity 1.2s ease .6s';
  const sk = document.createElement('button');
  sk.textContent = 'تخطّي ▸'; sk.style.cssText = 'position:absolute;top:14px;left:14px;background:#0008;color:#fff;border:1px solid #fff5;border-radius:8px;padding:6px 14px;font:15px "Segoe UI",Tahoma;cursor:pointer';
  const guard = setTimeout(() => done(), 20000 + 10000 * (list.length - 1));
  const done = () => {
    if (finished) return; finished = true; clearTimeout(guard);
    ov.style.transition = 'opacity ' + OUT + 's ease'; ov.style.opacity = 0; cap.style.opacity = 0;
    onEnd && onEnd(); // the game starts fading in underneath while the film dissolves away
    setTimeout(() => ov.remove(), OUT * 1000 + 100);
  };
  sk.onclick = done;
  const next = (v, adv) => {
    if (adv.v) return; adv.v = true;
    if (k + 1 < list.length) { const n = mk(list[++k]); play(n); n.play().catch(() => { }); requestAnimationFrame(() => n.style.opacity = 1); v.style.opacity = 0; setTimeout(() => v.remove(), XF * 1000 + 100); cur = n; }
    else done();
  };
  const play = v => {
    const adv = { v: false };
    v.ontimeupdate = () => { const remain = (v.duration - v.currentTime) / RATE; if (remain < (k + 1 < list.length ? XF : OUT * .7)) next(v, adv); };
    v.onended = () => next(v, adv); v.onerror = () => next(v, adv);
  };
  ov.append(grade, cap, sk); document.body.appendChild(ov);
  cur = mk(list[0]); play(cur);
  requestAnimationFrame(() => { ov.style.opacity = 1; cur.style.opacity = 1; cap.style.opacity = 1; });
  cur.play().catch(() => { cur.muted = true; cur.play().catch(() => done()); });
};
