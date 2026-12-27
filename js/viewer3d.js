/* Visor 3D bajo demanda. three.js y el reproductor solo se cargan al pulsar «3D». */
(function (root) {
  'use strict';
  var overlay = null, player = null, current = null, catalog = null, loading = null;
  var state = { speed: 1, playing: true, mistake: null, wrong: false };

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
      });
    }
    return loading;
  }

  function playerReady() {
    if (root.__GymExercisePlayer) return Promise.resolve(root.__GymExercisePlayer);
    return import('../vendor/exercise-player.js').then(function (mod) {
      root.__GymExercisePlayer = mod.ExercisePlayer;
      return mod.ExercisePlayer;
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

  function disposePlayer() {
    if (player) {
      try { player.dispose(); } catch (e) {}
      player = null;
    }
  }

  function close() {
    disposePlayer();
    if (overlay) overlay.remove();
    overlay = null;
    current = null;
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('v3d-open');
  }

  function onKey(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
  }

  function applyForm() {
    if (!player) return;
    if (!state.mistake) player.compare(null);
    else player.compare({ id: state.mistake.id, region: state.mistake.region }, state.wrong);
  }

  async function open(slug, title) {
    close();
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

    try {
      var cat = await catalogReady();
      var ExercisePlayer = await playerReady();
      if (!overlay) return;
      current = cat[slug];
      if (!current) throw new Error('Este ejercicio no tiene modelo 3D empaquetado');
      overlay.querySelector('#v3dMistakes').innerHTML = mistakeButtons(current);
      var canvas = overlay.querySelector('#v3dCanvas');
      player = new ExercisePlayer(canvas, { data: './data', accent: 0xc6f43d, background: 0x090b10 });
      player.speed = 1;
      var ok = await player.load(slug, 'male', current.muscles.map(function (m) { return m.share; }));
      if (!overlay) { disposePlayer(); return; }
      if (ok === false) throw new Error('Carga cancelada');
      overlay.querySelector('#v3dStatus').hidden = true;
      overlay.dataset.ready = '1';
      setPressed();
    } catch (err) {
      if (!overlay) return;
      var st = overlay.querySelector('#v3dStatus');
      if (st) { st.hidden = false; st.textContent = 'No se pudo cargar el modelo 3D.'; }
      console.error(err);
    }
  }

  root.Gym3DViewer = { open: open, close: close, get player() { return player; }, get state() { return state; } };
})(typeof globalThis !== 'undefined' ? globalThis : window);
