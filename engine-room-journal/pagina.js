// Scherm van de trendpagina: alleen lezen. Alle grafieken delen dezelfde tijdlijn, sliders en aanwijslijn.
const $ = id => document.getElementById(id);
const maak = (soort, kenmerken = {}, ...kinderen) => {
  const e = Object.assign(document.createElement(soort), kenmerken);
  e.append(...kinderen);
  return e;
};
const BLAUW = '#1F4E79';
let DATA, NU, EERSTE; // de metingen, vandaag en de eerste ronde
let lijst, mee, groep, groepen, rest, van, tot, wijs = null, gepland = false, periode;
let kaarten = [];

const toon = (dag, o) => datum(dag).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
/** Tekst die op de telefoon wegvalt, zodat een slider daar op één regel past. */
const pc = tekst => maak('span', { className: 'pc', textContent: tekst });
const kortMaand = dag => toon(dag, { month: 'short' }) + ' ' + String(datum(dag).getUTCFullYear()).slice(2);
const lang = dag => toon(dag, { day: 'numeric', month: 'short', year: 'numeric' });
/** "1–31 Oct 2025" of "29 Sep – 5 Oct 2025": zo kort dat het op de telefoon naast de naam past. */
const reeks = (a, b) => {
  const m = { month: 'short', year: 'numeric' }, een = toon(a, m) === toon(b, m);
  return toon(a, een ? { day: 'numeric' } : { day: 'numeric', month: 'short' }) + (een ? '–' : ' – ') + lang(b);
};
const leidGetal = (v, k) => v.toFixed(k.hi - k.lo >= 30 ? 0 : 1);

/** Tekent hooguit één keer per schermbeeld opnieuw, hoe snel er ook wordt geschoven. */
function plan(rekenen) {
  if (rekenen) mee = null;
  if (gepland) return;
  gepland = true;
  requestAnimationFrame(() => { gepland = false; if (!mee) bereken(); kaarten.forEach(k => { if (k.zichtbaar) teken(k); }); });
}

// ---------- Lijst kiezen en sliders ----------

function kies(l) {
  lijst = l;
  voorbereiden(DATA, l, NU);
  [...$('lijsten').children].forEach((b, i) => b.setAttribute('aria-selected', DATA.lists[i] === l));
  $('sliders').replaceChildren(...l.leidend.map(schuif), periodeSchuif());
  bouwGrafieken();
  plan(true);
}

function schuif(k) {
  const stap = 10 ** (Math.floor(Math.log10(Math.max(1e-9, k.hi - k.lo))) - 2);
  const vink = maak('input', { type: 'checkbox', checked: k.aan });
  const balk = maak('input', { type: 'range', min: k.lo, max: k.hi, step: stap, value: k.stand, ariaLabel: k.naam });
  const getal = maak('b'), gebied = maak('i'), spoor = maak('div', { className: 'spoor' }, gebied, balk);
  const pct = maak('select', { ariaLabel: 'Range around ' + k.naam }, ...[2, 5, 7.5, 10, 15, 20, 30].map(p => new Option('±' + p + ' %', p, false, p === k.procent)));
  const vak = maak('div', {}, maak('div', { className: 'kop' }, maak('label', {}, vink, k.naam), getal), spoor,
    maak('div', { className: 'onder' }, maak('span', { textContent: leidGetal(k.lo, k) }), pct, maak('span', { textContent: leidGetal(k.hi, k) })));
  const zet = () => {
    k.half = (k.hi - k.lo) * k.procent / 100;
    vak.className = k.aan ? '' : 'uit';
    const deel = v => Math.max(0, Math.min(1, (v - k.lo) / (k.hi - k.lo || 1)));
    spoor.style.setProperty('--a', deel(k.stand - k.half));
    spoor.style.setProperty('--b', deel(k.stand + k.half));
    getal.replaceChildren(...k.aan ? [leidGetal(k.stand, k), pc(' (' + leidGetal(k.stand - k.half, k) + '–' + leidGetal(k.stand + k.half, k) + ') ' + k.p.unit)] : ['all', pc(' values')]);
    if (k.weg.length) getal.append(maak('button', { textContent: k.weg.length, ariaLabel: k.weg.length + ' readings left out', onclick: () => toonWeg(k) }));
    plan(true);
  };
  vink.onchange = () => { k.aan = vink.checked; zet(); };
  balk.oninput = () => { k.stand = +balk.value; if (!k.aan) k.aan = vink.checked = true; zet(); };
  pct.onchange = () => { k.procent = +pct.value; zet(); };
  zet();
  return vak;
}

