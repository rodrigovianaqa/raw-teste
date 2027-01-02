// Keeps the game on the device so it opens without internet, and swaps versions only when told to.
// The build fills FILES in (path → code of its contents), so any change to the game changes this file,
// which is how the browser finds out there is a new version.
const FILES = {'6c56c39d16176f79727d.wasm':'53150ae84bf1','audio/ataque.mp3':'888abea6a239','audio/botao.mp3':'081d862099dd','audio/change_turn_1.mp3':'ac0a00946c65','audio/change_turn_2.mp3':'8114c43299f7','audio/conquistar_territorio.mp3':'262e1f973c65','audio/dados_1.mp3':'a7244aecf61b','audio/dados_2.mp3':'7391dce44651','audio/gameplay1.mp3':'44d4d9b1918d','audio/gameplay2.mp3':'00e8acda45e0','audio/gameplay3.mp3':'aa1cc86cee01','audio/gameplay4.mp3':'77bdc904c362','audio/menu.mp3':'29035aa21673','audio/menu2.mp3':'084383249105','audio/movimentar_tropas.mp3':'29033a7c0387','audio/perde_batalha.mp3':'89e171c53f1f','audio/pop1.mp3':'da606a81f6d3','audio/pop2.mp3':'17d0b4652f0b','audio/pop3.mp3':'0464d1d4b49c','audio/pop4.mp3':'d1d05cb141ca','audio/selecionar_peca.mp3':'a8f1e68a412f','audio/start_game_1.mp3':'9f5add5705ab','audio/start_game_2.mp3':'b85aa7b9a7e1','audio/tutorial_01_intro.mp3':'04b5573650ce','audio/tutorial_01_intro_en.mp3':'1f8eae6bd2aa','audio/tutorial_02_preparacao.mp3':'95a0df85d98f','audio/tutorial_02_preparacao_en.mp3':'cf252045012e','audio/tutorial_03_objetivo_exemplo.mp3':'4e7166301c5f','audio/tutorial_03_objetivo_exemplo_en.mp3':'7fe5d35cf9af','audio/tutorial_04_reforco.mp3':'ed9c72c086a6','audio/tutorial_04_reforco_en.mp3':'394a7e4ffadd','audio/tutorial_05_ataque.mp3':'97b97c764ff2','audio/tutorial_05_ataque_en.mp3':'0c1d21829622','audio/tutorial_06_conquista.mp3':'73c1d358944b','audio/tutorial_06_conquista_en.mp3':'5d46b7689820','audio/tutorial_07_continente.mp3':'2024797a93ff','audio/tutorial_07_continente_en.mp3':'9fbe0b04b0b9','audio/tutorial_08_bonus_continente.mp3':'1cc59c2b4a43','audio/tutorial_08_bonus_continente_en.mp3':'76099dddd61f','audio/tutorial_09_deslocamento.mp3':'da7e819efee3','audio/tutorial_09_deslocamento_en.mp3':'4ded26f6a934','audio/tutorial_10_cartas.mp3':'cbd34254a928','audio/tutorial_10_cartas_en.mp3':'bea66dfda211','audio/tutorial_11_objetivo.mp3':'a691f21824e8','audio/tutorial_11_objetivo_en.mp3':'043855f146a4','audio/tutorial_12_encerramento.mp3':'535430e6167e','audio/tutorial_12_encerramento_en.mp3':'3cb0a9364362','audio/vitoria_1.mp3':'bdb347df1114','audio/vitoria_2.mp3':'5869ada7eecd','cce09ea1c5c178b34bff.wasm':'d34a12c29502','frases.js':'30b83e9e2ea1','icon-180.png':'2389fdec9a24','icon-192.png':'a89a8457775c','icon-512.png':'bddf324c4208','icon-maskable-512.png':'85650303ae27','imagens/background.webp':'7c4d540639c5','imagens/classic.webp':'5baf75736420','imagens/extended.webp':'99472a7b8b48','imagens/mapa_mundi.webp':'3ab8cb133c36','imagens/pecas_cima.webp':'7a59e5e3491e','imagens/personagens.webp':'23109925815c','imagens/pieces_1.webp':'a2e9b71c5e7d','imagens/pieces_2.webp':'878d5b8e03e1','imagens/pieces_3.webp':'5ac1522c4c0e','imagens/pieces_4.webp':'e92563eb2ab8','imagens/pieces_5.webp':'4e4ab8771ff4','imagens/pieces_6.webp':'bb0dac19a136','imagens/splash.webp':'0d496beadfb6','index.html':'954776931560','manifest.webmanifest':'724daa62f76a','originJsRaw-web.js':'57a2a594f389','originWasmRaw-web.js':'d52bce8a84e6','raw-web.js':'e7c6e8c5cfb8','raw.css':'b1b60efb705e','raw.js':'c65b33e9d558','roboto.ttf':'d7598e12c5db','video/estudio.mp4':'abe277797e1c'};
const CACHE = 'raw-arquivos';

// The program exists twice, for current and for old browsers. The page says which one it is running.
const engine = new URL(self.location.href).searchParams.get('motor') === 'js' ? 'js' : 'wasm';
const OTHER_ENGINE = engine === 'js' ? ['cce09ea1c5c178b34bff.wasm','originWasmRaw-web.js'] : ['originJsRaw-web.js'];
// Big, and the game works without them: kept from the first time they are played.
const WHEN_PLAYED = /^audio\/(menu|gameplay|tutorial_)/;

const root = new URL('./', self.location.href).href;
const keyOf = (path) => root + path + '?codigo=' + FILES[path];
const pathOf = (url) => (url.startsWith(root) ? decodeURI(url.slice(root.length).split(/[?#]/)[0]) || 'index.html' : null);

async function download(cache, path) {
  // 'no-cache' asks the server whether the copy the browser already has is still good.
  const response = await fetch(root + path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(path + ': HTTP ' + response.status);
  await cache.put(keyOf(path), response);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const needed = Object.keys(FILES).filter((path) => !OTHER_ENGINE.includes(path) && !WHEN_PLAYED.test(path));
    // What didn't change since the last version is already there, under the same code.
    const missing = [];
    for (const path of needed) if (!(await cache.match(keyOf(path)))) missing.push(path);
    await Promise.all(missing.map((path) => download(cache, path)));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const current = new Set(Object.keys(FILES).map(keyOf));
    const cache = await caches.open(CACHE);
    for (const request of await cache.keys()) if (!current.has(request.url)) await cache.delete(request);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'assumir') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const path = event.request.method === 'GET' ? pathOf(event.request.url) : null;
  if (!path || !(path in FILES)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(keyOf(path));
    if (kept) return kept;
    const response = await fetch(event.request);
    if (response.status === 200) event.waitUntil(cache.put(keyOf(path), response.clone()));
    return response;
  })());
});
