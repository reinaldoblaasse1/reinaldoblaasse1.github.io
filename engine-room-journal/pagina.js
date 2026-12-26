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
let perDag; // breedte van een dag, als deel van de tijdlijn
let begin, eind; // eerste en laatste dag van de tijdlijn
let leeg = []; // periodes zonder metingen {van, tot}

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
/** Getal met een komma, zoals in de app: 2.5 wordt 2,5. */
const komma = getal => String(getal).replace('.', ',');
const leidGetal = (v, k) => komma(v.toFixed(k.hi - k.lo >= 30 ? 0 : 1));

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
  bouwSliders();
  bouwGrafieken();
}

/** De sliders op de pagina: de standaardsliders die niet zijn weggehaald en de zelf gekozen sliders. */
const sliders = l => [...l.leidend.filter(k => !k.verborgen), ...l.extra];

function bouwSliders() {
  $('sliders').replaceChildren(...sliders(lijst).map(schuif), periodeSchuif());
  $('extra').textContent = '+ Condition (' + sliders(lijst).length + ')';
  plan(true); // ook als er geen enkele slider over is
}

const MAX_SLIDERS = 8; // meer sliders laten bijna geen rondes over en vullen op de telefoon het hele scherm

/** Venster met alle meetwaarden, eigen lijst eerst: aanvinken geeft een slider, uitvinken haalt hem weg. */
function toonKeuze() {
  const woord = $('kieszoek').value.trim().toLowerCase(), aantal = sliders(lijst).length, vol = aantal >= MAX_SLIDERS;
  const open = new Set([...$('kieslijst').querySelectorAll('details[open]')].map(d => d.dataset.lijst));
  const groepjes = [lijst, ...DATA.lists.filter(l => l !== lijst)].map(l => {
    const regels = l.params.filter(p => !isTeller(p) && p.values.some(v => v != null) && (l.name + ' ' + p.name).toLowerCase().includes(woord)).map(p => {
      const id = l === lijst ? p.id : l.name + '|' + p.id;
      const vast = lijst.leidend.find(k => k.id === id), gekozen = sliders(lijst).some(k => k.id === id);
      const vink = maak('input', { type: 'checkbox', checked: gekozen, disabled: vol && !gekozen });
      vink.onchange = () => {
        if (vast) Object.assign(vast, { verborgen: !vink.checked, aan: vink.checked });
        else if (vink.checked) lijst.extra.push(extraSlider(DATA, lijst, id, NU));
        else lijst.extra = lijst.extra.filter(k => k.id !== id);
        bouwSliders();
        toonKeuze();
        [...$('kieslijst').querySelectorAll('input')].find(e => e.dataset.id === id)?.focus({ preventScroll: true });
      };
      vink.dataset.id = id;
      return maak('label', {}, vink, p.name, maak('small', { textContent: vast ? 'standard' : p.unit }));
    });
    const d = maak('details', { open: !!woord || l === lijst || open.has(l.name) }, maak('summary', { textContent: l.name }), ...regels);
    d.dataset.lijst = l.name;
    return regels.length ? d : '';
  });
  const hoog = $('kieslijst').scrollTop;
  $('kieslijst').replaceChildren(...groepjes);
  if (!$('kieslijst').children.length) $('kieslijst').textContent = 'No readings found';
  $('kieslijst').scrollTop = hoog;
  const over = selectie(lijst, sliders(lijst).filter(k => k.aan)).filter((m, i) => m && lijst.dagen[i] >= van && lijst.dagen[i] <= tot).length;
  $('kiestekst').className = '';
  $('kiestekst').textContent = aantal + ' of ' + MAX_SLIDERS + ' chosen · ' + over + ' rounds left' + (vol ? '. Untick one to choose another.' : '');
}

/** Zonder slider gaat het venster niet dicht, ook niet met Escape of de terugknop van de telefoon. */
function magDicht(e) {
  if (sliders(lijst).length) return;
  e.preventDefault();
  $('kiestekst').className = 'fout';
  $('kiestekst').textContent = 'Select at least one condition';
  if (!$('kies').open) $('kies').showModal(); // de browser kan een tweede Escape niet laten tegenhouden
}