function toonWeg(k) {
  $('weg').querySelector('h2').textContent = k.naam + ': ' + k.weg.length + (k.weg.length === 1 ? ' reading' : ' readings') + ' left out';
  $('weg').querySelector('ul').replaceChildren(...k.weg.map(e => maak('li', { textContent: e[1] + ' ' + k.p.unit + ' · ' + lang(e[0]) })));
  $('weg').showModal();
}

function periodeSchuif() {
  const a = maak('input', { type: 'range', ariaLabel: 'Period from' }), b = maak('input', { type: 'range', ariaLabel: 'Period to' });
  for (const e of [a, b]) Object.assign(e, { min: EERSTE, max: NU, step: 1 });
  const getal = maak('b'), spoor = maak('div', { className: 'spoor twee' }, maak('i'), a, b);
  periode = () => {
    a.value = van; b.value = tot;
    spoor.style.setProperty('--a', (van - EERSTE) / (NU - EERSTE));
    spoor.style.setProperty('--b', (tot - EERSTE) / (NU - EERSTE));
    getal.replaceChildren(pc(lang(van) + ' – ' + lang(tot)), maak('span', { className: 'tel', textContent: tot - van < 200 ? toon(van, { day: 'numeric', month: 'short' }) + ' – ' + toon(tot, { day: 'numeric', month: 'short' }) : kortMaand(van) + ' – ' + kortMaand(tot) }));
  };
  a.oninput = () => zetPeriode(Math.min(+a.value, tot - 7), tot);
  b.oninput = () => zetPeriode(van, Math.max(+b.value, van + 7));
  periode();
  return maak('div', { className: 'periode' }, maak('div', { className: 'kop' }, maak('label', { textContent: 'Period' }), getal), spoor,
    maak('div', { className: 'onder' }, maak('span', { textContent: lang(EERSTE) }), maak('span', { textContent: lang(NU) })));
}

function zetPeriode(a, b) {
  van = Math.max(EERSTE, Math.round(a));
  tot = Math.min(NU, Math.round(b));
  periode();
  plan(true);
}

// ---------- Grafieken ----------

const ziet = new IntersectionObserver(es => { es.forEach(e => { e.target.kaart.zichtbaar = e.isIntersecting; }); plan(); }, { rootMargin: '300px' });

function bouwGrafieken() {
  ziet.disconnect();
  wijs = null;
  kaarten = [];
  const uit = [], woord = $('zoek').value.trim().toLowerCase();
  for (const l of [true, false]) {
    const deel = lijst.metingen.filter(p => p.let === l && p.name.toLowerCase().includes(woord));
    if (deel.length) uit.push(maak('h2', { textContent: l ? 'Needs attention' : 'Stable' }), ...deel.map(kaart));
  }
  $('grafieken').replaceChildren(...(uit.length ? uit : [maak('p', { id: 'leeg', textContent: 'No readings found' })]));
}

/**
 * Lijnkleur uit de kleur van de regel in Excel: dezelfde tint, zo nodig donkerder tot hij op wit goed te zien is.
 * Zonder kleur in Excel (wit) of bij een oudere server blijft de lijn blauw.
 */
function lijnKleur(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex) || /^#f{6}$/i.test(hex)) return BLAUW;
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), hoog = Math.max(...c), laag = Math.min(...c);
  const helder = r => r.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
  const licht = (hoog + laag) / 2, fel = hoog === laag ? 0 : 1 / (1 - Math.abs(2 * licht - 1));
  let rgb = c;
  for (let l = licht; helder(rgb) > .3 && l > 0; l -= .01) rgb = c.map(v => l + (v - licht) * fel * (1 - Math.abs(2 * l - 1)));
  return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
}

