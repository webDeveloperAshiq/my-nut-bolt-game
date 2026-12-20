/* My Nut Bolt Game — আসল 3D নাট-বোল্ট সাজানোর খেলা (অ্যাড ছাড়া) */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const CAP = 4;
const PALETTE = ['#e8262b', '#1f63f2', '#2fbf3a', '#ffbe0f', '#9437d6', '#ff7310', '#ff5fa6', '#9aa4b0', '#14c3ea', '#f4f2ec'];
const HIDDEN_COLOR = '#3e302a';

/* ---------- ক্যানভাস (৩ স্তর: পেছনের দৃশ্য, 3D, বাটন) ---------- */
const bgCv = document.getElementById('bg'), glCv = document.getElementById('gl'), uiCv = document.getElementById('ui');
const bctx = bgCv.getContext('2d'), ctx = uiCv.getContext('2d');
let W = 0, H = 0, DPR = 1;

/* ---------- ছোট সাহায্যকারী ---------- */
const bnDigits = '০১২৩৪৫৬৭৮৯';
const bn = n => String(n).replace(/\d/g, d => bnDigits[d]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shade(h, f) { const [r, g, b] = hexToRgb(h); const m = f > 0 ? (c => Math.round(c + (255 - c) * f)) : (c => Math.round(c * (1 + f))); return `rgb(${m(r)},${m(g)},${m(b)})`; }
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
};

/* ---------- শব্দ ---------- */
let AC = null, soundOn = store.get('bp_sound', true);
function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function tone(f, dur, type = 'triangle', vol = .18, f2 = null, delay = 0) {
  if (!soundOn) return; const a = audio(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const SFX = {
  lift() { tone(480, .1, 'triangle', .14, 760); },
  drop() { tone(620, .08, 'triangle', .12, 400); },
  land(i) { tone(820 + i * 90, .08, 'sine', .16, 1050 + i * 90); tone(2400, .03, 'square', .025); },
  bad() { tone(170, .14, 'square', .06, 120); },
  complete() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .16, 'sine', .15, null, i * .07)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .22, 'triangle', .16, null, i * .11)); tone(1568, .5, 'sine', .1, null, .6); },
  click() { tone(900, .04, 'sine', .1); }
};

/* ---------- লেভেল ও সমাধানকারী ---------- */
function levelConfig(L) {
  let colors;
  if (L === 1) colors = 2; else if (L <= 3) colors = 3; else colors = Math.min(10, 3 + Math.floor((L - 2) / 4));
  return { colors, empty: 2, mask: L >= 12 && L % 5 === 0 };
}
function isComplete(b) { return b.length === CAP && b.every(n => n.c === b[0].c); }
function isSolvedArr(s) { return s.every(b => b.length === 0 || (b.length === CAP && b.every(c => c === b[0]))); }
function solve(start, limit = 120000) {
  const s = start.map(b => b.slice()); const seen = new Set(); let nodes = 0; const path = [];
  const key = st => st.map(b => b.join('')).sort().join('|');
  function moves(st) {
    const out = []; let firstEmpty = -1;
    for (let j = 0; j < st.length; j++) if (st[j].length === 0) { firstEmpty = j; break; }
    for (let i = 0; i < st.length; i++) {
      const a = st[i]; if (!a.length) continue; const top = a[a.length - 1];
      if (a.length === CAP && a.every(c => c === top)) continue;
      let run = 1; while (run < a.length && a[a.length - 1 - run] === top) run++;
      for (let j = 0; j < st.length; j++) {
        if (i === j) continue; const b = st[j]; if (b.length === CAP) continue;
        if (b.length === 0) { if (j !== firstEmpty || run === a.length) continue; }
        else if (b[b.length - 1] !== top) continue;
        const m = Math.min(run, CAP - b.length);
        const score = (b.length ? 10 : 0) + (m === run ? 5 : 0) + (b.length + m === CAP && b.length && b.every(c => c === top) ? 20 : 0);
        out.push([i, j, m, score]);
      }
    }
    out.sort((x, y) => y[3] - x[3]); return out;
  }
  function dfs(st) {
    if (isSolvedArr(st)) return true; if (++nodes > limit) return false;
    const k = key(st); if (seen.has(k)) return false; seen.add(k);
    for (const [i, j, m] of moves(st)) {
      const moved = st[i].splice(st[i].length - m, m); st[j].push(...moved); path.push([i, j]);
      if (dfs(st)) return true;
      path.pop(); st[j].splice(st[j].length - m, m); st[i].push(...moved);
      if (nodes > limit) return false;
    }
    return false;
  }
  return dfs(s) ? path : null;
}
function generateLevel(L) {
  const cfg = levelConfig(L); const rnd = mulberry32(L * 7919 + 13);
  for (let attempt = 0; attempt < 60; attempt++) {
    const nuts = []; for (let c = 0; c < cfg.colors; c++) for (let k = 0; k < CAP; k++) nuts.push(c);
    for (let i = nuts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [nuts[i], nuts[j]] = [nuts[j], nuts[i]]; }
    const arr = []; for (let b = 0; b < cfg.colors; b++) arr.push(nuts.slice(b * CAP, b * CAP + CAP));
    for (let e = 0; e < cfg.empty; e++) arr.push([]);
    if (arr.some(b => b.length === CAP && b.every(c => c === b[0]))) continue;
    const sol = solve(arr, 80000);
    if (!sol || sol.length < Math.min(3, cfg.colors + 1)) continue;
    return { arr, cfg };
  }
  const arr = []; for (let c = 0; c < cfg.colors; c++) arr.push([c, c, c, (c + 1) % cfg.colors]); arr.push([], []);
  return { arr, cfg };
}