function schuif(k) {
  const stap = 10 ** (Math.floor(Math.log10(Math.max(1e-9, k.hi - k.lo))) - 2);
  const vink = maak('input', { type: 'checkbox', checked: k.aan });
  const balk = maak('input', { type: 'range', min: k.lo, max: k.hi, step: stap, value: k.stand, ariaLabel: k.naam });
  const getal = maak('b'), gebied = maak('i'), spoor = maak('div', { className: 'spoor' }, gebied, balk);
  const pct = maak('select', { ariaLabel: 'Range around ' + k.naam }, ...[2, 5, 7.5, 10, 15, 20, 30].map(p => new Option('±' + komma(p) + ' %', p, false, p === k.procent)));
  const vak = maak('div', {}, maak('div', { className: 'kop' }, maak('label', { title: k.naam }, vink, k.naam), getal), spoor,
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
  $('weg').querySelector('ul').replaceChildren(...k.weg.map(e => maak('li', { textContent: komma(e[1]) + ' ' + k.p.unit + ' · ' + lang(e[0]) })));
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

/**
 * Begin van de meetwaarden zonder melding: alleen tekst als er te weinig rondes zijn om met vorig jaar te vergelijken.
 * Zonder die regel zou het lijken alsof alles in orde is.
 */
function nietGekeurd() {
  const weg = lijst.metingen.filter(p => !p.gekeurd), reden = 'not checked for changes: too few rounds to compare with last year';
  if (!weg.length) return maak('div', { className: 'los' });
  if (weg.length === lijst.metingen.length) return maak('div', { className: 'los', textContent: lijst.name + ' ' + reden });
  return maak('details', { className: 'los' }, maak('summary', { textContent: weg.length + (weg.length === 1 ? ' reading ' : ' readings ') + reden }), weg.map(p => p.name).join(', '));
}

function bouwGrafieken() {
  ziet.disconnect();
  wijs = null;
  kaarten = [];
  const uit = [], woord = $('zoek').value.trim().toLowerCase();
  const deel = l => lijst.metingen.filter(p => p.let === l && p.name.toLowerCase().includes(woord)).map(kaart);
  const melding = deel(true), rest = deel(false);
  if (melding.length) uit.push(maak('h2', { textContent: 'Needs attention' }), ...melding);
  if (rest.length) uit.push(nietGekeurd(), ...rest);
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
  const groter = () => { k.groot = k.vak.classList.toggle('groot'); k.punten = null; plan(); }; // andere schaal: opnieuw rekenen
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
  const c = k.canvas, dagBij = e => { const r = c.getBoundingClientRect(); return dagOp((e.clientX - r.left - k.l) / (k.r - k.l)); };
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
    const dag = dagBij(e), zelfde = wijs && wijs.k === k && Math.abs(plaats(dag) - plaats(wijs.dag)) * (k.r - k.l) < 16;
    wijs = zelfde ? null : { dag, k };
    plan();
  };
  c.onpointercancel = () => { start = null; };
  c.onpointerleave = e => { if (e.pointerType === 'mouse' && !start) { wijs = null; plan(); } };
}

const gatVan = g => Math.max(1.6 * breedteVan(g), 22);

/** Legt de tijdlijn vast: elke dag even breed, met de periodes zonder metingen. */
function verdeel(groepen) {
  begin = Math.min(van, ...groepen.map(g => g.van));
  eind = Math.max(tot + 1, ...groepen.map(g => g.tot));
  perDag = 1 / (eind - begin);
  leeg = [];
  let vorige = begin;
  for (const g of [...groepen, { van: eind, tot: eind }]) {
    if (g.van - vorige + breedteVan(groep) > gatVan(groep)) leeg.push({ van: vorige, tot: g.van });
    vorige = g.tot;
  }
}

/** Plaats van een dag op de tijdlijn (0–1) en andersom. */
const plaats = dag => (Math.max(begin, Math.min(eind, dag)) - begin) * perDag;
const dagOp = deel => begin + Math.max(0, Math.min(1, deel)) / perDag;

function bereken() {
  const aan = sliders(lijst).filter(k => k.aan), breed = $('grafieken').clientWidth - 70;
  mee = selectie(lijst, aan);
  groep = GROEPEN.find(g => $('punt').value ? g.naam === $('punt').value : (tot - van + 1) / breedteVan(g) * 9 <= breed) || GROEPEN[6];
  groepen = groepeer(lijst, mee, van, tot, groep);
  verdeel($('rest').checked ? groepeer(lijst, mee.map(() => true), van, tot, groep) : groepen);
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
    k.delen = null;
  }
  const c = k.canvas, d = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight, g = c.getContext('2d');
  if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '12px Roboto,system-ui,Arial,sans-serif';
  const l = k.l = 46, r = k.r = W - 8, boven = 8, onder = H - 34, pt = k.punten;
  const x = dag => l + plaats(dag) * (r - l);
  const lijn = (x1, y1, x2, y2, kleur, dik = 1) => { g.strokeStyle = kleur; g.lineWidth = dik; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  g.fillStyle = '#5f6368';
  if (!pt.length && !k.rest.length) { g.textAlign = 'center'; g.fillText('No readings in this range and period', W / 2, H / 2); k.getal.textContent = ''; return; }
  const s = schaal(k), y = v => onder - (v - s.lo) / (s.hi - s.lo) * (onder - boven), dec = Math.min(3, (String(+s.stap.toPrecision(3)).split('.')[1] || '').length);
  g.textAlign = 'right';
  for (let v = s.lo; v <= s.hi + s.stap / 1e6; v += s.stap) { lijn(l, y(v), r, y(v), '#0000001a'); g.fillText(komma(v.toFixed(dec)), l - 6, y(v) + 4); }
  tijdas(g, x, boven, onder, H, perDag * (r - l), lijn);

  // Lijn per stuk zonder groot gat
  const kleur = k.kleur, ruimte = perDag * (r - l) * breedteVan(groep), dicht = ruimte < 16;
  const buiten = p => p.y < s.lo || p.y > s.hi, binnen = pt.filter(p => !buiten(p));
  const lijnen = [];
  binnen.forEach((p, i) => { if (!i || p.x - binnen[i - 1].x > gatVan(groep)) lijnen.push([]); lijnen[lijnen.length - 1].push(p); });
  g.save();
  g.beginPath(); g.rect(l, 0, r - l + 8, H); g.clip();
  g.lineJoin = 'round';
  g.fillStyle = '#c3c8ce';
  for (const p of k.rest) if (!buiten(p)) { g.beginPath(); g.arc(x(p.x), y(p.y), 1.7, 0, 7); g.fill(); }
  tekenVloeiend(k, g, x, y, lijnen);
  // Punten buiten de vloeiende lijn: een losse storing, een punt zonder buren of (driehoekje) buiten de schaal.
  // Open bij 1–2 rondes, behalve als de punten dicht op elkaar staan of elk punt één ronde is
  const straal = dicht ? Math.max(1.6, Math.min(2.6, ruimte / 3)) : 3.5;
  for (const p of pt) {
    if (p.glad != null && !buiten(p)) continue;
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

/**
 * Vloeiende lijn: op elke plek het gewogen gemiddelde van de punten in de buurt (rechte lijn door die punten, dichtbij telt het zwaarst).
 * Elk punt is al een mediaan van rondes; een punt dat ver van de rest ligt (storing, typfout) telt niet mee en blijft als stip staan.
 */
function vloeiend(st, breedte, spreiding) {
  const op = (x, mee) => {
    let w0 = 0, w1 = 0, w2 = 0, y0 = 0, y1 = 0;
    st.forEach((p, i) => { if (!mee[i]) return; const d = p.x - x, w = Math.exp(-d * d / (2 * breedte * breedte)); w0 += w; w1 += w * d; w2 += w * d * d; y0 += w * p.y; y1 += w * d * p.y; });
    w2 += w0 * breedte * breedte / 2; // tempert de helling, zodat de lijn aan de randen niet omkrult
    return (w2 * y0 - w1 * y1) / (w0 * w2 - w1 * w1);
  };
  // Los punt: ver van de lijn, en de buren liggen niet aan dezelfde kant (anders is het een echte verandering).
  // Steeds alleen het verste punt eruit en opnieuw rekenen, want een storing trekt de lijn ook bij zijn buren scheef.
  const los = st.map(() => false), mee = st.map(() => true);
  let rest;
  for (;;) {
    rest = st.map(p => p.y - op(p.x, mee));
    const grens = Math.max(3.5 * 1.4826 * mediaan(rest.map(Math.abs)), 2 * spreiding), ver = rest.map((r, i) => los[i] ? 0 : Math.abs(r));
    const i = ver.indexOf(Math.max(...ver)), r = rest[i];
    if (st.length < 8 || !(ver[i] > grens) || los.filter(Boolean).length >= st.length / 8) break;
    if (![rest[i - 1], rest[i + 1]].every(b => b == null || b * r <= 0 || Math.abs(b) < Math.abs(r) / 2)) break;
    los[i] = true; mee[i] = false;
  }
  const a = st[0].x, b = st[st.length - 1].x, n = Math.max(1, Math.ceil((b - a) / breedte * 5)), lijn = [];
  for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; lijn.push({ x, y: op(x, mee) }); }
  return { lijn, los };
}

/** Blijvende sprong: de 5 punten ervoor en erna liggen ver uit elkaar. Daar begint een nieuw stuk, zodat de sprong scherp blijft. */
function metSprongen(st, breedte, spreiding) {
  const ruis = mediaan(st.slice(1).map((p, i) => Math.abs(p.y - st[i].y))) || 0, y = st.map(p => p.y);
  let beste = 0, waar = 0;
  for (let i = 5; i <= st.length - 5; i++) {
    const voor = y.slice(i - 5, i), na = y.slice(i, i + 5), verschil = Math.abs(mediaan(na) - mediaan(voor));
    const apart = Math.min(...na) > Math.max(...voor) || Math.max(...na) < Math.min(...voor);
    const stap = Math.abs(y[i] - y[i - 1]);
    if (apart && verschil > Math.max(3 * ruis, 2 * spreiding) && stap > verschil / 2 && verschil > beste) { beste = verschil; waar = i; }
  }
  if (!waar) return vloeiend(st, breedte, spreiding);
  const [a, b] = [st.slice(0, waar), st.slice(waar)].map(d => metSprongen(d, breedte, spreiding));
  return { lijn: [...a.lijn, ...b.lijn], los: [...a.los, ...b.los] };
}

/** Vloeiende lijn per stuk, met vaag erachter de punten en de lijn van punt naar punt. Zet p.glad = hoogte van de lijn bij dat punt. */
function tekenVloeiend(k, g, x, y, lijnen) {
  k.delen = k.delen || lijnen.filter(st => st.length > 1).map(st => { // bij aanwijzen niet opnieuw rekenen
    const afstand = mediaan(st.slice(1).map((p, i) => p.x - st[i].x)), glad = metSprongen(st, Math.max(afstand, .026 / perDag), k.p.spreiding || 0);
    st.forEach((p, i) => { if (!glad.los[i]) p.glad = hoogte(glad.lijn, p.x); });
    return glad;
  });
  for (const st of lijnen) {
    g.beginPath();
    st.forEach(p => g.lineTo(x(p.x), y(p.y)));
    g.strokeStyle = k.kleur + '48'; g.lineWidth = 1; g.stroke();
  }
  g.fillStyle = k.kleur + '70';
  for (const st of lijnen) for (const p of st) if (p.glad != null) { g.beginPath(); g.arc(x(p.x), y(p.y), 2, 0, 7); g.fill(); }
  verbind(k, g, x, y, lijnen);
  for (const { lijn } of k.delen) {
    g.beginPath();
    lijn.forEach(p => g.lineTo(x(p.x), y(p.y)));
    g.strokeStyle = k.kleur; g.lineWidth = 2.5; g.stroke();
  }
}

/** Trekt de lijn door periodes zonder metingen: een vloeiende verbinding, lichter omdat daar niet is gemeten. */
function verbind(k, g, x, y, lijnen) {
  let n = 0;
  const stukken = lijnen.map(st => st.length > 1 ? k.delen[n++].lijn : st);
  const helling = (a, b) => b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x);
  g.strokeStyle = k.kleur + '66';
  g.lineWidth = 2.5;
  stukken.slice(1).forEach((na, i) => {
    const voor = stukken[i], a = voor[voor.length - 1], b = na[0], h = Math.min((b.x - a.x) / 3, .02 / perDag);
    const ha = voor.length > 1 ? helling(voor[voor.length - 2], a) : 0, hb = na.length > 1 ? helling(b, na[1]) : 0;
    g.beginPath();
    g.moveTo(x(a.x), y(a.y));
    g.bezierCurveTo(x(a.x + h), y(a.y + ha * h), x(b.x - h), y(b.y - hb * h), x(b.x), y(b.y));
    g.stroke();
  });
}

/** Hoogte van de vloeiende lijn op een dag. */
function hoogte(lijn, dag) {
  const i = lijn.findIndex((p, i) => i && p.x >= dag || i === lijn.length - 1), a = lijn[i - 1], b = lijn[i];
  return b.x === a.x ? b.y : a.y + (dag - a.x) / (b.x - a.x) * (b.y - a.y);
}

/**
 * Tijdas: elke maand een lijn en een naam (smal: alleen de eerste letter), ook zonder metingen; daaronder het jaar.
 * Ingezoomd staan er datums per week. Een periode zonder metingen is grijs.
 */
function tijdas(g, x, boven, onder, H, dagBreed, lijn) {
  const weken = dagBreed * 7 > 60, tekst = (t, px, py) => { g.fillStyle = '#5f6368'; g.fillText(t, px, py); };
  for (const l of leeg) { g.fillStyle = '#eceef1'; g.fillRect(x(l.van), boven, x(l.tot) - x(l.van), onder - boven); }
  g.textAlign = 'left';
  if (dagBreed * 7 > 14) for (let m = Math.ceil((begin + 3) / 7) * 7 - 3; m < eind; m += 7) {
    lijn(x(m), boven, x(m), onder, '#0000000b');
    if (weken && eind - m >= 6) tekst(toon(m, { day: 'numeric', month: 'short' }), x(m) + 1, H - 19);
  }
  const d = datum(begin), maandBreed = dagBreed * 30.4, letters = maandBreed < 30, elke = maandBreed < 11 ? 3 : 1;
  for (let m = 0; ; m++) {
    const eerste = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1) / DAG, volgende = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m + 1, 1) / DAG;
    if (eerste >= eind) break;
    const a = x(eerste), b = x(volgende), nr = datum(eerste).getUTCMonth();
    if (eerste > begin) lijn(a, boven, a, nr ? onder : H - 2, nr ? '#0000001c' : '#00000055');
    if (!m || !nr) {
      const jaar = datum(eerste).getUTCFullYear(), slot = x(Date.UTC(jaar + 1, 0, 1) / DAG);
      if (slot - a > 34 || slot >= x(eind)) { g.textAlign = 'left'; tekst(jaar, a + (m ? 4 : 1), H - 4); }
    }
    if (weken || nr % elke) continue;
    const naam = toon(eerste, { month: 'short' }), t = letters ? naam[0] : naam;
    g.textAlign = 'center';
    if (g.measureText(t).width <= (b - a) * elke) tekst(t, (a + b) / 2, H - 19);
  }
}

