import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { console, globalThis: {} };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/exercise-map.js', 'js/warmup.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const logic = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
vm.runInContext(logic, ctx);

const { GymLogic: L, Gym3DMap: M, GymWarmup: W } = ctx;
let failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  ', name); }
  catch (e) { failed++; console.error('FAIL', name, e.message); }
}

function exists(rel) {
  const p = path.join(root, rel);
  assert.ok(fs.existsSync(p), 'missing ' + rel);
  return p;
}

function clipHeader(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.subarray(0, 4).toString(), 'TTF1');
  const start = buf.readUInt32LE(4);
  return JSON.parse(buf.subarray(8, start).toString('utf8'));
}

test('versión y caché', () => {
  assert.equal(L.APP_VERSION, '1.7.3');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(sw, /entreno-v12/);
  assert.match(sw, /entreno-3d-v1/);
  assert.doesNotMatch(sw, /entreno-v11/);
  assert.doesNotMatch(sw, /Promise\.all\(list\.map/);
  assert.match(sw, /cacheFirst3d/);
  assert.match(sw, /sameOrigin/);
  const viewer = fs.readFileSync(path.join(root, 'js/viewer3d.js'), 'utf8');
  assert.match(viewer, /openSeq/);
  assert.match(viewer, /Reintentar/);
  assert.match(viewer, /loading = null/);
  const player = fs.readFileSync(path.join(root, 'vendor/exercise-player.js'), 'utf8');
  assert.match(player, /forceContextLoss/);
});

test('exportación conserva esquema y no incluye el checklist', () => {
  const data = L.defaultData();
  const exp = L.buildExport(data);
  for (const k of ['schema_version', 'exported_at', 'app', 'program', 'settings', 'sessions', 'bilbo_seed_history', 'bilbo_cycles']) {
    assert.ok(k in exp, 'falta ' + k);
  }
  assert.equal(exp.schema_version, 1);
  assert.equal(JSON.stringify(exp).includes('wu_torso_'), false);
  assert.equal(JSON.stringify(exp).includes('gymapp.warmup'), false);
});

test('calentamiento torso y pierna tienen 5 ítems', () => {
  assert.equal(W.itemsFor('torso_a').length, 5);
  assert.equal(W.itemsFor('torso_b').length, 5);
  assert.equal(W.itemsFor('pierna_a').length, 5);
  assert.equal(W.itemsFor('pierna_b').length, 5);
  assert.equal(W.itemsFor('torso_a')[0].rx, '2×6–8/lado');
  assert.equal(W.itemsFor('pierna_a')[0].rx, '2×10–12/pierna');
  assert.notEqual(W.itemsFor('torso_a')[0].id, W.itemsFor('pierna_a')[0].id);
});

test('cada slug 3D tiene clip, rig, skin y equipo', () => {
  const subset = JSON.parse(fs.readFileSync(path.join(root, 'data/catalog-subset.json'), 'utf8'));
  const byId = Object.fromEntries(subset.map(e => [e.id, e]));
  exists('data/skins/male.jpg');
  exists('licenses/talktofit-3d-exercises-LICENSE.txt');
  exists('licenses/gym3d-LICENSE.txt');
  const slugs = [...new Set(Object.values(M.MAP))];
  assert.ok(slugs.length >= 30);
  for (const slug of slugs) {
    assert.ok(byId[slug], 'catalog subset missing ' + slug);
    const clip = exists(`data/clips/${slug}-male.bin`);
    const header = clipHeader(clip);
    assert.match(header.rig, /male$/);
    exists(`data/rigs/${header.rig}.json`);
    exists(`data/rigs/${header.rig}.bin`);
    const gear = [];
    if (header.prop) gear.push(header.prop);
    if (header.stationary) gear.push(header.stationary);
    for (const p of header.pieces || []) gear.push(p[0]);
    for (const n of header.rigid || []) gear.push(n);
    for (const name of gear) {
      exists(`data/equipment/${name}.json`);
      exists(`data/equipment/${name}.bin`);
    }
  }
});

test('ejercicios de rutina y extras sin equivalente fiable no tienen slug', () => {
  for (const id of Object.keys(M.UNMAPPED)) assert.equal(M.slugFor(id), null);
  for (const id of ['torso_a', 'torso_b', 'pierna_a', 'pierna_b']) {
    for (const b of L.SESSIONS[id].blocks) {
      for (const ex of b.ex) {
        if (M.UNMAPPED[ex]) assert.equal(M.slugFor(ex), null);
        else assert.ok(M.slugFor(ex), 'rutina sin mapa ni exclusión: ' + ex);
      }
    }
  }
});

test('no hay modelo femenino ni catálogo completo', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
  const files = walk(path.join(root, 'data'));
  assert.equal(files.some(f => /female/i.test(f)), false);
  assert.equal(fs.existsSync(path.join(root, 'data/catalog.json')), false);
  const clips = files.filter(f => f.includes(`${path.sep}clips${path.sep}`));
  assert.ok(clips.length < 80, 'demasiados clips: ' + clips.length);
  const bytes = files.reduce((n, f) => n + fs.statSync(f).size, 0);
  assert.ok(bytes < 40 * 1024 * 1024, 'subconjunto demasiado grande: ' + bytes);
});