function kaart(p) {
  const k = { p, kleur: lijnKleur(p.color), canvas: maak('canvas'), verschil: maak('small'), getal: maak('output') };
  k.kop = maak('header', { title: 'Larger / smaller' }, maak('h3', { textContent: p.name }), k.verschil, k.getal);
  k.vak = maak('article', { className: p.let ? 'let' : '' }, k.kop, k.canvas);
  k.vak.kaart = k;
  const groter = () => { k.groot = k.vak.classList.toggle('groot'); plan(); };
  k.kop.onclick = groter;
  wijzer(k, groter);
  ziet.observe(k.vak);
  kaarten.push(k);
  return k.vak;
}

/**
 * Muis: aanwijzen = lijn en waarde in alle grafieken; slepen = inzoomen op de tijdlijn; klikken = groter.
 * Vinger: tikken of zijwaarts vegen = lijn en waarde, nog eens tikken = weg. Scrollen kiest niets.
 */
function wijzer(k, groter) {
  const c = k.canvas, dagBij = e => { const r = c.getBoundingClientRect(); return van + (e.clientX - r.left - k.l) / (k.r - k.l) * (tot + 1 - van); };
  let start = null, vinger = false, veegt = false;
  c.onpointerdown = e => {
    start = { x: e.clientX, y: e.clientY, dag: dagBij(e) };
    vinger = e.pointerType !== 'mouse';
    veegt = false;
    if (vinger) return;
    c.setPointerCapture(e.pointerId);
    wijs = { dag: start.dag, k };
    plan();
  };
  c.onpointermove = e => {
    if (e.pointerType !== 'mouse') {
      if (!start) return;
      const dx = Math.abs(e.clientX - start.x), dy = Math.abs(e.clientY - start.y);
      if (!veegt && (dx < 12 || dx < 2 * dy)) return;
      veegt = true;
    } else if (!e.movementX && !e.movementY) return; // de pagina schuift onder een stilstaande muis door
    wijs = { dag: dagBij(e), k };
    if (start && !vinger && Math.abs(e.clientX - start.x) > 6) wijs.van = start.dag;
    plan();
  };
  c.onpointerup = e => {
    if (vinger) { start = null; return; }
    if (wijs && wijs.van != null) { const [a, b] = [wijs.van, wijs.dag].sort((x, y) => x - y); wijs = null; if (b - a >= 2) zetPeriode(a, Math.max(b, a + 7)); }
    else if (start) groter();
    start = null;
    plan();
  };
  // Een tik geeft 'click'; scrollen, ook het stoppen ervan met de vinger, niet
  c.onclick = e => {
    if (!vinger || veegt) return;
    const dag = dagBij(e), zelfde = wijs && wijs.k === k && Math.abs(dag - wijs.dag) / (tot + 1 - van) * (k.r - k.l) < 16;
    wijs = zelfde ? null : { dag, k };
    plan();
  };
  c.onpointercancel = () => { start = null; };
  c.onpointerleave = e => { if (e.pointerType === 'mouse' && !start) { wijs = null; plan(); } };
}

function bereken() {
  const aan = lijst.leidend.filter(k => k.aan), breed = $('grafieken').clientWidth - 70;
  mee = selectie(lijst, aan);
  groep = GROEPEN.find(g => $('punt').value ? g.naam === $('punt').value : (tot - van + 1) / breedteVan(g) * 9 <= breed) || GROEPEN[6];
  groepen = groepeer(lijst, mee, van, tot, groep);
  rest = groepeer(lijst, mee.map(m => !m), van, tot, GROEPEN[0]);
  let alle = 0, binnen = 0;
  lijst.dagen.forEach((d, i) => { if (d >= van && d <= tot) { alle++; if (mee[i]) binnen++; } });
  $('punt').options[0].textContent = 'auto' + ($('punt').value ? '' : ' (' + groep.naam + ')');
  $('teller').textContent = binnen + ' of ' + alle + ' rounds in this range and period';
  $('kort').textContent = binnen + ' of ' + alle + ' rounds · ' + kortMaand(van) + ' – ' + kortMaand(tot);
  kaarten.forEach(k => { k.punten = null; });
}

