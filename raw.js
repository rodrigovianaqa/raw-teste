// Browser side of the game: opening screen, sound, studio video, text field, keyboard, gamepad, Back,
// install and offline. Plain globals, because the Kotlin side declares them as `external fun` (Browser.kt).
(function () {
  'use strict';

  // "site.io./" opens like "site.io/", but counts as another site: the online server refuses it, and saved
  // matches are kept apart.
  if (location.hostname.endsWith('.')) {
    location.replace(location.href.replace(location.hostname, location.hostname.replace(/\.+$/, '')));
    return;
  }

  // Where online matches run. It has to be allowed by the page too (`connect-src` in index.html).
  const SERVER = 'https://rawgame.duckdns.org';
  const LOCAL_SERVER = 'http://localhost:8090'; // `./gradlew :server:run`, for a page also on this computer
  window.rawServerUrl = () => (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? LOCAL_SERVER : SERVER);

  const byId = (id) => document.getElementById(id);
  const nothing = () => {};

  const TEXTS = {
    pt: {
      loading: 'Carregando o RAW…', preparing: 'Preparando o jogo…', left: (time) => 'faltam cerca de ' + time,
      start: 'Toque para começar', rotate: 'Vire o celular para jogar',
      failed: 'Não foi possível carregar o jogo. Confira a internet e tente de novo.', retry: 'Tentar de novo',
      unsupported: 'Este navegador é antigo demais para o RAW. Atualize-o ou use outro navegador.',
      otherTab: 'O RAW já está aberto em outra aba.', playHere: 'Jogar aqui',
      iphone: 'Instale o RAW no iPhone e jogue em tela cheia', android: 'No Android é melhor pelo app: baixe na Play Store',
      dismiss: 'Fechar aviso',
    },
    en: {
      loading: 'Loading RAW…', preparing: 'Getting the game ready…', left: (time) => 'about ' + time + ' left',
      start: 'Tap to start', rotate: 'Turn your phone sideways to play',
      failed: 'The game could not be loaded. Check your connection and try again.', retry: 'Try again',
      unsupported: 'This browser is too old for RAW. Update it or use another browser.',
      otherTab: 'RAW is already open in another tab.', playHere: 'Play here',
      iphone: 'Install RAW on your iPhone and play full screen', android: 'On Android the app is better: get it on the Play Store',
      dismiss: 'Close notice',
    },
  };

  // Private browsing can refuse storage altogether; the game then just doesn't remember anything.
  function read(key) {
    try { return localStorage.getItem(key); } catch (error) { return null; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (error) { /* see read() */ }
  }

  // The language chosen in the game, or the browser's until there is one.
  function language() {
    try {
      const saved = JSON.parse(read('raw.settings') || '{}').language;
      if (saved) return saved.toLowerCase();
    } catch (error) { /* unreadable settings: same as none */ }
    return (navigator.language || '').toLowerCase().startsWith('pt') ? 'pt' : 'en';
  }

  // The game's own name for it (`AppLanguage`).
  window.rawLanguage = () => (language() === 'pt' ? 'PT' : 'EN');

  const texts = TEXTS[language()] || TEXTS.en;
  document.documentElement.lang = texts === TEXTS.pt ? 'pt' : 'en';

  const isIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(navigator.userAgent);
  const isInstalled = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  // ---------------------------------------------------------------- opening screen
  let ready = false;
  let begun = false;
  let progressTimer = 0;

  function showMessage(text, buttonText, onButton) {
    clearInterval(progressTimer);
    hidePhrases();
    byId('bar').hidden = true;
    byId('message').textContent = text;
    const button = byId('message-button');
    button.hidden = !buttonText;
    button.textContent = buttonText || '';
    button.onclick = (event) => { event.stopPropagation(); onButton(); };
  }

  window.rawLoadFailed = function () {
    if (!ready) showMessage(texts.failed, texts.retry, () => location.reload());
  };

  // Counts what has arrived of the game's files, by reading a copy of each download as it comes in.
  let arrived = 0;
  const plainFetch = window.fetch;

  async function countBytes(copy) {
    const reader = copy.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      arrived += value.byteLength;
    }
  }

  function countDownloads() {
    window.fetch = async function (...request) {
      const response = await plainFetch.apply(window, request);
      try {
        if (response.ok && response.body) countBytes(response.clone()).catch(nothing);
      } catch (error) { /* the bar just moves less */ }
      return response;
    };
  }

  function timeText(seconds) {
    if (seconds >= 90) return Math.round(seconds / 60) + ' min';
    return (seconds > 10 ? Math.ceil(seconds / 5) * 5 : Math.ceil(seconds)) + ' s';
  }

  const PHRASE_TIME = 2800;
  let phraseTimer = 0;

  function showPhrases() {
    const phrases = [...((window.RAW_PHRASES || {})[document.documentElement.lang] || [])];
    const next = () => {
      const [phrase = ''] = phrases.splice(Math.floor(Math.random() * phrases.length), 1);
      byId('phrase').textContent = phrase;
    };
    next();
    phraseTimer = setInterval(() => { if (phrases.length) next(); }, PHRASE_TIME);
  }

  function hidePhrases() {
    clearInterval(phraseTimer);
    byId('phrase').textContent = '';
  }

  // The bar's last stretch is the browser starting the program, which has no size to measure.
  const DOWNLOAD_SHARE = 0.94;

  function followProgress() {
    const total = window.RAW_TOTAL_BYTES || Infinity;
    const start = performance.now();
    let starting = 0;
    let ticks = 0;
    progressTimer = setInterval(() => {
      // The program's first file comes through a script tag, not through fetch.
      const script = performance.getEntriesByType('resource').find((entry) => /\/origin\w+Raw-web\.js/.test(entry.name));
      const done = Math.min(1, (arrived + (script ? script.decodedBodySize || 0 : 0)) / total);
      const downloaded = done > 0.995;
      if (downloaded) starting += (1 - starting) * 0.03;
      const shown = done * DOWNLOAD_SHARE + starting * (0.99 - DOWNLOAD_SHARE);
      byId('bar').firstElementChild.style.width = (shown * 100).toFixed(1) + '%';
      // The words change once a second, or the time left would flicker.
      if (ticks++ % 10) return;
      const seconds = (performance.now() - start) / 1000;
      const left = seconds > 1 ? seconds / done - seconds : 0;
      byId('message').textContent = downloaded ? texts.preparing
        : done < 0.01 ? texts.loading
          : texts.loading + ' ' + Math.floor(shown * 100) + '%' + (left > 1 ? ' · ' + texts.left(timeText(left)) : '');
    }, 100);
  }

  window.rawGameReady = function () {
    ready = true;
    window.fetch = plainFetch;
    hidePhrases();
    clearInterval(progressTimer);
    byId('bar').hidden = true;
    byId('message').textContent = texts.start;
    byId('cover').classList.add('ready');
    loadStudioVideo();
    keepOffline();
  };

  // The first tap is what allows sound, so everything that plays has to be unlocked right here.
  function begin() {
    if (!ready || begun) return;
    begun = true;
    unlockAudio();
    byId('cover').hidden = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(nothing);
    focusGame();
    if (waitingStudio) playStudio(waitingStudio);
  }

  function showInvite() {
    const invite = isInstalled || read('raw.convite') ? null
      : isIphone ? [texts.iphone, '../instalar-ios/']
        : isAndroid ? [texts.android, 'https://play.google.com/store/apps/details?id=com.rviana.rawgame'] : null;
    if (!invite) return;
    const box = byId('invite');
    const link = byId('invite-link');
    const close = byId('invite-close');
    link.textContent = invite[0];
    link.href = invite[1];
    close.setAttribute('aria-label', texts.dismiss);
    close.onclick = () => { write('raw.convite', '1'); box.hidden = true; };
    box.addEventListener('click', (event) => event.stopPropagation());
    box.hidden = false;
  }

  function loadGame() {
    if (!document.createElement('canvas').getContext('webgl2')) {
      showMessage(texts.unsupported);
      return;
    }
    countDownloads();
    followProgress();
    showPhrases();
    const script = document.createElement('script');
    script.src = 'raw-web.js';
    script.onerror = window.rawLoadFailed;
    document.body.appendChild(script);
  }

  // Two tabs would overwrite each other's saved match, so only one of them runs the game. Losing the
  // lock later means the player chose the other tab: reloading leaves this one waiting on the notice.
  function claimGame(options) {
    if (!navigator.locks) {
      loadGame();
      return;
    }
    navigator.locks.request('raw-jogo', options, (lock) => {
      if (!lock) {
        showMessage(texts.otherTab, texts.playHere, () => {
          showMessage(texts.loading);
          byId('bar').hidden = false;
          claimGame({ steal: true });
        });
        return undefined;
      }
      loadGame();
      return new Promise(nothing);
    }).catch(() => { leavingOnPurpose = true; location.reload(); });
  }

  window.addEventListener('DOMContentLoaded', () => {
    byId('message').textContent = texts.loading;
    byId('rotate').textContent = texts.rotate;
    byId('cover').addEventListener('click', begin);
    window.addEventListener('error', window.rawLoadFailed);
    showInvite();
    takeUpdate().then(() => claimGame({ ifAvailable: true }));
  });

  // ---------------------------------------------------------------- offline and updates
  // A new version downloads in the background and waits. It only takes over here, while the page is
  // still opening, so a match never changes version halfway (`specs/10`, Seção 7.3).
  function takeUpdate() {
    if (!navigator.serviceWorker) return Promise.resolve();
    const update = navigator.serviceWorker.getRegistration().then((registration) => {
      if (!registration || !registration.waiting) return undefined;
      return new Promise(() => {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
        registration.waiting.postMessage('assumir');
      });
    }).catch(nothing);
    // Never lets a stuck update keep the game from opening.
    return Promise.race([update, new Promise((resolve) => setTimeout(resolve, 4000))]);
  }

  function keepOffline() {
    if (!navigator.serviceWorker) return;
    const engine = document.querySelector('script[src^="originJs"]') ? 'js' : 'wasm';
    navigator.serviceWorker.register('sw.js?motor=' + engine, { updateViaCache: 'none' })
      .catch((error) => console.warn('Sem uso offline', error));
  }

  // ---------------------------------------------------------------- sound
  const PLAYLISTS = { menu: ['menu', 'menu2'], partida: ['gameplay1', 'gameplay2', 'gameplay3', 'gameplay4'] };
  const MAX_MUSIC_FAILURES = 3;
  const effects = new Map();
  const playlists = {};
  let audio = null;
  let music = null;
  let musicGain = null;
  let musicVolume = 0.3;
  let musicList = null;
  let musicUrl = null; // null while the current list's track is still on its way
  let musicPaused = false;
  let musicRequest = 0;
  let narration = null;
  let narrationRequest = 0;

  const random = (list) => list[Math.floor(Math.random() * list.length)];

  function silence() {
    const bytes = new Uint8Array(44 + 800);
    const view = new DataView(bytes.buffer);
    const text = (at, value) => [...value].forEach((char, i) => { bytes[at + i] = char.charCodeAt(0); });
    text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 8000, true); view.setUint32(28, 8000, true);
    view.setUint16(32, 1, true); view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, 800, true);
    bytes.fill(128, 44);
    return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  }

  // What the lock screen and the Dynamic Island show, and what their buttons do.
  function describeMusic() {
    if (!navigator.mediaSession) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'RAW – Conquer the World', artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
      // Never music from a game that isn't on screen.
      navigator.mediaSession.setActionHandler('play', () => { if (!document.hidden && musicUrl) music.play().catch(nothing); });
      navigator.mediaSession.setActionHandler('pause', () => music.pause());
    } catch (error) { /* browsers without some of this just show the page's name */ }
  }

  function unlockAudio() {
    // Sound even with the iPhone on silent, as on Android. The price is that iPhones treat the game as a
    // music player: it shows on the Dynamic Island and pauses the player's own music.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (error) { /* older Safari */ }
    describeMusic();
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio = new Context();
    audio.resume().catch(nothing);
    musicGain = audio.createGain();
    musicGain.gain.value = musicVolume;
    musicGain.connect(audio.destination);
    music = new Audio();
    // Routed through Web Audio because iPhones ignore `volume` set on the element itself.
    audio.createMediaElementSource(music).connect(musicGain);
    // An element that already played inside a tap may play again later, when the real track arrives.
    music.src = silence();
    music.play().catch(nothing);
    music.addEventListener('ended', () => {
      if (musicList && playlists[musicList]) startTrack(musicList, random(PLAYLISTS[musicList]), 0);
    });
  }

  // The whole file at once rather than streamed: the same download is then what plays offline.
  async function startTrack(list, track, seconds) {
    const request = ++musicRequest;
    try {
      const response = await fetch('audio/' + track + '.mp3');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const url = URL.createObjectURL(await response.blob());
      if (request !== musicRequest) {
        URL.revokeObjectURL(url);
        return;
      }
      if (musicUrl) URL.revokeObjectURL(musicUrl);
      musicUrl = url;
      music.src = url;
      if (seconds) music.addEventListener('loadedmetadata', () => { music.currentTime = seconds; }, { once: true });
      playlists[list] = { track, failures: 0 };
      if (!document.hidden && !musicPaused) await music.play();
    } catch (error) {
      if (request !== musicRequest) return;
      const failures = ((playlists[list] || {}).failures || 0) + 1;
      playlists[list] = { track, failures };
      console.warn('Música indisponível: ' + track, error);
      if (failures <= MAX_MUSIC_FAILURES) {
        setTimeout(() => { if (request === musicRequest) startTrack(list, track, seconds); }, 2000);
      }
    }
  }

  window.rawPlayMusic = function (list) {
    if (!music) return;
    musicPaused = false;
    if (list === musicList) {
      if (music.paused && musicUrl && !document.hidden) music.play().catch(nothing);
      return;
    }
    if (musicList && playlists[musicList]) playlists[musicList].seconds = music.currentTime;
    music.pause();
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    musicUrl = null;
    musicList = list;
    const last = playlists[list];
    startTrack(list, last ? last.track : random(PLAYLISTS[list]), last ? last.seconds : 0);
  };

  window.rawPauseMusic = function () {
    musicPaused = true;
    if (music) music.pause();
  };

  window.addEventListener('online', () => {
    const list = musicList && playlists[musicList];
    if (list && !musicUrl) startTrack(musicList, list.track, list.seconds);
  });

  window.rawSetMusicVolume = function (volume) {
    musicVolume = volume;
    if (musicGain) musicGain.gain.value = volume;
  };

  async function loadSound(name) {
    const response = await fetch('audio/' + name + '.mp3');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const bytes = await response.arrayBuffer();
    // The callback form is the only one every Safari understands.
    return new Promise((resolve, reject) => audio.decodeAudioData(bytes, resolve, reject));
  }

  window.rawLoadEffect = function (name) {
    if (!audio || effects.has(name)) return;
    effects.set(name, null);
    loadSound(name).then((sound) => effects.set(name, sound)).catch((error) => {
      effects.delete(name);
      console.warn('Efeito indisponível: ' + name, error);
    });
  };

  function playSound(sound, volume) {
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    gain.gain.value = volume;
    source.buffer = sound;
    source.connect(gain).connect(audio.destination);
    source.start();
    return source;
  }

  window.rawPlayEffect = function (name, volume) {
    const sound = effects.get(name);
    if (sound && audio.state === 'running') playSound(sound, volume);
  };

  window.rawPlayNarration = function (name, fallbackMillis, onDone) {
    window.rawStopNarration();
    const request = narrationRequest;
    const done = () => {
      if (request !== narrationRequest) return;
      narration = null;
      onDone();
    };
    const load = audio ? loadSound(name) : Promise.reject(new Error('sem áudio'));
    load.then((sound) => {
      if (request !== narrationRequest) return;
      narration = playSound(sound, 1);
      narration.onended = done;
    }).catch((error) => {
      // The tutorial moves on when the narration ends, so a missing one still has to "end".
      console.warn('Narração indisponível: ' + name, error);
      setTimeout(done, fallbackMillis);
    });
  };

  window.rawStopNarration = function () {
    narrationRequest++;
    if (narration) narration.stop();
    narration = null;
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (music) music.pause();
      if (audio) audio.suspend().catch(nothing);
    } else {
      if (audio) audio.resume().catch(nothing);
      // iPhones don't tell the game it is back until the next touch, so the music comes back from here.
      musicPaused = false;
      if (music && musicList && musicUrl) music.play().catch(nothing);
      if (matchOnScreen) keepScreenOn();
    }
  });
  // iPhones can leave the sound "interrupted" after a lock or a call; the next tap brings it back.
  document.addEventListener('pointerdown', () => {
    if (audio && audio.state !== 'running') audio.resume().catch(nothing);
  }, true);

  // ---------------------------------------------------------------- coming back
  // Phones freeze a page that was left, and may cut its connections without telling it.
  const AWAY_TIME = 5000;
  let leftAt = 0;

  window.rawOnCameBack = function (listener) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) leftAt = Date.now();
      else if (Date.now() - leftAt > AWAY_TIME) listener();
    });
    window.addEventListener('online', listener);
  };

  // ---------------------------------------------------------------- studio video
  const STUDIO_WAIT = 2000;
  const STUDIO_LIMIT = 6000;
  let waitingStudio = null;
  let studioLoaded = null;

  function loadStudioVideo() {
    studioLoaded = fetch('video/estudio.mp4').then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.blob();
    }).then((blob) => { byId('studio').src = URL.createObjectURL(blob); });
    studioLoaded.catch(nothing);
  }

  function playStudio(onFinished) {
    waitingStudio = null;
    const video = byId('studio');
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      video.hidden = true;
      video.pause();
      URL.revokeObjectURL(video.src);
      video.removeAttribute('src');
      onFinished();
    };
    const start = () => {
      if (finished) return;
      video.hidden = false;
      video.onended = finish;
      video.onerror = finish;
      video.play().catch(finish);
      setTimeout(finish, STUDIO_LIMIT);
    };
    // Already here: played straight from the tap, the only way iPhones allow it with sound.
    if (video.getAttribute('src')) {
      start();
      return;
    }
    const late = setTimeout(finish, STUDIO_WAIT);
    (studioLoaded || Promise.reject(new Error('sem vídeo'))).then(() => { clearTimeout(late); start(); }).catch(finish);
  }

  window.rawPlayStudio = function (onFinished) {
    if (begun) playStudio(onFinished);
    else waitingStudio = onFinished;
  };

  // ---------------------------------------------------------------- text field
  let closeEditor = null;

  window.rawEditText = function (label, current, onDone) {
    const box = byId('editor');
    const input = byId('editor-input');
    const form = byId('editor-form');
    byId('editor-label').textContent = label;
    input.value = current;
    box.hidden = false;
    // Synchronous, still inside the tap: otherwise iPhones don't open the keyboard.
    input.focus();
    input.select();
    closeEditor = (confirm) => {
      closeEditor = null;
      input.blur();
      box.hidden = true;
      window.scrollTo(0, 0);
      focusGame();
      if (confirm) onDone(input.value.trim());
    };
    form.onsubmit = (event) => { event.preventDefault(); if (closeEditor) closeEditor(true); };
    box.onclick = (event) => { if (event.target === box && closeEditor) closeEditor(true); };
    input.onkeydown = (event) => { if (event.key === 'Escape' && closeEditor) closeEditor(false); };
  };

  // ---------------------------------------------------------------- keyboard
  const GAME_KEYS = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Enter: 13, Escape: 27, Tab: 9 };
  let gameCanvas = null;

  // Compose draws in a canvas inside a shadow root of its own.
  function findCanvas(root) {
    for (const element of root.querySelectorAll('*')) {
      if (element.tagName === 'CANVAS') return element;
      const inside = element.shadowRoot && findCanvas(element.shadowRoot);
      if (inside) return inside;
    }
    return null;
  }

  function focusGame() {
    gameCanvas = gameCanvas && gameCanvas.isConnected ? gameCanvas : findCanvas(byId('game'));
    if (gameCanvas) gameCanvas.focus({ preventScroll: true });
  }

  function gameHasFocus() {
    return !!gameCanvas && gameCanvas.getRootNode().activeElement === gameCanvas;
  }

  /** Same as the key being pressed on the game. Returns whether the game used it. */
  function sendKey(type, key) {
    if (!gameCanvas) focusGame();
    if (!gameCanvas) return false;
    return !gameCanvas.dispatchEvent(new KeyboardEvent(type, {
      key, code: key, keyCode: GAME_KEYS[key], which: GAME_KEYS[key], bubbles: true, cancelable: true, composed: true,
    }));
  }

  // A key nothing used means nothing on screen has the focus: Tab gives it to the first option, as
  // Android does on the first press.
  function pressKey(key) {
    const used = sendKey('keydown', key);
    if (!used && key !== 'Escape') sendKey('keydown', 'Tab');
  }

  function onKey(event) {
    if (!event.isTrusted || closeEditor) return;
    // The remote's OK is Enter for the game's screens; Space does the same.
    const key = event.key === ' ' ? 'Enter' : event.key;
    if (!(key in GAME_KEYS) || key === 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!begun) {
      if (key === 'Enter' && event.type === 'keydown' && !event.target.closest('a, button')) begin();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!gameHasFocus()) focusGame();
    if (event.type === 'keyup') sendKey('keyup', key);
    else if (!event.repeat || key.startsWith('Arrow')) pressKey(key);
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);

  // ---------------------------------------------------------------- gamepad
  const PAD_BUTTONS = { 0: 'Enter', 1: 'Escape', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
  const held = new Map(); // key → when it repeats next
  let watchingPads = false;

  function padKeys() {
    const keys = new Set();
    for (const pad of navigator.getGamepads()) {
      if (!pad || !pad.connected) continue;
      for (const index in PAD_BUTTONS) {
        if (pad.buttons[index] && pad.buttons[index].pressed) keys.add(PAD_BUTTONS[index]);
      }
      const [x = 0, y = 0] = pad.axes;
      if (Math.abs(x) > 0.6 && Math.abs(x) >= Math.abs(y)) keys.add(x < 0 ? 'ArrowLeft' : 'ArrowRight');
      else if (Math.abs(y) > 0.6) keys.add(y < 0 ? 'ArrowUp' : 'ArrowDown');
    }
    return keys;
  }

  function watchPads(now) {
    if (![...navigator.getGamepads()].some((pad) => pad && pad.connected)) {
      watchingPads = false;
      return;
    }
    requestAnimationFrame(watchPads);
    const pressed = padKeys();
    for (const key of [...held.keys()]) {
      if (pressed.has(key)) continue;
      held.delete(key);
      if (begun && !closeEditor) sendKey('keyup', key);
    }
    for (const key of pressed) {
      const isNew = !held.has(key);
      if (!isNew && (!key.startsWith('Arrow') || now < held.get(key))) continue;
      held.set(key, now + (isNew ? 400 : 140));
      if (!begun) {
        if (key === 'Enter') begin();
      } else if (closeEditor) {
        if (isNew && (key === 'Enter' || key === 'Escape')) closeEditor(key === 'Enter');
      } else {
        pressKey(key);
      }
    }
  }
  window.addEventListener('gamepadconnected', () => {
    if (watchingPads) return;
    watchingPads = true;
    requestAnimationFrame(watchPads);
  });

  // ---------------------------------------------------------------- Back
  // An extra history entry catches the browser's Back button (and the iPhone's edge swipe) while Back
  // means something in the game. In the menu it doesn't, and the page is left as usual.
  let backHandled = false;
  let guarded = !!(history.state && history.state.raw);
  let leavingOnPurpose = false;

  function guardBack() {
    if (guarded) return;
    history.pushState({ raw: true }, '');
    guarded = true;
  }

  window.rawSetBackHandled = function (handled) {
    backHandled = handled;
    if (handled) guardBack();
  };

  window.addEventListener('popstate', () => {
    guarded = false;
    if (closeEditor) {
      guardBack();
      closeEditor(false);
    } else if (backHandled) {
      guardBack();
      sendKey('keydown', 'Escape');
      sendKey('keyup', 'Escape');
    } else {
      history.back();
    }
  });

  window.addEventListener('beforeunload', (event) => {
    if (matchOnScreen && !leavingOnPurpose) event.preventDefault();
  });

  // ---------------------------------------------------------------- screen
  let matchOnScreen = false;
  let wakeLock = null;

  function keepScreenOn() {
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then((lock) => {
      if (matchOnScreen) wakeLock = lock;
      else lock.release().catch(nothing);
    }).catch(nothing);
  }

  window.rawMatchOnScreen = function (onScreen) {
    matchOnScreen = onScreen;
    if (onScreen) {
      keepScreenOn();
    } else if (wakeLock) {
      wakeLock.release().catch(nothing);
      wakeLock = null;
    }
  };

  const page = document.documentElement;
  const requestFullscreen = page.requestFullscreen || page.webkitRequestFullscreen;
  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;

  window.rawHasFullscreen = function () {
    return !!requestFullscreen && !isIphone && !isInstalled;
  };

  window.rawToggleFullscreen = function () {
    if (fullscreenElement()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    Promise.resolve(requestFullscreen.call(page)).then(() => {
      // Otherwise Esc would leave full screen instead of going back in the game (holding it still leaves).
      if (navigator.keyboard && navigator.keyboard.lock) return navigator.keyboard.lock(['Escape']);
      return undefined;
    }).catch((error) => console.warn('Sem tela cheia', error));
  };

  window.rawOnFullscreenChange = function (listener) {
    const notify = () => listener(!!fullscreenElement());
    document.addEventListener('fullscreenchange', notify);
    document.addEventListener('webkitfullscreenchange', notify);
  };

  // ---------------------------------------------------------------- install
  let installOffer = null;
  let onInstallChange = nothing;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installOffer = event;
    onInstallChange(true);
  });
  window.addEventListener('appinstalled', () => {
    installOffer = null;
    onInstallChange(false);
  });

  window.rawOnInstallChange = function (listener) {
    onInstallChange = listener;
    listener(!!installOffer);
  };

  window.rawInstall = function () {
    if (!installOffer) return;
    installOffer.prompt();
    // Each offer can only be used once; the browser sends another if the player declines.
    installOffer = null;
    onInstallChange(false);
  };

  // An installed game has no site around it to go back to.
  window.rawCanLeave = function () {
    return !isInstalled;
  };

  window.rawLeave = function () {
    location.href = '../';
  };

  // ---------------------------------------------------------------- downloads
  window.rawDownload = function (url, onDone) {
    const attempt = (left) => fetch(url).then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.arrayBuffer();
    }).then((bytes) => new Int8Array(bytes)).catch((error) => {
      if (left <= 0) throw error;
      return new Promise((resolve) => setTimeout(resolve, 1000)).then(() => attempt(left - 1));
    });
    attempt(2).then(onDone, (error) => {
      console.warn('Não baixou: ' + url, error);
      onDone(null);
    });
  };
})();
