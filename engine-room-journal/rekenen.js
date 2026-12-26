// Rekenregels van Trends, gelijk aan de app (Trenddata.java, Verwacht.java en Formule.java). Dagen = aantal dagen sinds 1-1-1970.
const DAG = 864e5;
const naarDag = d => Date.parse(d) / DAG;
const datum = dag => new Date(dag * DAG);

function mediaan(v) {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Zoekt een meetwaarde op id: "Meetwaarde" uit de lijst zelf of "Lijst|Meetwaarde" uit een andere lijst. */
function zoekWaarde(data, lijst, id) {
  const i = id.indexOf('|'), l = i < 0 ? lijst : data.lists.find(x => x.name === id.slice(0, i));
  const p = l && l.params.find(q => q.id === id.slice(i + 1));
  return p && { id, p, l, eigen: i < 0, naam: i < 0 ? p.name : p.name + ' (' + l.name + ')' };
}

/** Leidende waarden van een lijst: gekozen in de app, anders belasting/toerental uit de template. */
function leidendVan(data, lijst) {
  const zoek = id => zoekWaarde(data, lijst, id);
  const gekozen = (data.leading[lijst.name] || []).map(zoek).filter(Boolean);
  const gok = lijst.params.filter(p => /^(%|rpm)$/i.test(p.unit) && /load|speed|rpm|power/i.test(p.name)).map(p => zoek(p.id));
  return (gekozen.length ? gekozen : gok).slice(0, 4);
}

/** Per ronde de waarde van een leidende waarde; uit een andere lijst: zelfde dag of de laatste van de 7 dagen ervoor. */
function leidendeReeks(lijst, k) {
  if (k.eigen) return k.p.values;
  let j = -1, laatste = -1;
  return lijst.dagen.map(d => {
    while (j + 1 < k.l.dagen.length && k.l.dagen[j + 1] <= d) if (k.p.values[++j] != null) laatste = j;
    return laatste >= 0 && d - k.l.dagen[laatste] <= 7 ? k.p.values[laatste] : null;
  });
}

/** Foute metingen van een leidende waarde: los van de rest en minder dan 10 keer binnen een jaar. Geeft [[dag, waarde]]. */
function uitschieters(k) {
  const m = k.p.values.map((v, i) => [k.l.dagen[i], v]).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
  const gat = (mediaan(m.filter(e => e[1]).map(e => Math.abs(e[1]))) || 0) / 2;
  const weg = [];
  let groep = [], echt = false;
  m.forEach((e, i) => {
    groep.push(e);
    if (i + 1 < m.length && m[i + 1][1] - e[1] <= gat) return;
    const d = groep.map(g => g[0]).sort((a, b) => a - b);
    if (d.some((x, n) => n + 9 < d.length && d[n + 9] - x <= 365)) echt = true; else weg.push(...groep);
    groep = [];
  });
  return echt ? weg.sort((a, b) => b[0] - a[0]) : [];
}

// ---------- Verwachte waarde (alleen nodig voor de normale spreiding) ----------

const kenmerken = (x, krom) => [1, ...x, ...(krom ? x.map(v => v * v) : [])];
const som = (c, f) => c.reduce((s, v, i) => s + v * f[i], 0);

function kleinsteKwadraten(F, y, mee) {
  const g = F[0].length, a = Array.from({ length: g }, () => new Array(g + 1).fill(0));
  F.forEach((f, i) => { if (mee[i]) for (let r = 0; r < g; r++) { a[r][g] += f[r] * y[i]; for (let k = 0; k < g; k++) a[r][k] += f[r] * f[k]; } });
  for (let i = 0; i < g; i++) {
    let p = i;
    for (let r = i + 1; r < g; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    if (Math.abs(a[i][i]) < 1e-12) return null;
    for (let r = 0; r < g; r++) if (r !== i) { const f = a[r][i] / a[i][i]; for (let k = i; k <= g; k++) a[r][k] -= f * a[i][k]; }
  }
  return a.map((rij, i) => rij[g] / rij[i]);
}

function formuleSpreiding(x, y, stap) {
  const m = mediaan(y), goed = y.map(v => !m || (Math.abs(v) < Math.abs(m) * 4 && Math.abs(v) > Math.abs(m) / 4 && Math.sign(v) === Math.sign(m)));
  x = x.filter((v, i) => goed[i]); y = y.filter((v, i) => goed[i]);
  let beste = 0;
  for (const krom of [false, true]) {
    if (!x.length || y.length < 10 * (1 + (krom ? 2 : 1) * x[0].length)) continue;
    const F = x.map(v => kenmerken(v, krom));
    let mee = y.map(() => true), c;
    for (let n = 0; n < 4; n++) {
      c = kleinsteKwadraten(F, y, mee);
      if (!c) break;
      const afw = y.map((v, i) => Math.abs(v - som(c, F[i]))), s = Math.max(1.4826 * mediaan(afw), stap / 2);
      mee = afw.map(v => v <= 3 * s);
    }
    if (!c) continue;
    const rest = y.map((v, i) => mee[i] ? v - som(c, F[i]) : null).filter(v => v != null);
    if (rest.length <= c.length) continue;
    const s = Math.max(Math.sqrt(rest.reduce((t, r) => t + r * r, 0) / (rest.length - c.length)), stap / 2);
    if (!beste || s < beste * 0.9) beste = s;
  }
  return beste;
}

/** Normale spreiding van één meting: uit de laatste 60, 120, 180 of 365 dagen, zo nodig alleen met de eigen leidende waarden. */
function spreiding(lijst, p, nu) {
  for (const L of [lijst.leidend, lijst.leidend.filter(k => k.eigen)]) {
    if (!L.length) continue;
    const schaal = L.map(k => k.x.reduce((m, v) => Math.max(m, Math.abs(v || 0)), 0) || 1);
    for (const venster of [60, 120, 180, 365]) {
      const x = [], y = [];
      let stap = 1;
      p.values.forEach((v, i) => {
        if (v == null || lijst.dagen[i] < nu - venster || L.some(k => k.x[i] == null)) return;
        x.push(L.map((k, n) => k.x[i] / schaal[n]));
        y.push(v);
        stap = Math.min(stap, 10 ** -(String(v).split('.')[1] || '').length);
      });
      const s = formuleSpreiding(x, y, stap);
      if (s) return s;
    }
  }
  return 0;
}

/** Welke rondes liggen binnen het gebied van alle aangevinkte leidende waarden? */
const selectie = (lijst, leidend) => lijst.dagen.map((d, i) => leidend.every(k => k.x[i] != null && Math.abs(k.x[i] - k.stand) <= k.half));

/** Zet per meetwaarde let (Needs attention) en beoordeeld (genoeg rondes om te vergelijken): laatste 3 maanden tegen dezelfde 3 maanden een jaar eerder, meer dan 2× de spreiding, minstens 10 rondes. */
function aandacht(lijst, nu) {
  const d = datum(nu), maand = n => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1) / DAG;
  const L = lijst.leidend.map(k => ({ ...k, half: (k.hi - k.lo) * 0.1, stand: k.start }));
  const keuzes = [selectie(lijst, L), selectie(lijst, L.filter(k => k.eigen))];
  lijst.metingen.forEach(p => {
    p.let = p.beoordeeld = false;
    if (!p.spreiding) return;
    for (const mee of keuzes) {
      const w = (van, tot) => p.values.filter((v, i) => v != null && mee[i] && lijst.dagen[i] >= van && lijst.dagen[i] < tot);
      const a = w(maand(-2), maand(1)), b = w(maand(-14), maand(-11));
      if (a.length < 10 || b.length < 10) continue;
      p.beoordeeld = true;
      p.let = Math.abs(mediaan(a) - mediaan(b)) > 2 * p.spreiding;
      break;
    }
  });
}

/** Vult de reeks, het bereik en de startstand van een slider in. */
function maakSlider(lijst, k, nu) {
  k.x = leidendeReeks(lijst, k);
  k.weg = uitschieters(k);
  const fout = new Set(k.weg.map(e => e[1])), v = k.x.filter(x => x != null && !fout.has(x));
  k.lo = v.length ? Math.min(...v) : 0;
  k.hi = v.length ? Math.max(...v) : 1;
  const jaar = k.x.filter((x, i) => x != null && lijst.dagen[i] >= nu - 365);
  k.start = k.stand = mediaan(jaar.length ? jaar : k.x.filter(x => x != null)) || 0;
  k.procent = 10;
  k.aan = k.eigen;
}

/** Zelf gekozen slider, alleen om te bekijken: telt niet mee voor de normale spreiding en Needs attention. */
function extraSlider(data, lijst, id, nu) {
  const k = zoekWaarde(data, lijst, id);
  if (!k) return null;
  maakSlider(lijst, k, nu);
  k.aan = true;
  return k;
}

const isTeller = p => /run hours/i.test(p.name) || /^hrs/i.test(p.unit);

/** Maakt een lijst klaar voor gebruik (één keer, bij het openen van die lijst). */
function voorbereiden(data, lijst, nu) {
  if (lijst.leidend) return;
  data.lists.forEach(l => { l.dagen = l.dagen || l.dates.map(naarDag); });
  lijst.leidend = leidendVan(data, lijst);
  lijst.leidend.forEach(k => maakSlider(lijst, k, nu));
  lijst.extra = [];
  lijst.metingen = lijst.params.filter(p => !isTeller(p)
    && !lijst.leidend.some(k => k.p === p) && p.values.some(v => v != null));
  lijst.metingen.forEach(p => {
    p.spreiding = spreiding(lijst, p, nu);
    p.dec = Math.min(2, p.values.slice(-60).reduce((n, v) => Math.max(n, v == null ? 0 : (String(v).split('.')[1] || '').length), 0));
  });
  aandacht(lijst, nu);
}

// ---------- Punten ----------

const GROEPEN = [{ naam: 'round', dagen: 1 }, { naam: '3 days', dagen: 3 }, { naam: 'week', dagen: 7 }, { naam: '2 weeks', dagen: 14 },
  { naam: 'month', maanden: 1 }, { naam: '2 months', maanden: 2 }, { naam: '3 months', maanden: 3 }];
const breedteVan = g => g.dagen || g.maanden * 30.5;

/** Begin en eind (dag erna) van de groep waar een dag in valt. Groepen van dagen beginnen op maandag. */
function periodeVan(g, dag) {
  if (g.dagen) { const a = Math.floor((dag + 3) / g.dagen) * g.dagen - 3; return g.dagen === 1 ? [dag, dag + 1] : [a, a + g.dagen]; }
  const d = datum(dag), m = Math.floor((d.getUTCFullYear() * 12 + d.getUTCMonth()) / g.maanden) * g.maanden;
  return [m, m + g.maanden].map(n => Date.UTC(Math.floor(n / 12), n % 12, 1) / DAG);
}

/** Verdeelt de geselecteerde rondes over groepen; geldt voor alle grafieken tegelijk. */
function groepeer(lijst, mee, van, tot, g) {
  const uit = [];
  lijst.dagen.forEach((d, i) => {
    if (!mee[i] || d < van || d > tot) return;
    const l = uit[uit.length - 1];
    if (l && d < l.tot) l.i.push(i);
    else { const [a, b] = periodeVan(g, d); uit.push({ van: a, tot: b, i: [i] }); }
  });
  return uit;
}

/** De punten van één meetwaarde: mediaan van de rondes per groep. */
function punten(p, groepen) {
  const uit = [];
  for (const g of groepen) {
    const v = g.i.map(i => p.values[i]).filter(x => x != null);
    if (v.length) uit.push({ van: g.van, tot: g.tot, x: (g.van + g.tot) / 2, y: mediaan(v), n: v.length });
  }
  return uit;
}