/** 1, 2, 2,5 of 5 maal een macht van 10. */
function mooieStap(ruw) {
  const macht = 10 ** Math.floor(Math.log10(ruw));
  return [1, 2, 2.5, 5, 10].find(m => m * macht >= ruw * 0.999999) * macht;
}

/** Schaal van de waarde-as; losse typfouten rekken de as niet op (ze komen als driehoekje aan de rand). */
function schaal(k) {
  const y = [...k.punten, ...k.rest].map(p => p.y).sort((a, b) => a - b), s = k.p.spreiding;
  const q = f => y[Math.round((y.length - 1) * f)], ruim = Math.max(q(.97) - q(.03), 8 * s);
  const goed = y.length < 12 ? y : y.filter(v => v >= q(.03) - ruim && v <= q(.97) + ruim);
  let lo = goed[0], hi = goed[goed.length - 1];
  if (k.groot) { lo -= 2 * s; hi += 2 * s; }
  else if (hi - lo < 8 * s) { const onder = (lo + hi - 8 * s) / 2; lo = lo >= 0 ? Math.max(0, onder) : onder; hi = lo + 8 * s; }
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const stap = mooieStap((hi - lo) / (k.groot ? 6 : 4));
  return { lo: Math.floor(lo / stap + 1e-9) * stap, hi: Math.ceil(hi / stap - 1e-9) * stap, stap };
}