test('la app no carga three.js al arrancar', () => {
  assert.equal(html.includes('vendor/exercise-player.js'), false);
  assert.match(html, /js\/viewer3d.js/);
  assert.match(html, /js\/precache3d.js/);
  assert.match(html, /ensureViewer/);
  assert.match(html, /Descargar todos los modelos 3D/);
});

function synthSet(weight, reps, rir) {
  return { weight_kg: weight, reps, seconds: null, rir, e1rm_kg: 1, note: '' };
}

function synthPiernaB() {
  return {
    schema_version: 1,
    sessions: [
      {
        id: 's_synth_2026-12-10_pierna_b',
        date: '2026-12-10T12:00:00+01:00',
        session_type: 'pierna_b',
        program_version: 1,
        exercises: [{
          exercise_id: 'sentadilla_pausa',
          name: 'Sentadilla con pausa (2 s)',
          sets: [synthSet(65, 7, 2), synthSet(70, 7, 2), synthSet(70, 7, 2), synthSet(70, 8, 1)]
        }]
      },
      {
        id: 's_mxrup0yr2tao2',
        date: '2026-12-17T12:00:00+01:00',
        session_type: 'pierna_b',
        program_version: 2,
        exercises: [{
          exercise_id: 'sentadilla_pausa',
          name: 'Sentadilla con pausa (2 s)',
          sets: [synthSet(90, 6, 2), synthSet(90, 6, 2), synthSet(90, 7, 2), synthSet(85, 7, 2)]
        }]
      }
    ],
    bilbo_seed_history: L.defaultSeed(),
    settings: {}
  };
}

test('sin corrección, sentadilla_pausa del 17/12 sugiere 92,5 kg', () => {
  const data = synthPiernaB();
  const sug = L.suggestFor('sentadilla_pausa', data.sessions, L.computeBilbo(data.bilbo_seed_history, data.sessions));
  assert.equal(sug.weight, 92.5);
});

test('con exclude_from_progression, sentadilla_pausa vuelve a 72,5 kg 3×6', () => {
  const data = synthPiernaB();
  L.applyCorrections(data);
  L.normalizeData(data);
  const marked = data.sessions[1].exercises[0];
  assert.equal(marked.variant, 'sin_pausa');
  assert.equal(marked.exclude_from_progression, true);
  assert.equal(marked.exclude_from_1rm, true);
  assert.equal(L.exerciseIgnored(marked), true);
  assert.equal(L.exclusionNote(marked), 'Sin pausa · no cuenta para la progresión');
  marked.sets.forEach(x => {
    assert.equal(x.e1rm_kg, null);
    assert.equal(x.weight_kg === 90 || x.weight_kg === 85, true);
  });
  assert.equal(JSON.stringify(marked.sets.map(x => x.reps)), JSON.stringify([6, 6, 7, 7]));
  const hist = L.history('sentadilla_pausa', data.sessions);
  assert.equal(hist.length, 1);
  assert.equal(hist[0].session_id, 's_synth_2026-12-10_pierna_b');
  const sug = L.suggestFor('sentadilla_pausa', data.sessions, L.computeBilbo(data.bilbo_seed_history, data.sessions));
  assert.equal(sug.weight, 72.5);
  assert.equal(JSON.stringify(sug.reps), JSON.stringify([6, 6, 6]));
  const vol = L.sessionVolume(data.sessions[1]);
  assert.equal(vol, 90 * 6 + 90 * 6 + 90 * 7 + 85 * 7);
});