/* ---------- খেলার অবস্থা ---------- */
let nutId = 1;
const G = {
  level: store.get('bp_level', 1), bolts: [], history: [], extraUsed: false, sel: -1, selT: 0,
  anims: [], particles: [], won: false, winT: 0, hint: null, msg: null, msgT: 0,
  completeT: {}, shakeT: {}, moves: 0, mask: false
};
function runLen(b) { if (!b.length) return 0; const top = b[b.length - 1].c; let r = 1; while (r < b.length && b[b.length - 1 - r].c === top) r++; return r; }
function canMove(s, t) {
  const a = G.bolts[s], b = G.bolts[t];
  if (!a || !b || !a.length || s === t || b.length >= CAP || isComplete(a)) return false;
  return !b.length || b[b.length - 1].c === a[a.length - 1].c;
}
function anyMove() { for (let i = 0; i < G.bolts.length; i++) for (let j = 0; j < G.bolts.length; j++) if (canMove(i, j)) { const a = G.bolts[i]; if (!(G.bolts[j].length === 0 && runLen(a) === a.length)) return true; } return false; }
const trueState = () => G.bolts.map(b => b.map(n => n.c));

/* ================= 3D দৃশ্য ================= */
const renderer = new THREE.WebGLRenderer({ canvas: glCv, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const TILT = THREE.MathUtils.degToRad(27);
camera.position.set(0, Math.sin(TILT) * 60, Math.cos(TILT) * 60);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xdfeaff, 0x2a3360, 0.45));
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.position.set(-8, 22, 14); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
scene.add(sun); scene.add(sun.target);
const rim = new THREE.DirectionalLight(0x9fc4ff, 0.6); rim.position.set(10, 6, -10); scene.add(rim);

/* মাপ (3D একক) */
const R = 1.0;             // নাটের ব্যাসার্ধ
const NUT_H = 0.6;         // নাটের উচ্চতা
const PITCH = NUT_H + 0.035;
const ROD_R = 0.3;
const BASE_H = 0.32;
const ROD_H = CAP * PITCH + 0.95;
const COL_W = 2.75;
const LIFT_Y = BASE_H + ROD_H + 0.75; // বোল্টের উপরে তোলা নাটের উচ্চতা
const ROW_H = LIFT_Y + NUT_H + 1.35;

/* জ্যামিতি */
function makeNutGeo() {
  const shape = new THREE.Shape();
  const rr = R - 0.07;
  for (let a = 0; a < 6; a++) { const an = a * Math.PI / 3; const x = rr * Math.cos(an), y = rr * Math.sin(an); a ? shape.lineTo(x, y) : shape.moveTo(x, y); }
  shape.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, ROD_R + 0.06, 0, Math.PI * 2, true); shape.holes.push(hole);
  const bev = 0.075;
  const g = new THREE.ExtrudeGeometry(shape, { depth: NUT_H - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: 0.07, bevelSegments: 4, curveSegments: 28 });
  g.rotateX(-Math.PI / 2); g.translate(0, bev, 0);
  g.computeVertexNormals();
  return g;
}
const NUT_GEO = makeNutGeo();
const nutMats = PALETTE.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }));
const glowMats = PALETTE.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, emissive: c, emissiveIntensity: 0.4 }));
const haloTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,250,210,1)'); g.addColorStop(0.35, 'rgba(255,235,140,.55)'); g.addColorStop(1, 'rgba(255,220,100,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const RING_GEO = new THREE.TorusGeometry(1.22, 0.075, 12, 64); RING_GEO.rotateX(Math.PI / 2);
const hiddenMat = new THREE.MeshPhysicalMaterial({ color: HIDDEN_COLOR, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 });

const qTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.font = 'bold 110px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = 'rgba(0,0,0,.35)'; x.strokeText('?', 64, 70); x.fillStyle = '#fff'; x.fillText('?', 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const qMat = new THREE.SpriteMaterial({ map: qTex, depthTest: true, transparent: true });

function makeThreadGeo() {
  const turns = (ROD_H - 0.25) / 0.17, pts = [];
  const steps = Math.round(turns * 24);
  for (let i = 0; i <= steps; i++) { const t = i / steps, a = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * ROD_R, BASE_H + 0.05 + t * (ROD_H - 0.3), Math.sin(a) * ROD_R)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, 0.045, 6, false);
}
const ROD_GEO = new THREE.CylinderGeometry(ROD_R - 0.02, ROD_R - 0.02, ROD_H, 28); ROD_GEO.translate(0, BASE_H + ROD_H / 2, 0);
const ROD_TOP_GEO = new THREE.SphereGeometry(ROD_R - 0.02, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); ROD_TOP_GEO.translate(0, BASE_H + ROD_H, 0);
const THREAD_GEO = makeThreadGeo();
const BASE_GEO = (() => {
  const p = [new THREE.Vector2(0, 0), new THREE.Vector2(1.08, 0), new THREE.Vector2(1.16, 0.06), new THREE.Vector2(1.18, BASE_H * .55),
  new THREE.Vector2(1.14, BASE_H - 0.03), new THREE.Vector2(1.08, BASE_H), new THREE.Vector2(0, BASE_H)];
  return new THREE.LatheGeometry(p, 48);
})();
const CAP_GEO = new THREE.SphereGeometry(0.42, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
const rodMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.22, metalness: 0.35 });
const threadMat = new THREE.MeshStandardMaterial({ color: 0xd9dee4, roughness: 0.3, metalness: 0.4 });
const baseMat = new THREE.MeshPhysicalMaterial({ color: 0xb9d3ef, roughness: 0.3, clearcoat: 0.6 });
const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.3 });