function aanwijzer(k, g, x, y, boven, onder, W, buiten, s, kleur) {
  const pt = k.punten, met = v => komma(v.toFixed(k.p.dec)) + ' ' + k.p.unit;
  if (!wijs) { k.getal.textContent = ''; return; }
  if (wijs.van != null) { g.fillStyle = '#2b7bbf2b'; g.fillRect(x(wijs.van), boven, x(wijs.dag) - x(wijs.van), onder - boven); }
  // Dichtstbijzijnde punt; is er geen punt in de buurt, dan een grijze ronde van buiten het gebied
  const dichtst = l => l.reduce((a, b) => a && Math.abs(a.x - wijs.dag) <= Math.abs(b.x - wijs.dag) ? a : b, null);
  const bij = p => p && Math.abs(x(p.x) - x(wijs.dag)) <= 24;
  let p = dichtst(pt), grijs = false;
  if (!bij(p)) { p = dichtst(k.rest); grijs = true; }
  if (!bij(p)) { k.getal.textContent = '–'; return; }
  const glad = !grijs && p.glad != null, px = x(p.x), py = Math.max(boven, Math.min(onder, y(glad ? p.glad : p.y)));
  g.strokeStyle = '#0006'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, boven); g.lineTo(px, onder); g.stroke();
  g.fillStyle = grijs ? '#7d848c' : kleur; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); g.stroke();
  const wanneer = grijs || p.tot - p.van === 1 ? toon(p.van, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : reeks(p.van, p.tot - 1);
  k.getal.replaceChildren(glad ? 'avg ' + met(p.glad) : met(p.y), glad && wijs.k === k ? pc(' · reading ' + met(p.y)) : '', wijs.k === k ? ' · ' + wanneer + (grijs ? ' · outside range' : groep.naam === 'round' ? '' : ' · ' + p.n + (p.n === 1 ? ' round' : ' rounds')) : '');
}

