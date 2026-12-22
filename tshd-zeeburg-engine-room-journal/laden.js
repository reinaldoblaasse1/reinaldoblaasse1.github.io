// Haalt de metingen op. Het adres mag eindigen op #scheepsnaam; zonder naam het schip hieronder.
// Volgorde: wat deze browser de vorige keer kreeg (direct), het klaargezette bestand van de server, en zo nodig een nieuwe versie.
const STANDAARD = 'Zeeburg';
const CENTRAAL = 'https://script.google.com/macros/s/AKfycbxZVnOkwt6FPXhVOmQIDxtZ1o6ocQYuqpngQEzU0QzSq05hiM1pcJBOLfTXwIopGz1qMg/exec';
const schip = decodeURIComponent(location.hash.slice(1)) || STANDAARD;
if (schip.toLowerCase() !== STANDAARD.toLowerCase()) document.title = document.querySelector('h1').textContent = schip + ' Engine Room Journal';
const wacht = s => new Promise(klaar => setTimeout(klaar, s * 1000));

const bewaard = {
  lees(wat) { try { return JSON.parse(localStorage.getItem('trends:' + schip.toLowerCase() + ':' + wat)); } catch (e) { return null; } },
  zet(wat, v) { try { localStorage.setItem('trends:' + schip.toLowerCase() + ':' + wat, JSON.stringify(v)); } catch (e) { /* vol of uitgeschakeld */ } }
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
  // De eerste keer leest de server alle weekbestanden; dat kan een paar keer 4,5 minuut duren (tijdslimiet van Google).
  for (let poging = 0; r.oud && poging < 20; poging++) {
    if (!DATA) meld('The server is preparing the readings. The first time this can take several minutes. Keep this page open.');
    try {
      r = await vraag(url, { action: 'trends', refresh: '1' });
      ontvang(r.data);
    } catch (e) {
      if (DATA || !/Not finished|fetch|JSON/i.test(e.message)) throw e;
    }
    if (r.oud) { if (DATA) break; await wacht(25); }
  }
  meld(DATA ? '' : 'The readings are not ready yet. Try again later.');
}

addEventListener('hashchange', () => location.reload());
laad().catch(e => meld(DATA ? 'Not updated: no connection with the server. You see the readings of the last visit.' : 'Could not load the readings: ' + e.message + '. Check the internet connection and reload the page.'));