const boltGroups = [];   // প্রতিটি বোল্টের 3D গ্রুপ
const nutMeshes = new Map(); // nut.id -> mesh
const world = new THREE.Group(); scene.add(world);

function makeBoltGroup() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(BASE_GEO, baseMat); base.receiveShadow = true; base.castShadow = true; g.add(base);
  const rod = new THREE.Mesh(ROD_GEO, rodMat); rod.castShadow = true; rod.receiveShadow = true; g.add(rod);
  const top = new THREE.Mesh(ROD_TOP_GEO, rodMat); g.add(top);
  const th = new THREE.Mesh(THREAD_GEO, threadMat); th.castShadow = true; g.add(th);
  const cap = new THREE.Mesh(CAP_GEO, capMat); cap.visible = false; cap.castShadow = true; g.add(cap);
  const glow = new THREE.PointLight(0xffe38a, 0, 4.5); glow.position.set(0, BASE_H + CAP * PITCH * .6, 1.4); g.add(glow);
  const ring = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.y = BASE_H + 0.02; ring.visible = false; g.add(ring);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  halo.scale.set(3.2, 3.2, 1); halo.visible = false; halo.renderOrder = -1; g.add(halo);
  g.userData = { cap, glow, ring, halo };
  return g;
}
function nutMesh(n) {
  let m = nutMeshes.get(n.id);
  if (!m) {
    m = new THREE.Mesh(NUT_GEO, n.hidden ? hiddenMat : nutMats[n.c]);
    m.castShadow = true; m.receiveShadow = true;
    const q = new THREE.Sprite(qMat); q.scale.set(0.78, 0.78, 1); q.position.set(0, NUT_H * 0.5, R * 1.05); q.visible = !!n.hidden; m.add(q);
    m.userData.q = q; m.rotation.y = 0;
    world.add(m); nutMeshes.set(n.id, m);
  }
  return m;
}
function syncNutLook(n) {
  const m = nutMesh(n);
  m.material = n.hidden ? hiddenMat : nutMats[n.c];
  m.userData.q.visible = !!n.hidden;
}
function clearScene() {
  for (const m of nutMeshes.values()) world.remove(m);
  nutMeshes.clear();
  for (const g of boltGroups) world.remove(g);
  boltGroups.length = 0;
}

/* ---------- বিন্যাস ---------- */
const UI = { top: 100, bottom: 140 };
const boltPos = []; // {x,y} 3D
let pxPerUnit = 40;
function relayout() {
  const n = G.bolts.length;
  let perRow = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n === 9 ? 3 : n <= 12 ? 4 : 5;
  const rows = Math.ceil(n / perRow);
  boltPos.length = 0;
  for (let r = 0; r < rows; r++) {
    const cnt = Math.min(perRow, n - r * perRow);
    for (let k = 0; k < cnt; k++) boltPos.push({ x: (k - (cnt - 1) / 2) * COL_W, y: ((rows - 1) / 2 - r) * ROW_H - LIFT_Y * .45 });
  }
  while (boltGroups.length < n) { const g = makeBoltGroup(); world.add(g); boltGroups.push(g); }
  while (boltGroups.length > n) world.remove(boltGroups.pop());
  boltGroups.forEach((g, i) => g.position.set(boltPos[i].x, boltPos[i].y, 0));
  fitCamera(perRow, rows);
}
function fitCamera(perRow, rows) {
  UI.top = 96; UI.bottom = Math.max(132, H * 0.16);
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const v = new THREE.Vector3();
  for (const p of boltPos) for (const [dx, dy, dz] of [[-1.45, 0, 1.45], [1.45, 0, 1.45], [-1.45, 0, -1.45], [1.45, LIFT_Y + NUT_H + 0.6, 0], [-1.45, LIFT_Y + NUT_H + 0.6, 0]]) {
    v.set(p.x + dx, p.y + dy, dz).applyMatrix4(inv);
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
  }
  const cw = maxX - minX, ch = maxY - minY;
  const availH = H - UI.top - UI.bottom;
  pxPerUnit = Math.min(W * 0.96 / cw, availH / ch, 105);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const mid = (UI.top + (H - UI.bottom)) / 2;
  camera.left = cx - (W / 2) / pxPerUnit; camera.right = cx + (W / 2) / pxPerUnit;
  camera.top = cy + mid / pxPerUnit; camera.bottom = camera.top - H / pxPerUnit;
  camera.updateProjectionMatrix();
  // ছায়ার এলাকা দৃশ্যের মাপে
  const span = Math.max(cw, ch) * 0.75 + 4;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 80 });
  sun.shadow.camera.updateProjectionMatrix();
}
const _v = new THREE.Vector3();
function toScreen(x, y, z = 0) { _v.set(x, y, z).project(camera); return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H }; }
const slotY = k => BASE_H + k * PITCH;   // নাটের তলার উচ্চতা (বোল্টের সাপেক্ষে)
function boltScreen(i) {
  const p = boltPos[i];
  const base = toScreen(p.x, p.y, 1.4), top = toScreen(p.x, p.y + LIFT_Y + NUT_H, 0), mid = toScreen(p.x, p.y + ROD_H * .5, 0);
  return { x: base.x, bottom: base.y, top: top.y, mid: mid.y, halfW: COL_W * pxPerUnit * 0.5 };
}
function boltHit(x, y) {
  for (let i = 0; i < boltPos.length; i++) { const b = boltScreen(i); if (Math.abs(x - b.x) < b.halfW && y > b.top - 20 && y < b.bottom + 22) return i; }
  return -1;
}

