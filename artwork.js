'use strict';

const artFolder = 'backend/artwork/';
const artKey = text => (text || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function imageIndex(folder) {
  return fetch(folder + 'index.json').then(r => r.json()).then(names =>
    new Map(names.map(name => [artKey(name.replace(/\.[^.]+$/, '')), folder + encodeURIComponent(name)]))
  ).catch(() => new Map());
}
const localArt = imageIndex(artFolder);
const artistArt = imageIndex('backend/artist-folder/');
const artistPictures = new Map();
const pendingCovers = new WeakMap();
let liveRequests = 0;
const queue = [];

async function wikiRequest(host, params) {
  const endpoint = new URL('/w/api.php', host);
  endpoint.search = new URLSearchParams({action:'query', format:'json', formatversion:'2', origin:'*', ...params});
  const response = await fetch(endpoint, {credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(6000)});
  if (!response.ok) throw new Error('Artwork unavailable');
  return (await response.json()).query?.pages || [];
}

async function artistPortrait(artist) {
  const normalized = artKey(artist);
  if (!normalized) return;
  if (!artistPictures.has(normalized)) {
    artistPictures.set(normalized, (async () => {
      const name = artist.trim();
      const pages = await wikiRequest('https://en.wikipedia.org', {
        titles:[name, name+' (singer)', name+' (band)', name+' (musician)'].join('|'),
        redirects:'1',prop:'pageimages|extracts',piprop:'name',pilicense:'free',exintro:'1',explaintext:'1'
      });
      const page = pages.find(p => p.pageimage && /\b(singer|songwriter|musician|band|duo|rapper|vocalist|music group|record producer)\b/i.test((p.extract || '').slice(0,500)));
      if (!page) return;
      const files = await wikiRequest('https://commons.wikimedia.org', {titles:'File:'+page.pageimage,
        prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'180',iiextmetadatafilter:'Artist|LicenseShortName'});
      const info = files[0]?.imageinfo?.[0];
      if (!info?.thumburl || !info.descriptionurl) return;
      const plain = text => new DOMParser().parseFromString(text || '', 'text/html').body.textContent.trim();
      return {src:info.thumburl, page:info.descriptionurl, credit:[plain(info.extmetadata?.Artist?.value),
        plain(info.extmetadata?.LicenseShortName?.value)].filter(Boolean).join(' · ')};
    })().catch(() => undefined));
  }
  return artistPictures.get(normalized);
}

async function fillCover(cover, request) {
  const {song} = request;
  const [portraits, files] = await Promise.all([artistArt, localArt]);
  const local = portraits.get(artKey(song.artist)) || files.get(artKey(song.artist + ' -- ' + song.title)) || files.get(artKey(song.artist));
  const art = local ? {src:local} : navigator.onLine ? await artistPortrait(song.artist) : null;
  if (!art || pendingCovers.get(cover) !== request || !cover.isConnected) return;
  const img = new Image();
  img.alt = '';
  if (art.page) img.title = [art.credit, art.page].filter(Boolean).join(' · ');
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    if (pendingCovers.get(cover) !== request) return;
    cover.replaceChildren(img);

  };
  img.src = art.src;
}

function drainCovers() {
  while (liveRequests < 3 && queue.length) {
    const [cover, request] = queue.shift();
    if (!cover.isConnected || pendingCovers.get(cover) !== request) continue;
    liveRequests++;
    fillCover(cover, request).catch(() => {}).finally(() => { liveRequests--; drainCovers(); });
  }
}
const coverObserver = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) {
    coverObserver.unobserve(entry.target);
    queue.push([entry.target, pendingCovers.get(entry.target)]);
  }
  drainCovers();
});

function attachSongArtwork(cover, song) {
  coverObserver.unobserve(cover);
  const request = {song};
  pendingCovers.set(cover, request);
  cover.replaceChildren();
  cover.setAttribute('aria-hidden','true');
  if (cover.id === 'current-art') {
    const fallback = document.createElement('img');
    fallback.src = 'favicon.svg'; fallback.alt = '';
    cover.append(fallback);
  }
  if (cover.id === 'current-art') fillCover(cover, request).catch(() => {});
  else coverObserver.observe(cover);
}