test('CORRECTIONS es idempotente y no actúa si falta la sesión', () => {
  const missing = { schema_version: 1, sessions: [], bilbo_seed_history: L.defaultSeed(), settings: {} };
  const beforeMissing = JSON.stringify(missing);
  L.applyCorrections(missing);
  L.applyCorrections(missing);
  assert.equal(JSON.stringify(missing), beforeMissing);

  const data = synthPiernaB();
  L.applyCorrections(data);
  L.normalizeData(data);
  const once = JSON.stringify(data);
  L.applyCorrections(data);
  L.normalizeData(data);
  assert.equal(JSON.stringify(data), once);

  const merged = L.mergeData(
    { schema_version: 1, sessions: [], bilbo_seed_history: L.defaultSeed(), settings: {} },
    synthPiernaB()
  );
  const again = L.mergeData(merged.data, synthPiernaB());
  assert.equal(again.data.sessions.find(s => s.id === 's_mxrup0yr2tao2').exercises[0].exclude_from_progression, true);
  assert.equal(again.data.sessions.find(s => s.id === 's_mxrup0yr2tao2').exercises[0].sets[0].weight_kg, 90);
});

test('exclude_from_progression en una serie no entra en la sugerencia', () => {
  const data = synthPiernaB();
  data.sessions[1].exercises[0].sets[0].exclude_from_progression = true;
  data.sessions[1].id = 's_synth_other';
  const hist = L.history('sentadilla_pausa', data.sessions);
  assert.equal(hist[1].ex.sets.length, 3);
  assert.equal(hist[1].ex.sets[0].weight_kg, 90);
});

function synthPiernaB31() {
  return {
    schema_version: 1,
    sessions: [
      {
        id: 's_synth_2026-12-24_pierna_b',
        date: '2026-12-24T12:00:00+01:00',
        session_type: 'pierna_b',
        program_version: 2,
        exercises: [
          {
            exercise_id: 'sentadilla_pausa',
            name: 'Sentadilla con pausa (2 s)',
            sets: [synthSet(70, 6, 2), synthSet(70, 6, 2), synthSet(70, 6, 2)]
          },
          {
            exercise_id: 'puente_gluteo_una_pierna',
            name: 'Puente de glúteo a una pierna',
            sets: [synthSet(10, 12, 2), synthSet(10, 12, 2), synthSet(10, 12, 2)]
          }
        ]
      },
      {
        id: 's_mybv3gdwjza2q',
        date: '2026-12-31T12:00:00+01:00',
        session_type: 'pierna_b',
        program_version: 2,
        exercises: [
          {
            exercise_id: 'sentadilla_pausa',
            name: 'Sentadilla con pausa (2 s)',
            sets: [synthSet(72.5, 8, 2), synthSet(72.5, 8, 2), synthSet(72.5, 8, 2), synthSet(72.5, 5, 5)]
          },
          {
            exercise_id: 'puente_gluteo_una_pierna',
            name: 'Puente de glúteo a una pierna',
            sets: [synthSet(20, 12, 2), synthSet(20, 12, 2), synthSet(20, 12, 2)]
          }
        ]
      }
    ],
    bilbo_seed_history: L.defaultSeed(),
    settings: {}
  };
}

