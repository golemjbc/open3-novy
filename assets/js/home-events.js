// Úvodní stránka: banner pod menu - střídají se nadcházející akce s fotkou a ke každé
// jedna volná kniha z Knihovny (2026-12-28). Akce se berou samy z loadPublicEvents (auth.js),
// proběhlé se vynechají. Bez akcí se banner schová, bez knih zůstanou jen akce.
(function () {
  const section = document.getElementById('home-banner');
  if (!section) return;

  function parse(str) {
    const m = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec((str || '').trim());
    if (!m) return null;
    return { d: +m[1], m: +m[2], y: +m[3], hasTime: !!m[4], date: new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) };
  }
  function toView(e) {
    const from = parse(e['datum od']);
    if (!from) return null;
    const to = parse(e.datum_do) || from;
    const end = to.hasTime && to !== from ? to.date : new Date(to.y, to.m - 1, to.d, 23, 59, 59);
    const sameDay = from.d === to.d && from.m === to.m && from.y === to.y;
    let short = `${from.d}.${from.m}.`;
    if (!sameDay) short = from.m === to.m && from.y === to.y ? `${from.d}.–${to.d}.${to.m}.` : `${from.d}.${from.m}.–${to.d}.${to.m}.`;
    const long = (sameDay && sameDayRange(e['datum od'], e.datum_do)) || (from.y === to.y ? short + to.y : `${from.d}.${from.m}.${from.y} – ${to.d}.${to.m}.${to.y}`);
    const drive = /\/d\/([\w-]+)/.exec(e.obrazek || '');
    return {
      name: e.nazev || '', place: e['místo'] || '', from, end, long, regEnd: parse(e.registrace_konec),
      url: 'detail-akce.html?event_id=' + encodeURIComponent(e.event_id),
      img: drive ? `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w1200` : (e.obrazek || ''),
    };
  }
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

  // Bez uvedeného času se počítají jen dny, ať odpočet nepředstírá přesnou hodinu.
  function remaining(target, now) {
    if (!target.hasTime) {
      const days = Math.round((new Date(target.y, target.m - 1, target.d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      return days > 0 ? `za ${days} ${plural(days, 'den', 'dny', 'dní')}` : 'dnes';
    }
    const s = Math.floor((target.date - now) / 1000);
    const days = Math.floor(s / 86400);
    const two = (n) => String(n).padStart(2, '0');
    const time = `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
    return days ? `za ${days} ${plural(days, 'den', 'dny', 'dní')} ${time}` : `za ${time}`;
  }
  // Nejdřív odpočet do konce přihlašování, po něm do začátku akce (na žádost 2026-12-28).
  function countdownText(v, now) {
    if (now >= v.from.date) return 'Právě probíhá';
    const reg = v.regEnd;
    if (reg && now < (reg.hasTime ? reg.date : new Date(reg.y, reg.m - 1, reg.d, 23, 59, 59))) return 'Přihlášky končí ' + remaining(reg, now);
    return 'Začíná ' + remaining(v.from, now);
  }

  // Volné knihy z veřejného katalogu, pokaždé v jiném pořadí.
  function loadFreeBooks() {
    return fetch(API_BASE + '/api/library-catalog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(r => (r.ok ? r.json() : { titles: [] }))
      .then(d => (d.titles || []).filter(t => t.cover_url && (t.copies || []).some(c => c.status === 'dostupna' && c.listing === 'active')))
      .then(list => list.map(t => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]))
      .catch(() => []);
  }

  function render(views, booksPromise) {
    section.innerHTML = `
      <div class="home-row">
        <div class="home-stage">${views.map(v => `
          <a class="home-slide" href="${oooEsc(v.url)}">
            ${v.img ? `<img src="${oooEsc(v.img)}" alt="">` : ''}
            <div class="home-slide-body"><div><strong>${oooEsc(v.name)}</strong><span>${oooEsc(v.long)}${v.place ? ' · ' + oooEsc(v.place) : ''}</span></div><div class="home-count"></div></div>
          </a>`).join('')}</div>
        <div class="home-books"></div>
      </div>
      <div class="home-tabs">${views.map(v => `<button type="button" class="home-tab" aria-label="${oooEsc(v.name)}"><span><i></i></span></button>`).join('')}</div>`;
    section.classList.add('home-auto');
    const all = (sel) => [...section.querySelectorAll(sel)];
    const slides = all('.home-slide'), tabs = all('.home-tab'), counts = all('.home-count');
    const stage = section.querySelector('.home-stage'), booksBox = section.querySelector('.home-books');
    let bookEls = [], step = 0, current = 0;

    function show(i) {
      current = (i + views.length) % views.length;
      slides.forEach((el, k) => el.classList.toggle('active', k === current));
      // Odebrat, překreslit, přidat - ať se průběh spustí znovu i při jediné akci.
      tabs.forEach(el => el.classList.remove('active'));
      void section.offsetWidth;
      tabs[current].classList.add('active');
      bookEls.forEach((el, k) => el.classList.toggle('active', k === step % bookEls.length));
    }
    function go(i) { step++; show(i); }
    // Jakmile si člověk vybírá sám, samo se to už nepřepíná.
    function pick(i) { section.classList.remove('home-auto'); go(i); }
    tabs.forEach((el, i) => {
      el.addEventListener('click', () => pick(i));
      el.addEventListener('animationend', () => { if (section.classList.contains('home-auto')) go(current + 1); });
    });
    let startX = null, startY = 0;
    stage.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; startY = e.touches[0].clientY; }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (startX === null) return;
      const dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
      startX = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) pick(current + (dx < 0 ? 1 : -1));
    }, { passive: true });

    function tick() { const now = new Date(); counts.forEach((el, i) => { el.textContent = countdownText(views[i], now); }); }
    tick();
    setInterval(tick, 1000);
    show(0);

    booksPromise.then(books => {
      if (!books.length) { section.querySelector('.home-row').classList.add('no-book'); return; }
      booksBox.innerHTML = books.map(t => `
        <a class="home-book" href="knihovna.html#t=${encodeURIComponent(t.id)}">
          <img src="${oooEsc(API_BASE + t.cover_url)}" alt="">
          <div><small>K půjčení v knihovně</small><strong>${oooEsc(t.nazev)}</strong><span>${oooEsc((t.autori || [])[0] || '')}</span></div>
        </a>`).join('');
      bookEls = all('.home-book');
      bookEls[step % bookEls.length].classList.add('active');
    });
  }

  const booksPromise = loadFreeBooks();
  loadPublicEvents()
    .then(events => (events || []).map(toView).filter(v => v && v.end > new Date()).sort((a, b) => a.from.date - b.from.date).slice(0, 5))
    .catch(() => [])
    .then(views => { if (views.length) render(views, booksPromise); else section.classList.add('hidden'); });
})();