/* ---------- লেভেল শুরু ---------- */
function startLevel(L) {
  G.level = L; store.set('bp_level', L);
  const { arr, cfg } = generateLevel(L);
  G.mask = cfg.mask;
  clearScene();
  G.bolts = arr.map(b => b.map((c, k) => ({ c, id: nutId++, hidden: cfg.mask && k < b.length - 1, rev: 0 })));
  G.history = []; G.extraUsed = false; G.sel = -1; G.anims = []; G.particles = [];
  G.won = false; G.hint = null; G.msg = null; G.completeT = {}; G.shakeT = {}; G.moves = 0;
  relayout();
  G.bolts.forEach(b => b.forEach(n => syncNutLook(n)));
  if (L <= 2) setTimeout(autoHint, 700);
}
function snapshot() { return { bolts: G.bolts.map(b => b.map(n => ({ c: n.c, id: n.id, hidden: n.hidden }))), extraUsed: G.extraUsed }; }
function restore(s) {
  G.bolts = s.bolts.map(b => b.map(n => ({ ...n, rev: 0 }))); G.extraUsed = s.extraUsed;
  G.anims = []; G.sel = -1; G.hint = null; relayout();
  G.bolts.forEach(b => b.forEach(n => syncNutLook(n)));
  const t = performance.now(), c = {}; G.bolts.forEach((b, i) => { if (isComplete(b)) c[i] = G.completeT[i] || t - 2000; }); G.completeT = c;
}

/* ---------- চাল ---------- */
function doMove(s, t) {
  G.history.push(snapshot());
  const a = G.bolts[s], b = G.bolts[t];
  const m = Math.min(runLen(a), CAP - b.length);
  const moved = a.splice(a.length - m, m).reverse();
  const now = performance.now(); const wasLifted = G.sel === s;
  moved.forEach((nut, idx) => {
    const fromK = a.length + (m - 1 - idx), toK = b.length + idx;
    nut.hidden = false; syncNutLook(nut); b.push(nut);
    G.anims.push({ nut, s, t, fromK, toK, t0: now + idx * 120, dur: 560, lifted: wasLifted && idx === 0, landed: false, idx, trail: [] });
  });
  if (a.length && a[a.length - 1].hidden) { const n = a[a.length - 1]; n.hidden = false; n.rev = 1; syncNutLook(n); }
  G.sel = -1; G.hint = null; G.msg = null; G.moves++;
  delete G.completeT[s];
}
// 3D পথ: খুলে ওঠা → বাঁকা পথে ওড়া → প্যাঁচ খেয়ে বসা
function animState(an, now) {
  const k = clamp((now - an.t0) / an.dur, 0, 1);
  const sp = boltPos[an.s], tp = boltPos[an.t];
  const sy0 = sp.y + slotY(an.fromK), ly0 = sp.y + LIFT_Y, ly1 = tp.y + LIFT_Y, ty = tp.y + slotY(an.toK);
  const k1 = an.lifted ? 0 : .22, k2 = .66;
  if (k < k1) { const u = easeOut(k / k1); return { x: sp.x, y: lerp(sy0, ly0, u), z: 0, rot: -u * Math.PI * 1.2, k }; }
  if (k < k2) {
    const u = easeInOut((k - k1) / (k2 - k1)); const peak = Math.max(ly0, ly1) + 1.4;
    return { x: lerp(sp.x, tp.x, u), y: (1 - u) * (1 - u) * ly0 + 2 * (1 - u) * u * peak + u * u * ly1, z: Math.sin(u * Math.PI) * 1.2, rot: 0, tilt: Math.sin(u * Math.PI) * 0.35 * Math.sign(tp.x - sp.x || 1), k };
  }
  const u = (k - k2) / (1 - k2); const e = u < .85 ? easeInOut(u / .85) : 1 + Math.sin((u - .85) / .15 * Math.PI) * 0.04;
  return { x: tp.x, y: lerp(ly1, ty, e), z: 0, rot: u * Math.PI * 2.2, k };
}
function stepAnims(now) {
  for (const an of G.anims) {
    if (now < an.t0 || an.landed) continue;
    const st = animState(an, now);
    if (st.k >= 1) { an.landed = true; SFX.land(an.idx); }
  }
  if (G.anims.length && G.anims.every(a => a.landed)) { const t = G.anims[0].t; G.anims = []; afterLanding(t); }
}
function afterLanding(t) {
  const b = G.bolts[t];
  if (isComplete(b) && !G.completeT[t]) {
    G.completeT[t] = performance.now(); SFX.complete();
    const p = toScreen(boltPos[t].x, boltPos[t].y + slotY(CAP), 0); confetti(p.x, p.y, 34, .8);
  }
  if (G.bolts.every(b => b.length === 0 || isComplete(b))) {
    G.won = true; G.winT = performance.now() + 750; store.set('bp_level', G.level + 1);
    setTimeout(() => { SFX.win(); confetti(W * .25, H * .45, 60, 1.3); confetti(W * .75, H * .45, 60, 1.3); }, 550);
    return;
  }
  if (!anyMove()) showMsg(G.extraUsed ? 'আর চাল নেই! ↶ চাপো বা আবার শুরু করো' : 'আটকে গেছ! নিচের ＋ চেপে নতুন বোল্ট নাও');
  else if (G.level <= 2) setTimeout(autoHint, 350);
}
function showMsg(text) { G.msg = text; G.msgT = performance.now(); }
function undo() { if (G.anims.length || !G.history.length || G.won) return SFX.bad(); restore(G.history.pop()); SFX.click(); }
function restart() { if (G.anims.length) return; startLevel(G.level); SFX.click(); }
function addBolt() {
  if (G.extraUsed || G.won || G.anims.length) return SFX.bad();
  G.history.push(snapshot()); G.bolts.push([]); G.extraUsed = true; G.msg = null; relayout(); SFX.complete();
}
function hint() {
  if (G.anims.length || G.won) return;
  const sol = solve(trueState(), 150000);
  if (!sol) { showMsg(G.extraUsed ? 'এভাবে হবে না, ↶ চেপে পেছাও' : 'এখন ＋ চেপে একটা নতুন বোল্ট নাও'); SFX.bad(); return; }
  if (!sol.length) return;
  G.hint = { s: sol[0][0], t: sol[0][1], t0: performance.now() }; G.sel = -1; SFX.click();
}
function autoHint() { if (G.level <= 2 && !G.won && !G.anims.length && G.sel < 0) { const sol = solve(trueState(), 20000); if (sol && sol.length) G.hint = { s: sol[0][0], t: sol[0][1], t0: performance.now(), auto: true }; } }

