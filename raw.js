// Browser side of the prototype: audio, native text field, rotation notice and measurements.
// Plain globals, because the Kotlin side declares them as `external fun`.
(function () {
  'use strict';

  const byId = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- audio
  const EFFECTS = ['botao', 'ataque', 'dados_1', 'conquistar_territorio', 'perde_batalha', 'selecionar_peca'];
  const buffers = new Map();
  let audio = null;
  let musicGain = null;
  let music = null;
  let musicWanted = false;
  let musicVolume = 0.3;

  // Has to run inside the player's first tap: browsers refuse any sound before that.
  function unlockAudio() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context || audio) return;
    audio = new Context();
    musicGain = audio.createGain();
    musicGain.gain.value = musicVolume;
    musicGain.connect(audio.destination);
    music = new Audio();
    music.loop = true;
    // Routed through Web Audio because iPhones ignore `volume` set on the element itself.
    audio.createMediaElementSource(music).connect(musicGain);
    audio.resume();
    EFFECTS.forEach(async (name) => {
      try {
        const response = await fetch('audio/' + name + '.mp3');
        buffers.set(name, await audio.decodeAudioData(await response.arrayBuffer()));
      } catch (error) {
        console.warn('Efeito indisponível: ' + name, error);
      }
    });
  }

  window.rawPlayEffect = function (name) {
    const buffer = buffers.get(name);
    if (!audio || !buffer || audio.state !== 'running') return;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
  };

  window.rawPlayMusic = function (name) {
    if (!music) return;
    musicWanted = true;
    music.src = 'audio/' + name + '.mp3';
    music.play().catch((error) => console.warn('Música bloqueada', error));
  };

  window.rawSetMusicVolume = function (volume) {
    musicVolume = volume;
    if (musicGain) musicGain.gain.value = volume;
  };

  function onVisibilityChange() {
    if (document.hidden) {
      if (music) music.pause();
      if (audio) audio.suspend();
    } else {
      if (audio) audio.resume();
      if (music && musicWanted) music.play().catch(() => {});
      keepScreenOn();
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  // iPhones can leave the audio "interrupted" after a lock or a call; the next tap brings it back.
  document.addEventListener('pointerdown', () => {
    if (audio && audio.state !== 'running') audio.resume();
  }, true);

  // ---------------------------------------------------------------- screen always on
  function keepScreenOn() {
    if ('wakeLock' in navigator) navigator.wakeLock.request('screen').catch(() => {});
  }

  // ---------------------------------------------------------------- native text field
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
    form.onsubmit = (event) => {
      event.preventDefault();
      form.onsubmit = null;
      input.blur();
      box.hidden = true;
      window.scrollTo(0, 0);
      onDone(input.value.trim());
    };
  };

  // ---------------------------------------------------------------- measurements
  const loadStart = performance.now();
  let readyAfter = null;
  let frames = 0;
  let windowStart = 0;
  let lastFrame = 0;
  let currentFps = 0;
  let run = null;
  let lastResult = '';

  function engine() {
    // The compatibility loader picks one of the two; old browsers get the JavaScript build.
    return document.querySelector('script[src^="originJs"]') ? 'JS' : 'Wasm';
  }

  function downloadedMb() {
    const bytes = performance.getEntriesByType('resource')
      .reduce((sum, entry) => sum + (entry.encodedBodySize || 0), 0);
    return (bytes / 1048576).toFixed(1);
  }

  function percentile(sorted, fraction) {
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  }

  function onFrame(now) {
    if (lastFrame) {
      const delta = now - lastFrame;
      frames++;
      // A gap this long is the page having been in the background, not a slow frame.
      if (run && delta < 2000) {
        run.total += delta;
        run.count++;
        run.window.push(delta);
        // Bounded, so the 30-minute run doesn't itself eat the memory it is checking.
        if (run.window.length > 20000) run.window.splice(0, 10000);
      }
    }
    lastFrame = now;
    if (now - windowStart >= 1000) {
      currentFps = Math.round((frames * 1000) / (now - windowStart));
      frames = 0;
      windowStart = now;
      showPanel();
    }
    requestAnimationFrame(onFrame);
  }
  requestAnimationFrame(onFrame);

  function showPanel() {
    const lines = [
      currentFps + ' fps · ' + engine() + ' · ' + innerWidth + '×' + innerHeight + ' @' + devicePixelRatio,
      'abriu em ' + (readyAfter === null ? '…' : (readyAfter / 1000).toFixed(1) + ' s') + ' · baixou ' + downloadedMb() + ' MB',
    ];
    if (run) {
      lines.push(run.label + ': ' + Math.round((performance.now() - run.start) / 1000) + ' de ' + run.seconds + ' s');
      heartbeat();
    } else if (lastResult) {
      lines.push(lastResult);
    }
    byId('panel').textContent = lines.join('\n');
  }

  window.rawGameReady = function () {
    readyAfter = performance.now() - loadStart;
    byId('loading').hidden = true;
  };

  // Long runs leave a mark behind. Finding it on the next load means the page was killed or reloaded
  // in the middle of one, which is exactly what the 30-minute check is looking for.
  const HEARTBEAT = 'raw-prototipo-teste';

  function store(value) {
    try {
      if (value === null) localStorage.removeItem(HEARTBEAT);
      else localStorage.setItem(HEARTBEAT, value);
    } catch (error) { /* private browsing */ }
  }

  function heartbeat() {
    store(run.label + ' aos ' + Math.round((performance.now() - run.start) / 60000) + ' min');
  }

  window.rawStartMeasuring = function (label, seconds) {
    run = { label, seconds, start: performance.now(), total: 0, count: 0, window: [] };
    heartbeat();
  };

  window.rawStopMeasuring = function () {
    if (!run) return;
    const sorted = run.window.slice().sort((a, b) => a - b);
    if (sorted.length) {
      lastResult = run.label + ': média ' + Math.round((run.count * 1000) / run.total) + ' fps, 5% piores ' +
        Math.round(1000 / percentile(sorted, 0.95)) + ' fps, pior quadro ' + Math.round(sorted[sorted.length - 1]) + ' ms';
    }
    run = null;
    store(null);
    showPanel();
  };

  try {
    const unfinished = localStorage.getItem(HEARTBEAT);
    if (unfinished) lastResult = 'ATENÇÃO: a página recarregou durante o ' + unfinished;
    store(null);
  } catch (error) { /* private browsing */ }

  // ---------------------------------------------------------------- first tap
  // The game only starts loading its own first frame behind this screen; the tap is what allows sound.
  window.addEventListener('DOMContentLoaded', () => {
    byId('start').addEventListener('click', () => {
      unlockAudio();
      keepScreenOn();
      byId('start').hidden = true;
      window.rawPlayMusic('gameplay1');
    });
  });
})();
