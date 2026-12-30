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
  assert.equal(L.APP_VERSION, '1.7.1');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(sw, /entreno-v10/);
  assert.match(sw, /entreno-3d-v1/);
  assert.doesNotMatch(sw, /entreno-v9/);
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

if (failed) {
  console.error(failed + ' tests failed');
  process.exit(1);
}
console.log('unit tests passed');
