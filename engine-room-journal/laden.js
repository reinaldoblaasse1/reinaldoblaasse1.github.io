// Haalt de metingen op. Elk schip heeft een eigen link, die eindigt op #scheepsnaam (staat bij de koppellink in de Sheet van het schip).
// De knop Web in de app opent #id=<nummer van de web-app van het schip>: dan is opzoeken op naam niet nodig.
// Sinds app 3.37 staat er &k=<kijkcode van de telefoon> achter, voor het bezoekersoverzicht (zie bezoek.js).
// Volgorde: wat deze browser de vorige keer kreeg (direct), het klaargezette bestand van de server, en zo nodig een nieuwe versie.
const CENTRAAL = 'https://script.google.com/macros/s/AKfycbxZVnOkwt6FPXhVOmQIDxtZ1o6ocQYuqpngQEzU0QzSq05hiM1pcJBOLfTXwIopGz1qMg/exec';
const [, id, kijkcode] = /^#id=([\w-]+)(?:&k=([0-9a-f]{32}))?$/.exec(location.hash) || [];
const schip = id || location.hash.slice(1).toLowerCase();
const wacht = s => new Promise(klaar => setTimeout(klaar, s * 1000));

const bewaard = {
  lees(wat) { try { return JSON.parse(localStorage.getItem('trends:' + schip + ':' + wat)); } catch (e) { return null; } },
  zet(wat, v) { try { localStorage.setItem('trends:' + schip + ':' + wat, JSON.stringify(v)); } catch (e) { /* vol of uitgeschakeld */ } }
};

function meld(tekst) {
  $('melding').textContent = tekst;
  $('melding').hidden = !tekst;
}

async function vraag(url, velden) {
  const r = await fetch(url + '?' + new URLSearchParams(velden), { credentials: 'omit' });
  const j = await r.json();
  if (!j.ok) throw new Error(j.fout || 'Server error');
  return j;
}

async function adres() {
  if (id) return 'https://script.google.com/macros/s/' + id + '/exec';
  const { url } = await vraag(CENTRAAL, { action: 'ship', name: schip });
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) throw new Error('Unknown server address');
  bewaard.zet('adres', url);
  return url;
}

function ontvang(data) {
  if (!data || (DATA && data.updated <= DATA.updated)) return;
  bewaard.zet('data', data);
  toonData(data);
}

async function laad() {
  if (!schip) return meld('This link is not complete. Use the link of your ship.');
  const vorige = bewaard.lees('data');
  if (vorige) toonData(vorige);
  meld(vorige ? '' : 'Loading readings…');
  let url = bewaard.lees('adres'), r;
  try {
    r = await vraag(url || (url = await adres()), { action: 'trends' });
  } catch (e) {
    r = await vraag(url = await adres(), { action: 'trends' }); // adres van de vorige keer werkt niet meer
  }
  ontvang(r.data);
  const bezoek = r.bezoek; // een oudere server bewaart geen bezoeken: dan ook geen cookiemelding
  if (bezoek && DATA) startBezoek(url);
  // De eerste keer leest de server alle weekbestanden; dat kan een paar keer 4,5 minuut duren (tijdslimiet van Google).
  for (let poging = 0; r.oud && poging < 20; poging++) {
    if (!DATA) meld('The server is preparing the readings. The first time this can take several minutes. Keep this page open.');
    try {
      r = await vraag(url, { action: 'trends', refresh: '1' });
      ontvang(r.data);
      if (bezoek && DATA) startBezoek(url);
    } catch (e) {
      if (DATA || !/Not finished|fetch|JSON/i.test(e.message)) throw e;
    }
    if (r.oud) { if (DATA) break; await wacht(25); }
  }
  meld(DATA ? '' : 'The readings are not ready yet. Try again later.');
}

/** De browser bewaart de pagina ongeveer 10 minuten. Staat er op GitHub al een nieuwere, dan wordt die meteen geladen. */
async function nieuwePagina() {
  const r = await fetch(location.pathname, { cache: 'no-store' });
  const nieuw = r.ok && /const VERSIE = (\d+);/.exec(await r.text());
  if (!nieuw || +nieuw[1] <= VERSIE || sessionStorage.getItem('versie') === nieuw[1]) return;
  sessionStorage.setItem('versie', nieuw[1]); // hooguit één keer per versie opnieuw laden
  location.reload();
  return new Promise(() => { /* deze pagina is al aan het herladen: niets meer beginnen */ });
}

const versieKlaar = nieuwePagina().catch(() => { /* geen internet: de bewaarde pagina blijft staan */ });
addEventListener('hashchange', () => location.reload());
laad().catch(e => meld(DATA ? 'Not updated: no connection with the server. You see the readings of the last visit.' : 'Could not load the readings: ' + e.message + '. Check the internet connection and reload the page.'));