/* ---------- প্রতি ফ্রেমে 3D অবস্থান ঠিক করা ---------- */
function update3D(now, dt) {
  const animByNut = new Map(G.anims.map(a => [a.nut, a]));
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
  const H_ = G.anims.length ? null : G.hint;
  const srcGlow = G.sel >= 0 ? G.sel : (H_ ? H_.s : -1);
  for (let i = 0; i < G.bolts.length; i++) {
    const p = boltPos[i], g = boltGroups[i]; if (!p || !g) continue;
    let sx = 0; const sh = G.shakeT[i]; if (sh && now - sh < 320) sx = Math.sin((now - sh) / 22) * 0.18 * (1 - (now - sh) / 320);
    g.position.x = p.x + sx;
    const b = G.bolts[i];
    const ct = G.completeT[i];
    const cap = g.userData.cap, glow = g.userData.glow;
    if (ct !== undefined && b.length) {
      const ck = easeOut(clamp((now - ct) / 350, 0, 1));
      cap.visible = true; cap.position.set(0, slotY(b.length) + (1 - ck) * 1.2 - 0.02, 0);
      const gk = clamp((now - ct) / 300, 0, 1); glow.intensity = (2.2 + Math.sin(now * .004) * .6) * gk;
    } else { cap.visible = false; glow.intensity = 0; }
    // লক্ষ্য বোল্টে আলোর রিং ও আভা
    const ring = g.userData.ring, halo = g.userData.halo;
    const isTarget = !G.anims.length && !G.won && ((H_ && H_.t === i && G.sel < 0) || (G.sel >= 0 && G.sel !== i && canMove(G.sel, i)));
    const strong = (H_ && H_.t === i) || (G.sel >= 0 && H_ && H_.t === i);
    if (isTarget) {
      ring.visible = true; ring.material.opacity = (strong ? 0.55 : 0.35) + pulse * 0.45; ring.scale.setScalar(1 + pulse * 0.06);
      halo.visible = true; halo.position.set(0, slotY(b.length) + NUT_H * 0.5, 0.3);
      halo.material.opacity = (strong ? 0.35 : 0.18) + pulse * 0.35; halo.scale.setScalar(2.6 + pulse * 0.5);
    } else if (i === srcGlow && b.length && !G.anims.length && !G.won) {
      ring.visible = false; halo.visible = true;
      const ty = i === G.sel ? LIFT_Y * easeOut(G.selT) + slotY(b.length - 1) * (1 - easeOut(G.selT)) : slotY(b.length - 1) + 0.25 + pulse * 0.12;
      halo.position.set(0, ty + NUT_H * 0.5, 0.3); halo.material.opacity = 0.25 + pulse * 0.3; halo.scale.setScalar(3 + pulse * 0.6);
    } else { ring.visible = false; halo.visible = false; }
    for (let k = 0; k < b.length; k++) {
      const n = b[k]; const m = nutMesh(n);
      const an = animByNut.get(n);
      if (an) {
        if (now < an.t0) { m.position.set(p.x, p.y + slotY(an.fromK), 0); m.rotation.set(0, m.rotation.y, 0); continue; }
        const st = animState(an, now);
        m.position.set(st.x, st.y, st.z); m.rotation.set(0, st.rot, st.tilt ? -st.tilt : 0);
        continue;
      }
      const isTop = k === b.length - 1;
      let y = p.y + slotY(k), rot = 0, sc = 1;
      const lit = isTop && i === srcGlow && !G.anims.length && !G.won && !n.hidden;
      if (i === G.sel && isTop) {
        const u = easeOut(G.selT); y = lerp(y, p.y + LIFT_Y, u) + Math.sin(now * .006) * 0.06 * u; rot = -u * Math.PI * 1.2;
        sc = 1 + Math.sin(Math.min(1, G.selT) * Math.PI) * 0.14 + 0.05 * u;   // তোলার সময় পপ
      } else if (lit) {
        y += 0.18 + pulse * 0.14; sc = 1.05 + pulse * 0.07;                   // সাহায্য: লাফিয়ে জ্বলবে
      }
      m.position.set(p.x + sx, y, 0); m.rotation.set(0, rot, 0);
      if (lit) { m.material = glowMats[n.c]; glowMats[n.c].emissiveIntensity = 0.12 + pulse * 0.3; }
      else if (!n.hidden) m.material = nutMats[n.c];
      if (n.rev > 0) { n.rev = Math.max(0, n.rev - .03 * dt); sc *= 1 + Math.sin(n.rev * Math.PI) * 0.12; }
      m.scale.setScalar(sc);
    }
  }
}