test('Pierna B 31/12: con corrección de la 4.ª serie, sentadilla_pausa sugiere 75 kg 3×6', () => {
  const raw = synthPiernaB31();
  const sugRaw = L.suggestFor('sentadilla_pausa', raw.sessions, L.computeBilbo(raw.bilbo_seed_history, raw.sessions));
  assert.equal(sugRaw.weight, 72.5);

  const data = synthPiernaB31();
  L.applyCorrections(data);
  L.normalizeData(data);
  const squat = data.sessions[1].exercises[0];
  assert.equal(squat.sets[3].exclude_from_progression, true);
  assert.equal(squat.sets[3].exclude_from_1rm, true);
  assert.equal(squat.sets[3].variant, 'sin_pausa');
  assert.equal(squat.sets[3].weight_kg, 72.5);
  assert.equal(squat.sets[3].reps, 5);
  assert.equal(squat.sets[3].e1rm_kg, null);
  squat.sets.slice(0, 3).forEach(x => {
    assert.equal(!!x.exclude_from_progression, false);
    assert.equal(x.weight_kg, 72.5);
    assert.equal(x.reps, 8);
  });
  assert.equal(L.setExclusionNote(squat.sets[3]), 'Sin pausa · no cuenta para la progresión');
  const hist = L.history('sentadilla_pausa', data.sessions);
  assert.equal(hist[hist.length - 1].ex.sets.length, 3);
  const sug = L.suggestFor('sentadilla_pausa', data.sessions, L.computeBilbo(data.bilbo_seed_history, data.sessions));
  assert.equal(sug.weight, 75);
  assert.equal(JSON.stringify(sug.reps), JSON.stringify([6, 6, 6]));
  const vol = L.sessionVolume(data.sessions[1]);
  assert.equal(vol, 72.5 * 8 + 72.5 * 8 + 72.5 * 8 + 72.5 * 5 + 20 * 12 * 3);
});

test('puente a una pierna corregido a dos piernas no sugiere 21,5 kg', () => {
  const raw = synthPiernaB31();
  const sugRaw = L.suggestFor('puente_gluteo_una_pierna', raw.sessions, L.computeBilbo(raw.bilbo_seed_history, raw.sessions));
  assert.equal(sugRaw.weight, 21.5);

  const data = synthPiernaB31();
  L.applyCorrections(data);
  L.normalizeData(data);
  const bridge = data.sessions[1].exercises[1];
  assert.equal(bridge.variant, 'dos_piernas');
  assert.equal(bridge.exclude_from_progression, true);
  assert.equal(bridge.exclude_from_1rm, true);
  assert.equal(L.exclusionNote(bridge), 'Dos piernas · no cuenta para la progresión');
  bridge.sets.forEach(x => {
    assert.equal(x.weight_kg, 20);
    assert.equal(x.reps, 12);
    assert.equal(x.e1rm_kg, null);
  });
  const hist = L.history('puente_gluteo_una_pierna', data.sessions);
  assert.equal(hist.length, 1);
  assert.equal(hist[0].session_id, 's_synth_2026-12-24_pierna_b');
  const sug = L.suggestFor('puente_gluteo_una_pierna', data.sessions, L.computeBilbo(data.bilbo_seed_history, data.sessions));
  assert.notEqual(sug.weight, 21.5);
  assert.equal(sug.weight, 11.5);
});

test('CORRECTIONS de serie es idempotente y no aplica si match no coincide', () => {
  const data = synthPiernaB31();
  L.applyCorrections(data);
  L.normalizeData(data);
  const once = JSON.stringify(data);
  L.applyCorrections(data);
  L.normalizeData(data);
  assert.equal(JSON.stringify(data), once);

  const mismatch = synthPiernaB31();
  mismatch.sessions[1].exercises[0].sets[3].reps = 4;
  L.applyCorrections(mismatch);
  const fourth = mismatch.sessions[1].exercises[0].sets[3];
  assert.equal(!!fourth.exclude_from_progression, false);
  assert.equal(fourth.reps, 4);
  assert.equal(fourth.weight_kg, 72.5);
  const sug = L.suggestFor('sentadilla_pausa', mismatch.sessions, L.computeBilbo(mismatch.bilbo_seed_history, mismatch.sessions));
  assert.equal(sug.weight, 72.5);

  const missing = { schema_version: 1, sessions: [], bilbo_seed_history: L.defaultSeed(), settings: {} };
  const beforeMissing = JSON.stringify(missing);
  L.applyCorrections(missing);
  assert.equal(JSON.stringify(missing), beforeMissing);
});

test('el stub de import_export y data/corrections.json no están en el repo', () => {
  assert.equal(fs.existsSync(path.join(root, 'tools/import_export.py')), false);
  assert.equal(fs.existsSync(path.join(root, 'tests/test_import_export.py')), false);
  assert.equal(fs.existsSync(path.join(root, 'data/corrections.json')), false);
});

if (failed) {
  console.error(failed + ' tests failed');
  process.exit(1);
}
console.log('unit tests passed');