/** "+6,5 mBar (+24,1 %) over this period": eerste tegen laatste stukje van de periode, zoals in de app. */
function verschil(k) {
  const pt = k.punten, n = Math.max(3, Math.round(pt.length / 8));
  if (pt.length < 2) return 'Too few readings in this range';
  const a = mediaan(pt.slice(0, n).map(p => p.y)), v = mediaan(pt.slice(-n).map(p => p.y)) - a, teken = w => w >= 0 ? '+' : '−';
  return teken(v) + komma(Math.abs(v).toFixed(k.p.dec)) + ' ' + k.p.unit + (a ? ' (' + teken(v / Math.abs(a)) + komma(Math.abs(v / a * 100).toFixed(1)) + ' %)' : '') + ' over this period';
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
    zelfde.extra = vorige.extra.map(o => extraSlider(data, zelfde, o.id, NU)).filter(Boolean);
    for (const k of [...zelfde.leidend, ...zelfde.extra]) {
      const oud = [...vorige.leidend, ...vorige.extra].find(o => o.id === k.id);
      if (oud) Object.assign(k, { stand: Math.max(k.lo, Math.min(k.hi, oud.stand)), procent: oud.procent, aan: oud.aan, verborgen: oud.verborgen });
    }
  }
  kies(zelfde || data.lists[0]);
}

