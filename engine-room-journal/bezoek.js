// Bezoekersoverzicht voor de beheerder (te zien in de app: Settings > Web visitors).
// Totalen: van elk bezoek alleen aantallen, zonder iets waaraan een bezoeker te herkennen is.
// Per bezoeker: alleen na Accept. Dan staat er een code in de browser (localStorage), zodat een volgend bezoek wordt herkend.
// Dit bestand kijkt alleen naar de knoppen en schuiven; pagina.js weet er niets van.

/** De keuze van deze browser: {ja, code}. Null = nog niet gekozen. */
const cookiekeuze = {
  lees() { try { return JSON.parse(localStorage.getItem('bezoek')); } catch (e) { return null; } },
  zet(k) { try { localStorage.setItem('bezoek', JSON.stringify(k)); } catch (e) { /* uitgeschakeld: volgende keer weer vragen */ } }
};
const toevallig = tekens => [...crypto.getRandomValues(new Uint8Array(tekens / 2))].map(b => b.toString(16).padStart(2, '0')).join('');

let server; // adres van de server van het schip; gevuld zodra die laat weten dat hij bezoeken bewaart

/** Vraagt zo nodig eerst om een keuze. De pagina gaat na Accept en Decline op dezelfde manier open. */
async function startBezoek(url) {
  if (server) return;
  server = url;
  await versieKlaar;
  if (kijkcode) history.replaceState(null, '', '#id=' + id); // anders krijgt wie het adres doorstuurt de naam van deze telefoon
  $('voet').hidden = false;
  const gekozen = cookiekeuze.lees();
  if (gekozen) volgBezoek(bewaarKeuze(gekozen.ja, gekozen.code));
  else $('cookies').showModal();
}

/** De code na Accept: de kijkcode van de telefoon (knop Web in de app), anders die van de vorige keer of een nieuwe. */
function bewaarKeuze(ja, vorige) {
  const code = ja ? kijkcode || vorige || toevallig(32) : undefined;
  cookiekeuze.zet({ ja, code });
  return code;
}

function kiesCookies(ja) {
  const vorige = cookiekeuze.lees(), code = bewaarKeuze(ja, vorige && vorige.code);
  $('cookies').close();
  if (volger) volger.wissel(code);
  else volgBezoek(code);
}

let volger; // het lopende bezoek