/* ---------- পেছনের দৃশ্য ---------- */
let BG = null; const stars = [];
function buildBG() {
  BG = document.createElement('canvas'); BG.width = W * DPR; BG.height = H * DPR;
  const b = BG.getContext('2d'); b.setTransform(DPR, 0, 0, DPR, 0, 0);
  const g = b.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#071240'); g.addColorStop(.45, '#13368a'); g.addColorStop(.8, '#3a7cc8'); g.addColorStop(1, '#5aa0dc');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  const r = mulberry32(42); stars.length = 0;
  for (let i = 0; i < 110; i++) stars.push({ x: r() * W, y: r() * H * .62, s: r() * 1.6 + .4, p: r() * 6.28 });
  const mr = Math.min(W, H) * .045;
  b.save(); b.shadowColor = 'rgba(255,250,220,.8)'; b.shadowBlur = 30; b.fillStyle = '#fff8dc'; b.beginPath(); b.arc(W * .82, H * .1, mr, 0, 7); b.fill(); b.restore();
  b.fillStyle = '#10307f'; b.beginPath(); b.arc(W * .82 + mr * .45, H * .1 - mr * .28, mr * .88, 0, 7); b.fill();
  [[.78, '#3d78b8', .06], [.84, '#2b5d98', .08], [.9, '#1c4278', .05]].forEach(([base, col, amp], li) => {
    b.fillStyle = col; b.beginPath(); b.moveTo(0, H);
    for (let x = 0; x <= W; x += W / 14) b.lineTo(x, H * base - Math.abs(Math.sin(x * .011 + li * 2.1)) * H * amp - r() * H * .015);
    b.lineTo(W, H); b.fill();
  });
  b.fillStyle = '#0f2a52';
  for (let i = 0; i < 26; i++) {
    const x = r() * W, h = H * (.04 + r() * .06), base = H * (.93 + r() * .05), w = h * .42;
    b.fillRect(x - 1.5, base - h * .15, 3, h * .2);
    for (let k = 0; k < 3; k++) { const yy = base - h * .15 - k * h * .27; b.beginPath(); b.moveTo(x - w * (1 - k * .22), yy); b.lineTo(x, yy - h * .45); b.lineTo(x + w * (1 - k * .22), yy); b.fill(); }
  }
  b.fillStyle = '#0b2142'; b.fillRect(0, H * .975, W, H * .03);
}
let shoot = { t: -1 };
function drawBG(t) {
  bctx.drawImage(BG, 0, 0, W, H);
  for (const s of stars) { bctx.globalAlpha = .45 + .55 * Math.abs(Math.sin(t * .0012 + s.p)); bctx.fillStyle = '#fff'; bctx.fillRect(s.x, s.y, s.s, s.s); }
  bctx.globalAlpha = 1;
  if (shoot.t < 0 && Math.random() < .004) shoot = { t, x: Math.random() * W * .6 + W * .3, y: Math.random() * H * .2 };
  if (shoot.t >= 0) {
    const k = (t - shoot.t) / 900; if (k > 1) shoot.t = -1; else {
      const x = shoot.x - k * W * .35, y = shoot.y + k * W * .18; const gr = bctx.createLinearGradient(x, y, x + 60, y - 31);
      gr.addColorStop(0, 'rgba(255,255,255,' + (1 - k) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      bctx.strokeStyle = gr; bctx.lineWidth = 2; bctx.beginPath(); bctx.moveTo(x, y); bctx.lineTo(x + 60, y - 31); bctx.stroke();
    }
  }
}

/* ---------- কনফেটি ---------- */
function confetti(x, y, n = 40, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - .5) * 2.2 * spread, v = 4 + Math.random() * 6;
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4, c: PALETTE[Math.floor(Math.random() * 9)], s: 4 + Math.random() * 5, life: 1, star: Math.random() < .25 });
  }
}
function stepParticles(dt) {
  for (const p of G.particles) { p.vy += .22 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .985; p.r += p.vr * dt; p.life -= .008 * dt; }
  G.particles = G.particles.filter(p => p.life > 0 && p.y < H + 30);
}
function drawStar(x, y, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
function drawParticles() {
  for (const p of G.particles) {
    ctx.save(); ctx.globalAlpha = clamp(p.life * 1.5, 0, 1); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    if (p.star) drawStar(0, 0, p.s, '#ffe14d'); else { ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); }
    ctx.restore();
  }
}