$('extra').onclick = () => { $('kieszoek').value = ''; $('kieslijst').replaceChildren(); toonKeuze(); $('kies').showModal(); $('kieslijst').scrollTop = 0; };
$('kieszoek').oninput = toonKeuze;
$('kies').querySelector('form').onsubmit = $('kies').oncancel = $('kies').onclose = magDicht;
$('punt').append(...GROEPEN.map(g => new Option(g.naam, g.naam)));
$('punt').onchange = $('rest').onchange = () => plan(true);
$('zoek').oninput = () => { bouwGrafieken(); plan(true); };
$('snel').onclick = e => { const b = e.target.closest('button'); if (b) zetPeriode(+b.dataset.d ? NU - b.dataset.d : EERSTE, NU); };
$('meer').onclick = () => { const open = $('balk').classList.toggle('open'); $('meer').setAttribute('aria-expanded', open); $('meer').lastElementChild.textContent = open ? 'Close' : 'Conditions'; };
$('opties').onclick = () => { const alles = $('regel').classList.toggle('alles'); $('opties').setAttribute('aria-expanded', alles); $('opties').textContent = alles ? 'Less' : 'More'; };
new ResizeObserver(() => { if (lijst) plan(true); }).observe($('grafieken'));
addEventListener('scroll', () => { if (wijs && matchMedia('(hover: hover)').matches) { wijs = null; plan(); } }, { passive: true });