function teken(k) {
  if (!k.punten) {
    k.punten = punten(k.p, groepen);
    k.rest = $('rest').checked ? punten(k.p, rest) : [];
    k.verschil.textContent = verschil(k);
  }
  const c = k.canvas, d = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight, g = c.getContext('2d');
  if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '12px Roboto,system-ui,Arial,sans-serif';
  const l = k.l = 46, r = k.r = W - 8, boven = 8, onder = H - 20, pt = k.punten;
  const x = dag => l + (dag - van) / (tot + 1 - van) * (r - l);
  const lijn = (x1, y1, x2, y2, kleur, dik = 1) => { g.strokeStyle = kleur; g.lineWidth = dik; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  g.fillStyle = '#5f6368';
  if (!pt.length && !k.rest.length) { g.textAlign = 'center'; g.fillText('No readings in this range and period', W / 2, H / 2); k.getal.textContent = ''; return; }
  const s = schaal(k), y = v => onder - (v - s.lo) / (s.hi - s.lo) * (onder - boven), dec = Math.min(3, (String(+s.stap.toPrecision(3)).split('.')[1] || '').length);
  g.textAlign = 'right';
  for (let v = s.lo; v <= s.hi + s.stap / 1e6; v += s.stap) { lijn(l, y(v), r, y(v), '#0000001a'); g.fillText(v.toFixed(dec), l - 6, y(v) + 4); }
  tijdas(g, x, boven, onder, H, r - l, lijn);

  // Lijn (en band) per stuk zonder groot gat
  const kleur = k.kleur, ruimte = (r - l) / (tot + 1 - van) * breedteVan(groep), dicht = ruimte < 16;
  const gat = Math.max(1.6 * breedteVan(groep), 22), buiten = p => p.y < s.lo || p.y > s.hi, binnen = pt.filter(p => !buiten(p));
  const stukken = [];
  binnen.forEach((p, i) => { if (!i || p.x - binnen[i - 1].x > gat) stukken.push([]); stukken[stukken.length - 1].push(p); });
  g.save();
  g.beginPath(); g.rect(l, 0, r - l + 8, H); g.clip();
  g.lineJoin = 'round';
  g.fillStyle = '#c3c8ce';
  for (const p of k.rest) if (!buiten(p)) { g.beginPath(); g.arc(x(p.x), y(p.y), 1.7, 0, 7); g.fill(); }
  for (const st of stukken) {
    if (k.groot && k.p.spreiding && st.length > 1) {
      g.beginPath();
      st.forEach(p => g.lineTo(x(p.x), y(p.y + 2 * k.p.spreiding)));
      [...st].reverse().forEach(p => g.lineTo(x(p.x), y(p.y - 2 * k.p.spreiding)));
      g.fillStyle = kleur + '1c'; g.fill();
    }
    g.beginPath();
    st.forEach(p => g.lineTo(x(p.x), y(p.y)));
    g.strokeStyle = kleur + (dicht ? 'aa' : ''); g.lineWidth = dicht ? 1.5 : 2; g.stroke();
  }
  // Punten: open bij 1–2 rondes, behalve als de punten dicht op elkaar staan of elk punt één ronde is
  const straal = dicht ? Math.max(1.6, Math.min(2.6, ruimte / 3)) : 3.5;
  for (const p of pt) {
    if (buiten(p)) {
      const op = p.y > s.hi, py = op ? boven : onder, ri = op ? 1 : -1;
      g.fillStyle = '#D70015'; g.beginPath(); g.moveTo(x(p.x), py); g.lineTo(x(p.x) - 5, py + 8 * ri); g.lineTo(x(p.x) + 5, py + 8 * ri); g.fill();
      continue;
    }
    const open = !dicht && groep.naam !== 'round' && p.n < 3;
    g.beginPath(); g.arc(x(p.x), y(p.y), straal, 0, 7);
    g.fillStyle = open ? '#fff' : kleur; g.fill();
    if (open) { g.strokeStyle = kleur; g.lineWidth = 1.5; g.stroke(); }
  }
  g.restore();
  aanwijzer(k, g, x, y, boven, onder, W, buiten, s, kleur);
}

/** Lijnen op de tijdas: jaren, maanden en bij inzoomen weken en dagen; tekst alleen waar plaats is. */
function tijdas(g, x, boven, onder, H, breed, lijn) {
  const perDag = breed / (tot + 1 - van);
  if (perDag * 7 > 14) for (let m = Math.ceil((van + 3) / 7) * 7 - 3; m <= tot; m += 7) lijn(x(m), boven, x(m), onder, '#0000000b');
  const weken = perDag * 7 > 60;
  g.textAlign = 'left';
  let vrij = -1e9;
  const tekst = (dag, t) => { const px = Math.max(x(dag), x(van)); if (px < vrij || px + g.measureText(t).width > x(tot + 1) + 6) return; g.fillText(t, px + 1, H - 5); vrij = px + g.measureText(t).width + 12; };
  g.fillStyle = '#5f6368';
  const d = datum(van), maanden = [];
  for (let m = 0; ; m++) { const dag = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1) / DAG; if (dag > tot) break; maanden.push(dag); }
  const elke = [1, 2, 3, 6, 12].find(n => perDag * 30.5 * n > 52) || 12;
  for (const dag of maanden) {
    const m = datum(dag).getUTCMonth();
    if (dag >= van) lijn(x(dag), boven, x(dag), onder, m === 0 ? '#00000055' : '#00000014');
    if (!weken && (dag < van ? maanden.length < 2 || x(maanden[1]) - x(van) > 60 : m % elke === 0)) tekst(dag, toon(dag, m === 0 || dag <= van ? { month: 'short', year: 'numeric' } : { month: 'short' }));
  }
  if (weken) for (let m = Math.ceil((van + 3) / 7) * 7 - 3, n = 0; m <= tot; m += 7) tekst(m, toon(m, n++ ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }));
}

function aanwijzer(k, g, x, y, boven, onder, W, buiten, s, kleur) {
  const pt = k.punten, met = v => v.toFixed(k.p.dec) + ' ' + k.p.unit;
  if (!wijs) { k.getal.textContent = ''; return; }
  if (wijs.van != null) { g.fillStyle = '#2b7bbf2b'; g.fillRect(x(wijs.van), boven, x(wijs.dag) - x(wijs.van), onder - boven); }
  // Dichtstbijzijnde punt; is er geen punt in de buurt, dan een grijze ronde van buiten het gebied
  const dichtst = l => l.reduce((a, b) => a && Math.abs(a.x - wijs.dag) <= Math.abs(b.x - wijs.dag) ? a : b, null);
  const bij = p => p && Math.abs(x(p.x) - x(wijs.dag)) <= 24;
  let p = dichtst(pt), grijs = false;
  if (!bij(p)) { p = dichtst(k.rest); grijs = true; }
  if (!bij(p)) { k.getal.textContent = '–'; return; }
  const px = x(p.x), py = Math.max(boven, Math.min(onder, y(p.y)));
  g.strokeStyle = '#0006'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, boven); g.lineTo(px, onder); g.stroke();
  g.fillStyle = grijs ? '#7d848c' : kleur; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); g.stroke();
  const wanneer = grijs || p.tot - p.van === 1 ? toon(p.van, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : reeks(p.van, p.tot - 1);
  k.getal.textContent = met(p.y) + (wijs.k === k ? ' · ' + wanneer + (grijs ? ' · outside range' : groep.naam === 'round' ? '' : ' · ' + p.n + (p.n === 1 ? ' round' : ' rounds')) : '');
}