/* ---------- বাটন ও লেখা ---------- */
function buttons() {
  const r = Math.min(38, W * .095), y = H - UI.bottom / 2 - 6, gap = Math.min(W * .27, 130), ty = 52;
  return [
    { id: 'undo', x: W / 2 - gap, y, r, label: 'পেছাও', on: () => undo(), off: !G.history.length },
    { id: 'hint', x: W / 2, y, r, label: 'সাহায্য', on: () => hint() },
    { id: 'add', x: W / 2 + gap, y, r, label: 'বোল্ট', on: () => addBolt(), off: G.extraUsed },
    { id: 'sound', x: 34, y: ty, r: 22, on: () => { soundOn = !soundOn; store.set('bp_sound', soundOn); SFX.click(); } },
    { id: 'restart', x: W - 34, y: ty, r: 22, on: () => restart() },
  ];
}
function drawIcon(id, x, y, r, col) {
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = r * .16; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (id === 'undo') { ctx.beginPath(); ctx.arc(x + r * .05, y + r * .08, r * .42, Math.PI * 1.1, Math.PI * 2.35); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - r * .55, y - r * .32); ctx.lineTo(x - r * .36, y + r * .06); ctx.lineTo(x - r * .02, y - r * .2); ctx.stroke(); }
  if (id === 'restart') { ctx.beginPath(); ctx.arc(x, y, r * .42, -Math.PI * .35, Math.PI * 1.45); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + r * .18, y - r * .62); ctx.lineTo(x + r * .36, y - r * .3); ctx.lineTo(x + r * .02, y - r * .18); ctx.stroke(); }
  if (id === 'hint') { ctx.beginPath(); ctx.arc(x, y - r * .12, r * .34, Math.PI * .8, Math.PI * 2.2); ctx.lineTo(x + r * .16, y + r * .3); ctx.lineTo(x - r * .16, y + r * .3); ctx.closePath(); ctx.fill(); ctx.fillRect(x - r * .16, y + r * .36, r * .32, r * .1); ctx.fillRect(x - r * .12, y + r * .5, r * .24, r * .08); }
  if (id === 'add') { ctx.beginPath(); ctx.moveTo(x - r * .4, y); ctx.lineTo(x + r * .4, y); ctx.moveTo(x, y - r * .4); ctx.lineTo(x, y + r * .4); ctx.stroke(); }
  if (id === 'sound') {
    ctx.beginPath(); ctx.moveTo(x - r * .5, y - r * .18); ctx.lineTo(x - r * .22, y - r * .18); ctx.lineTo(x + r * .08, y - r * .45); ctx.lineTo(x + r * .08, y + r * .45); ctx.lineTo(x - r * .22, y + r * .18); ctx.lineTo(x - r * .5, y + r * .18); ctx.closePath(); ctx.fill();
    if (soundOn) { ctx.beginPath(); ctx.arc(x + r * .12, y, r * .3, -.8, .8); ctx.stroke(); ctx.beginPath(); ctx.arc(x + r * .12, y, r * .52, -.8, .8); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(x + r * .25, y - r * .25); ctx.lineTo(x + r * .6, y + r * .25); ctx.moveTo(x + r * .6, y - r * .25); ctx.lineTo(x + r * .25, y + r * .25); ctx.stroke(); }
  }
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function drawUI(now) {
  const ly = 52;
  ctx.fillStyle = 'rgba(255,255,255,.16)'; roundRect(W / 2 - 78, ly - 24, 156, 48, 24); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('লেভেল ' + bn(G.level), W / 2, ly + 1);
  if (G.mask) { ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#ffe14d'; ctx.fillText('★ রহস্য লেভেল ★', W / 2, ly + 38); }
  for (const b of buttons()) {
    const small = b.id === 'sound' || b.id === 'restart';
    const press = (G.press === b.id && now - G.pressT < 140) ? .9 : 1;
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(press, press);
    if (small) { ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7); ctx.fill(); drawIcon(b.id, 0, 0, b.r * 1.15, '#fff'); }
    else {
      const col = b.id === 'undo' ? '#ff9f1a' : b.id === 'hint' ? '#ffd21a' : '#3fd16a';
      ctx.globalAlpha = b.off ? .4 : 1;
      ctx.fillStyle = shade(col, -.35); ctx.beginPath(); ctx.arc(0, 4, b.r, 0, 7); ctx.fill();
      const g = ctx.createLinearGradient(0, -b.r, 0, b.r); g.addColorStop(0, shade(col, .3)); g.addColorStop(1, col);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-b.r * .25, -b.r * .45, b.r * .4, b.r * .2, -.4, 0, 7); ctx.fill();
      drawIcon(b.id, 0, 0, b.r, '#fff');
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.fillText(b.label, 0, b.r + 18);
      if (b.id === 'add' && !G.extraUsed) { ctx.fillStyle = '#e8363a'; ctx.beginPath(); ctx.arc(b.r * .72, -b.r * .72, 11, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.fillText(bn(1), b.r * .72, -b.r * .72 + 1); }
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (G.msg) {
    const a = clamp((now - G.msgT) / 200, 0, 1); ctx.globalAlpha = a; ctx.font = 'bold 17px sans-serif';
    const tw = Math.min(W - 30, ctx.measureText(G.msg).width + 40), y = H - UI.bottom - 26;
    ctx.fillStyle = 'rgba(10,20,60,.85)'; roundRect(W / 2 - tw / 2, y - 22, tw, 44, 22); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(G.msg, W / 2, y + 1); ctx.globalAlpha = 1;
  }
}
function drawHint(now) {
  if (!G.hint || !G.hint.auto || G.anims.length || !boltPos[G.hint.s] || !boltPos[G.hint.t]) return;
  const k = (now - G.hint.t0) / 1000;
  const A = boltScreen(G.hint.s), B = boltScreen(G.hint.t);
  const target = G.sel === G.hint.s ? B : ((k % 2.4) < 1.2 ? A : B);
  const yy = target.mid + Math.sin(k * 7) * 7;
  ctx.font = '46px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('👆', target.x + 14, yy + 34);
}
function drawWin(now) {
  const a = clamp((now - G.winT) / 350, 0, 1); if (a <= 0) return;
  ctx.fillStyle = `rgba(5,12,40,${.55 * a})`; ctx.fillRect(0, 0, W, H);
  const s = easeOut(a), cw = Math.min(W - 50, 340), ch = 300, x = W / 2 - cw / 2, y = H / 2 - ch / 2;
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
  ctx.fillStyle = '#fff'; roundRect(x, y, cw, ch, 28); ctx.fill();
  ctx.fillStyle = '#2166f3'; roundRect(x, y, cw, 74, 28); ctx.fill(); ctx.fillRect(x, y + 40, cw, 34);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 32px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('অসাধারণ!', W / 2, y + 40);
  for (let i = 0; i < 3; i++) { const d = clamp((now - G.winT - 300 - i * 220) / 300, 0, 1); const r = (i === 1 ? 34 : 28) * easeOut(d); if (r > 0) drawStar(W / 2 + (i - 1) * 76, y + 130 - (i === 1 ? 10 : 0), r, '#ffc21a'); }
  ctx.fillStyle = '#456'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('লেভেল ' + bn(G.level) + ' শেষ!', W / 2, y + 188);
  const bx = W / 2 - 110, by = y + ch - 78; ctx.fillStyle = '#2a9e48'; roundRect(bx, by + 5, 220, 58, 29); ctx.fill();
  ctx.fillStyle = '#3fd16a'; roundRect(bx, by, 220, 58, 29); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.fillText('পরের লেভেল ▶', W / 2, by + 30);
  ctx.restore();
  G.nextBtn = { x: bx, y: by, w: 220, h: 58 };
}

/* ---------- মূল লুপ ---------- */
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 16.67, 0, 3); last = now;
  stepAnims(now); stepParticles(dt);
  if (G.sel >= 0) G.selT = Math.min(1, G.selT + .16 * dt); else G.selT = 0;
  drawBG(now);
  update3D(now, dt);
  renderer.render(scene, camera);
  ctx.clearRect(0, 0, W, H);
  drawHint(now); drawParticles(); drawUI(now); if (G.won) drawWin(now);
  requestAnimationFrame(frame);
}

