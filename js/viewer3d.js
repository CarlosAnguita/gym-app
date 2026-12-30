/* Visor 3D bajo demanda. three.js y el reproductor solo se cargan al pulsar «3D». */
(function (root) {
  'use strict';
  var overlay = null, player = null, current = null, catalog = null, loading = null;
  var state = { speed: 1, playing: true, mistake: null, wrong: false };
  var openSeq = 0, lastOpen = { slug: null, title: null };
  var sharedLibrary = null, sharedSkins = null;
  var LOAD_MS = 15000;
  var viewerHold = false;

  function holdPrecache() {
    if (!viewerHold && root.Gym3DPrecache) { Gym3DPrecache.hold(); viewerHold = true; }
  }
  function releasePrecache() {
    if (viewerHold && root.Gym3DPrecache) { Gym3DPrecache.release(); viewerHold = false; }
  }

  function catalogReady() {
    if (catalog) return Promise.resolve(catalog);
    if (!loading) {
      loading = fetch('./data/catalog-subset.json').then(function (r) {
        if (!r.ok) throw new Error('No se pudo leer el catálogo 3D');
        return r.json();
      }).then(function (list) {
        catalog = {};
        list.forEach(function (e) { catalog[e.id] = e; });
        return catalog;
      }).catch(function (err) {
        loading = null;
        throw err;
      });
    }
    return loading;
  }

  function playerReady() {
    if (root.__GymExercisePlayerMod) return Promise.resolve(root.__GymExercisePlayerMod);
    return import('../vendor/exercise-player.js').then(function (mod) {
      root.__GymExercisePlayerMod = mod;
      root.__GymExercisePlayer = mod.ExercisePlayer;
      return mod;
    });
  }

  function el(html) {
    var d = document.createElement('div');
    d.innerHTML = html;
    return d.firstElementChild;
  }

  function mistakeButtons(ex) {
    if (!ex.mistakes || !ex.mistakes.length) return '';
    var h = '<div class="v3d-forms" id="v3dForms"><button type="button" class="chip on" data-v3d="good">Técnica correcta</button>';
    ex.mistakes.forEach(function (m, i) {
      h += '<button type="button" class="chip" data-v3d="mistake" data-i="' + i + '">' + (root.Gym3DMap ? root.Gym3DMap.mistakeLabel(m.label) : m.label) + '</button>';
    });
    return h + '</div>';
  }

  function setPressed() {
    if (!overlay) return;
    overlay.querySelectorAll('[data-v3d="speed"]').forEach(function (b) {
      b.classList.toggle('on', Number(b.dataset.s) === state.speed);
    });
    var play = overlay.querySelector('[data-v3d="play"]');
    if (play) play.textContent = state.playing ? 'Pausa' : 'Reproducir';
    overlay.querySelectorAll('[data-v3d="good"],[data-v3d="mistake"]').forEach(function (b) {
      var on = b.dataset.v3d === 'good' ? !state.mistake : (state.mistake && current && current.mistakes[+b.dataset.i] && current.mistakes[+b.dataset.i].id === state.mistake.id && state.wrong);
      b.classList.toggle('on', !!on);
    });
    var tag = overlay.querySelector('#v3dTag');
    if (tag) {
      if (!state.mistake) tag.textContent = 'Técnica correcta';
      else tag.textContent = (state.wrong ? 'Error común: ' : 'Técnica correcta · ') + (root.Gym3DMap ? root.Gym3DMap.mistakeLabel(state.mistake.label) : state.mistake.label);
    }
  }

  function showStatus(msg, retry) {
    if (!overlay) return;
    var st = overlay.querySelector('#v3dStatus');
    if (!st) return;
    st.hidden = false;
    if (retry) {
      st.innerHTML = '<div class="v3d-msg"></div><button type="button" class="chip" data-v3d="retry">Reintentar</button>';
      st.querySelector('.v3d-msg').textContent = msg;
    } else {
      st.textContent = msg;
    }
    overlay.dataset.ready = '';
  }

  function disposePlayer() {
    if (player) {
      try { player.dispose(); } catch (e) {}
      player = null;
    }
  }

  function close() {
    openSeq++;
    disposePlayer();
    if (overlay) overlay.remove();
    overlay = null;
    current = null;
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('v3d-open');
    releasePrecache();
  }

  function onKey(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
  }

  function applyForm() {
    if (!player) return;
    if (!state.mistake) player.compare(null);
    else player.compare({ id: state.mistake.id, region: state.mistake.region }, state.wrong);
  }

  function withTimeout(promise, ms, onTimeout) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () {
        if (done) return;
        done = true;
        try { if (onTimeout) onTimeout(); } catch (e) {}
        reject(new Error('Tiempo de espera agotado al cargar el modelo 3D'));
      }, ms);
      promise.then(function (v) {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(v);
      }, function (err) {
        if (done) return;
        done = true;
        clearTimeout(t);
        reject(err);
      });
    });
  }

  function bindContext(canvas, seq) {
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      if (seq !== openSeq || !overlay) return;
      try { if (player) player.pause(); } catch (err) {}
      showStatus('Se perdió el contexto 3D. Pulsa Reintentar para reconstruir el visor.', true);
    });
    canvas.addEventListener('webglcontextrestored', function () {
      if (seq !== openSeq || !overlay || !lastOpen.slug) return;
      open(lastOpen.slug, lastOpen.title);
    });
  }

  async function open(slug, title) {
    lastOpen = { slug: slug, title: title || slug };
    close();
    var seq = openSeq;
    holdPrecache();
    state = { speed: 1, playing: true, mistake: null, wrong: false };
    overlay = el('<div class="v3d-bg" id="v3dBg" role="dialog" aria-modal="true" aria-labelledby="v3dTitle">' +
      '<div class="v3d" id="v3dPanel">' +
      '<div class="v3d-head"><div><div class="sub">Modelo 3D · offline</div><h3 id="v3dTitle"></h3></div>' +
      '<button type="button" class="iconbtn" data-v3d="close" aria-label="Cerrar visor 3D">×</button></div>' +
      '<div class="v3d-stage"><canvas id="v3dCanvas"></canvas><div class="v3d-status" id="v3dStatus">Cargando modelo…</div></div>' +
      '<div class="v3d-tag" id="v3dTag">Técnica correcta</div>' +
      '<div class="v3d-controls">' +
      '<button type="button" class="chip" data-v3d="play">Pausa</button>' +
      '<button type="button" class="chip" data-v3d="speed" data-s="0.5">0,5×</button>' +
      '<button type="button" class="chip on" data-v3d="speed" data-s="1">1×</button>' +
      '</div><div id="v3dMistakes"></div>' +
      '<p class="sub v3d-help">Arrastra para girar · pellizca o rueda para acercar</p>' +
      '</div></div>');
    overlay.querySelector('#v3dTitle').textContent = title || slug;
    document.body.appendChild(overlay);
    document.body.classList.add('v3d-open');
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) close();
    });
    overlay.querySelector('#v3dPanel').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-v3d]');
      if (!b) return;
      var a = b.dataset.v3d;
      if (a === 'close') close();
      else if (a === 'retry') open(lastOpen.slug, lastOpen.title);
      else if (a === 'play' && player) {
        state.playing = !state.playing;
        if (state.playing) player.play(); else player.pause();
        setPressed();
      } else if (a === 'speed' && player) {
        state.speed = Number(b.dataset.s);
        player.speed = state.speed;
        setPressed();
      } else if (a === 'good') {
        state.mistake = null; state.wrong = false; applyForm(); setPressed();
      } else if (a === 'mistake' && current) {
        state.mistake = current.mistakes[+b.dataset.i];
        state.wrong = true; applyForm(); setPressed();
      }
    });

    var localPlayer = null;
    try {
      var cat = await withTimeout(catalogReady(), LOAD_MS);
      if (seq !== openSeq || !overlay) return;
      var mod = await withTimeout(playerReady(), LOAD_MS);
      if (seq !== openSeq || !overlay) return;
      current = cat[slug];
      if (!current) throw new Error('Este ejercicio no tiene modelo 3D empaquetado');
      overlay.querySelector('#v3dMistakes').innerHTML = mistakeButtons(current);
      var canvas = overlay.querySelector('#v3dCanvas');
      bindContext(canvas, seq);
      if (!sharedLibrary) sharedLibrary = new mod.Library('./data');
      if (!sharedSkins) sharedSkins = new Map();
      localPlayer = new mod.ExercisePlayer(canvas, {
        data: './data',
        accent: 0xc6f43d,
        background: 0x090b10,
        library: sharedLibrary,
        skins: sharedSkins,
        sharedSkins: true
      });
      localPlayer.speed = 1;
      var ok = await withTimeout(
        localPlayer.load(slug, 'male', current.muscles.map(function (m) { return m.share; })),
        LOAD_MS,
        function () { try { localPlayer.dispose(); } catch (e) {} }
      );
      if (seq !== openSeq || !overlay) {
        try { localPlayer.dispose(); } catch (e) {}
        return;
      }
      if (ok === false) throw new Error('Carga cancelada');
      player = localPlayer;
      localPlayer = null;
      overlay.querySelector('#v3dStatus').hidden = true;
      overlay.dataset.ready = '1';
      setPressed();
    } catch (err) {
      if (localPlayer) {
        try { localPlayer.dispose(); } catch (e) {}
        localPlayer = null;
      }
      if (seq !== openSeq || !overlay) return;
      disposePlayer();
      var msg = (err && err.message) ? String(err.message) : 'No se pudo cargar el modelo 3D.';
      if (/abort|cancel/i.test(msg)) msg = 'No se pudo cargar el modelo 3D.';
      if (/Tiempo de espera/.test(msg)) msg = 'La carga del modelo 3D tardó demasiado.';
      else if (!/no tiene modelo|catálogo|Tiempo/.test(msg)) msg = 'No se pudo cargar el modelo 3D.';
      showStatus(msg, true);
      console.error(err);
    }
  }

  root.Gym3DViewer = {
    open: open,
    close: close,
    get player() { return player; },
    get state() { return state; },
    get library() { return sharedLibrary; },
    get openSeq() { return openSeq; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