/** "+6.5 mBar (+24.1 %) over this period": eerste tegen laatste stukje van de periode, zoals in de app. */
function verschil(k) {
  const pt = k.punten, n = Math.max(3, Math.round(pt.length / 8));
  if (pt.length < 2) return 'Too few readings in this range';
  const a = mediaan(pt.slice(0, n).map(p => p.y)), v = mediaan(pt.slice(-n).map(p => p.y)) - a, teken = w => w >= 0 ? '+' : '−';
  return teken(v) + Math.abs(v).toFixed(k.p.dec) + ' ' + k.p.unit + (a ? ' (' + teken(v / Math.abs(a)) + Math.abs(v / a * 100).toFixed(1) + ' %)' : '') + ' over this period';
}

// ---------- Start ----------

/** Toont (nieuwe) metingen; gekozen lijst, sliders en periode blijven staan als de pagina al open was. */
function toonData(data) {
  const vorige = lijst, heelBereik = !DATA || (van === EERSTE && tot === NU), totNu = !DATA || tot === NU;
  const vandaag = new Date(data.updated);
  DATA = data;
  NU = Date.UTC(vandaag.getFullYear(), vandaag.getMonth(), vandaag.getDate()) / DAG;
  EERSTE = Math.min(NU - 30, ...data.lists.filter(l => l.dates.length).map(l => naarDag(l.dates[0])));
  if (heelBereik) van = EERSTE;
  if (totNu) tot = NU;
  document.title = document.querySelector('h1').textContent = (data.ship + ' Engine Room Journal').trim();
  $('schip').textContent = 'Trends · view only · updated ' + vandaag.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  $('lijsten').replaceChildren(...data.lists.map(l => {
    const kleur = maak('i');
    kleur.style.background = l.color;
    const b = maak('button', { onclick: () => { kies(l); scrollTo(0, 0); } }, kleur, l.name);
    b.setAttribute('role', 'tab');
    return b;
  }));
  $('balk').hidden = false;
  const zelfde = vorige && data.lists.find(l => l.name === vorige.name);
  if (zelfde) {
    voorbereiden(data, zelfde, NU);
    for (const k of zelfde.leidend) {
      const oud = vorige.leidend.find(o => o.id === k.id);
      if (oud) Object.assign(k, { stand: Math.max(k.lo, Math.min(k.hi, oud.stand)), procent: oud.procent, aan: oud.aan });
    }
  }
  kies(zelfde || data.lists[0]);
}

$('punt').append(...GROEPEN.map(g => new Option(g.naam, g.naam)));
$('punt').onchange = $('rest').onchange = () => plan(true);
$('zoek').oninput = () => { bouwGrafieken(); plan(true); };
$('snel').onclick = e => { const b = e.target.closest('button'); if (b) zetPeriode(+b.dataset.d ? NU - b.dataset.d : EERSTE, NU); };
$('meer').onclick = () => { const open = $('balk').classList.toggle('open'); $('meer').setAttribute('aria-expanded', open); $('meer').lastElementChild.textContent = open ? 'Close' : 'Sliders'; };
$('opties').onclick = () => { const alles = $('regel').classList.toggle('alles'); $('opties').setAttribute('aria-expanded', alles); $('opties').textContent = alles ? 'Less' : 'More'; };
new ResizeObserver(() => { if (lijst) plan(true); }).observe($('grafieken'));
addEventListener('scroll', () => { if (wijs && matchMedia('(hover: hover)').matches) { wijs = null; plan(); } }, { passive: true });