/* ---------- ছোঁয়া ---------- */
function onTap(x, y) {
  audio();
  if (G.won) { const b = G.nextBtn; if (performance.now() > G.winT + 400 && b && x > b.x && x < b.x + b.w && y > b.y - 10 && y < b.y + b.h + 10) { SFX.click(); startLevel(G.level + 1); } return; }
  for (const b of buttons()) if (Math.hypot(x - b.x, y - b.y) < b.r + 14) { G.press = b.id; G.pressT = performance.now(); b.on(); return; }
  if (G.anims.length) return;
  const i = boltHit(x, y);
  if (i < 0) { if (G.sel >= 0) { G.sel = -1; SFX.drop(); } return; }
  const b = G.bolts[i];
  if (G.sel < 0) {
    if (b.length && !isComplete(b)) { G.sel = i; G.selT = 0; SFX.lift(); if (G.hint && !G.hint.auto) G.hint = null; }
    else { G.shakeT[i] = performance.now(); SFX.bad(); }
    return;
  }
  if (i === G.sel) { G.sel = -1; SFX.drop(); return; }
  if (canMove(G.sel, i)) { doMove(G.sel, i); return; }
  if (b.length && !isComplete(b)) { G.sel = i; G.selT = 0; SFX.lift(); return; }
  G.shakeT[i] = performance.now(); SFX.bad(); G.sel = -1;
}
uiCv.addEventListener('pointerdown', e => { e.preventDefault(); onTap(e.clientX, e.clientY); });

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2); W = window.innerWidth; H = window.innerHeight;
  for (const c of [bgCv, uiCv]) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); }
  bctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  buildBG(); if (G.bolts.length) relayout();
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (AC) { document.hidden ? AC.suspend() : AC.resume(); } });

/* ---------- টেস্টের হুক ---------- */
window.BP = {
  G, startLevel, solve, trueState, onTap, canMove, hint,
  boltPoint: i => { const b = boltScreen(i); return { x: b.x, y: b.mid }; },
  busy: () => G.anims.length > 0
};

resize(); startLevel(G.level); requestAnimationFrame(frame);
