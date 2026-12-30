/* Precarga 3D controlada: sesión activa (concurrencia 3), prioridad al visor, reanudable. */
(function (root) {
  'use strict';
  var CONC = 3;
  var queued = [];
  var seen = {};
  var inflight = {};
  var running = 0;
  var holds = 0;
  var allJob = null;
  var progress = { done: 0, total: 0, active: false, label: '' };

  function abs(url) { return new URL(url, location.href).href; }

  function notify() {
    try { root.dispatchEvent(new CustomEvent('gym3d-precache', { detail: snapshot() })); } catch (e) {}
  }

  function snapshot() {
    return { done: progress.done, total: progress.total, active: progress.active, label: progress.label };
  }

  function fetchOne(url) {
    var key = abs(url);
    if (inflight[key]) return inflight[key];
    inflight[key] = fetch(key).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r;
    }).then(function (r) { return r; }, function (err) {
      delete inflight[key];
      throw err;
    }).then(function (r) {
      delete inflight[key];
      return r;
    });
    return inflight[key];
  }

  function pump() {
    if (holds) return;
    while (running < CONC && queued.length) {
      var url = queued.shift();
      running++;
      fetchOne(url).then(function () {}, function () {}).then(function () {
        running--;
        if (progress.active) {
          progress.done = Math.min(progress.total, progress.done + 1);
          notify();
        }
        if (!queued.length && !running && progress.active && progress.done >= progress.total) {
          progress.active = false;
          notify();
        }
        pump();
      });
    }
  }

  function enqueue(urls, opts) {
    opts = opts || {};
    var added = 0;
    (urls || []).forEach(function (url) {
      var key = abs(url);
      if (seen[key] && !opts.retry) return;
      seen[key] = 1;
      if (opts.front) queued.unshift(url);
      else queued.push(url);
      added++;
    });
    if (opts.track) {
      progress.total += added;
      progress.active = progress.total > 0;
      progress.label = opts.label || progress.label;
      notify();
    }
    pump();
    return added;
  }

  function hold() { holds++; }
  function release() { holds = Math.max(0, holds - 1); pump(); }

  function readClipHeader(buf) {
    var view = new DataView(buf);
    if (buf.byteLength < 16 || view.getUint32(0) !== 0x54544631) return null;
    var start = view.getUint32(4, true);
    if (start < 16 || start >= buf.byteLength) return null;
    return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, start - 8)));
  }

  function gearOf(header) {
    var names = [];
    if (!header) return names;
    if (header.prop) names.push(header.prop);
    if (header.stationary) names.push(header.stationary);
    (header.pieces || []).forEach(function (p) { names.push(p[0]); });
    (header.rigid || []).forEach(function (n) { names.push(n); });
    return names;
  }

  function sessionSlugs() {
    var d = root.__gym && root.__gym.draft;
    var slugs = [];
    var seenSlug = {};
    function add(id) {
      var slug = root.Gym3DMap && Gym3DMap.slugFor(id);
      if (slug && !seenSlug[slug]) { seenSlug[slug] = 1; slugs.push(slug); }
    }
    if (!d) return slugs;
    (d.exercises || []).forEach(function (e) { if (!e.skipped) add(e.exercise_id); });
    if (root.GymWarmup) GymWarmup.itemsFor(d.session_type).forEach(function (it) { add(it.id); });
    return slugs;
  }

  function relatedUrls(header) {
    var urls = [];
    if (!header) return urls;
    if (header.rig) {
      urls.push('./data/rigs/' + header.rig + '.json');
      urls.push('./data/rigs/' + header.rig + '.bin');
    }
    gearOf(header).forEach(function (name) {
      urls.push('./data/equipment/' + name + '.json');
      urls.push('./data/equipment/' + name + '.bin');
    });
    return urls;
  }

  function preloadSession() {
    if (!navigator.onLine) return Promise.resolve();
    var slugs = sessionSlugs();
    if (!slugs.length) return Promise.resolve();
    enqueue(['./data/catalog-subset.json', './data/skins/male.jpg'], { front: true });
    var chain = Promise.resolve();
    slugs.forEach(function (slug) {
      chain = chain.then(function () {
        if (holds) return waitIdleHold().then(function () { return loadClip(slug); });
        return loadClip(slug);
      });
    });
    return chain.catch(function () {});
  }

  function waitIdleHold() {
    return new Promise(function (resolve) {
      (function tick() {
        if (!holds) return resolve();
        setTimeout(tick, 120);
      })();
    });
  }

  function loadClip(slug) {
    var url = './data/clips/' + slug + '-male.bin';
    return fetchOne(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      enqueue(relatedUrls(readClipHeader(buf)), { front: false });
    }).catch(function () {});
  }

  function downloadAll() {
    if (allJob) return allJob;
    progress = { done: 0, total: 0, active: true, label: 'Descargando modelos 3D…' };
    notify();
    allJob = fetch('./js/precache-3d.json').then(function (r) { return r.ok ? r.json() : []; }).then(function (list) {
      enqueue(list, { track: true, label: 'Descargando modelos 3D…', retry: true });
      return new Promise(function (resolve) {
        (function tick() {
          if (!progress.active && !queued.length && !running) return resolve(snapshot());
          setTimeout(tick, 200);
        })();
      });
    }).catch(function () {
      progress.active = false;
      notify();
      return snapshot();
    }).then(function (s) { allJob = null; return s; });
    return allJob;
  }

  function resume() {
    if (root.__gym && root.__gym.draft) preloadSession();
  }

  root.Gym3DPrecache = {
    enqueue: enqueue,
    hold: hold,
    release: release,
    preloadSession: preloadSession,
    downloadAll: downloadAll,
    resume: resume,
    progress: snapshot,
    sessionSlugs: sessionSlugs
  };

  root.addEventListener('online', resume);
})(typeof globalThis !== 'undefined' ? globalThis : window);