function volgBezoek(code) {
  const RUST = 120000; // na 2 minuten zonder aanraken, scrollen of muisbeweging telt de tijd niet meer mee
  const apparaat = welkApparaat(), viaApp = !!kijkcode;
  let laatst = Date.now(), nieuw = true, tel, bezoek;
  const leeg = () => ({ lijsten: {}, gebruik: {} });
  const begin = () => { bezoek = { id: toevallig(8), start: Date.now(), lijsten: {}, acties: [] }; };
  const lijstNaam = () => lijst ? lijst.name : '';

  /** Dezelfde bediening achter elkaar (schuiven, typen) wordt één regel met de laatste stand. */
  const noteer = (soort, naam = '', waarde = '') => {
    const op = Math.round((Date.now() - bezoek.start) / 1000), vorige = bezoek.acties[bezoek.acties.length - 1];
    if (vorige && vorige[1] === soort && vorige[2] === naam) return void (vorige[3] = waarde);
    if (bezoek.acties.length < 100) bezoek.acties.push([op, soort, naam, waarde]);
    if (soort !== 'open') tel.gebruik[soort] = (tel.gebruik[soort] || 0) + 1;
  };

  document.addEventListener('click', e => {
    const kaart = e.target.closest('article'), snel = e.target.closest('#snel button');
    if (e.target.closest('#lijsten button')) noteer('lijst', lijstNaam());
    else if (snel) noteer('periode', '', snel.firstChild.textContent);
    else if (e.target.closest('#extra')) noteer('kies');
    else if (kaart) {
      const naam = kaart.querySelector('h3').textContent, groot = kaart.classList.contains('groot');
      if (e.target.closest('header')) noteer(groot ? 'groot' : 'klein', naam);
      else noteer('punt', naam);
    }
  });
  // Capture: pagina.js bouwt de keuzelijst na een vinkje opnieuw op; daarna is het vakje hier niet meer te vinden.
  document.addEventListener('change', e => {
    const t = e.target, vak = t.closest('#sliders > div'), naam = vak ? vak.querySelector('label').textContent : '';
    const aan = t.checked ? 'aan' : 'uit';
    if (t.closest('#kieslijst')) noteer('keuze', t.dataset.id.split('|').pop(), aan);
    else if (t.id === 'punt') noteer('stip', '', t.selectedOptions[0].textContent);
    else if (t.id === 'rest') noteer('rest', '', aan);
    else if (t.id === 'zoek') { if (t.value.trim()) noteer('zoek', '', t.value.trim().slice(0, 40)); }
    else if (vak && t.type === 'checkbox') noteer('vink', naam, aan);
    else if (vak) setTimeout(() => { // eerst werkt pagina.js het getal bij
      const getal = vak.querySelector('.kop b').firstChild.textContent;
      if (vak.classList.contains('periode')) noteer('periode', '', getal);
      else noteer('schuif', naam, getal);
    });
  }, true);

  for (const soort of ['pointerdown', 'pointermove', 'keydown', 'scroll', 'wheel']) addEventListener(soort, () => { laatst = Date.now(); }, { passive: true, capture: true });
  setInterval(() => {
    const naam = lijstNaam();
    if (!naam || document.hidden || Date.now() - laatst > RUST) return;
    for (const d of [tel, bezoek]) d.lijsten[naam] = (d.lijsten[naam] || 0) + 1;
  }, 1000);

  /** Stuurt bij wat er sinds de vorige keer is gebeurd. Mislukt het (geen internet), dan telt dit stukje niet mee. */
  const stuur = () => {
    if (!nieuw && !Object.keys(tel.lijsten).length && !Object.keys(tel.gebruik).length) return;
    const totaal = { nieuw, app: viaApp, tel: !apparaat.startsWith('Computer'), ...tel };
    const wie = code && { code, id: bezoek.id, app: viaApp, apparaat, sinds: Math.round((Date.now() - bezoek.start) / 1000), lijsten: bezoek.lijsten, acties: bezoek.acties };
    fetch(server, { method: 'POST', keepalive: true, credentials: 'omit', body: JSON.stringify({ bezoek: { totaal, wie } }) }).catch(() => { /* geen internet */ });
    nieuw = false;
    tel = leeg();
  };
  addEventListener('visibilitychange', () => { if (document.hidden) stuur(); });
  addEventListener('pagehide', stuur);

  tel = leeg();
  begin();
  noteer('open', lijstNaam());
  volger = {
    /** Andere cookiekeuze: vanaf nu een nieuw bezoek; wat er vóór Accept gebeurde, gaat niet mee. */
    wissel(anders) {
      if (anders === code) return;
      code = anders;
      begin();
      noteer('open', lijstNaam());
    }
  };
}

function welkApparaat() {
  const u = navigator.userAgent, tablet = /iPad|Tablet/.test(u) || (/Android/.test(u) && !/Mobile/.test(u)) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
  const browser = [['Edge', /Edg/], ['Samsung Internet', /SamsungBrowser/], ['Firefox', /Firefox|FxiOS/], ['Chrome', /Chrome|CriOS/], ['Safari', /Safari/]].find(b => b[1].test(u));
  const systeem = [['Android', /Android/], ['iPhone', /iPhone/], ['iPad', /iPad/], ['Windows', /Windows/], ['Mac', /Macintosh/], ['Linux', /Linux/]].find(s => s[1].test(u));
  return [tablet ? 'Tablet' : /Mobi/.test(u) ? 'Phone' : 'Computer', browser && browser[0], tablet && systeem && systeem[0] === 'Mac' ? 'iPad' : systeem && systeem[0]].filter(Boolean).join(' · ');
}

$('accept').onclick = () => kiesCookies(true);
$('decline').onclick = () => kiesCookies(false);
$('cookies').oncancel = e => { if (!cookiekeuze.lees()) e.preventDefault(); }; // eerst kiezen: niet weg met Escape of de terugknop
$('cookies').onclose = () => { if (!volger && !cookiekeuze.lees()) $('cookies').showModal(); };
$('wijzig').onclick = () => $('cookies').showModal();
for (const knop of ['details', 'uitlegknop']) $(knop).onclick = () => $('cookieuitleg').showModal();
