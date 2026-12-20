/* My Nut Bolt Game — আসল 3D নাট-বোল্ট সাজানোর খেলা (অ্যাড ছাড়া) */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import SFX_DATA from './sfx-data.js';

const CAP = 4;
const PALETTE = ['#d92128', '#2449d8', '#1f9a3c', '#f2b320', '#7a3dcc', '#f26418', '#e9468e', '#8d96a2', '#1aa8d8', '#ece9e1'];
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
let AC = null, soundOn = store.get('bp_sound', true); const BUF = {};
function audio() {
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    for (const [k, b64] of Object.entries(SFX_DATA)) {
      const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      AC.decodeAudioData(u8.buffer, d => { BUF[k] = d; }, () => { });
    }
  }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function play(name, vol = 1, rate = 1, delay = 0) {
  if (!soundOn) return; const a = audio(); if (!a || !BUF[name]) return;
  const src = a.createBufferSource(), g = a.createGain(); src.buffer = BUF[name]; src.playbackRate.value = rate; g.gain.value = vol;
  src.connect(g); g.connect(a.destination); src.start(a.currentTime + delay);
}
const SFX = {
  lift() { play('lift', 0.9, 0.97 + Math.random() * .06); },
  drop() { play('screw', 0.7); },
  screw() { play('screw', 0.8, 0.96 + Math.random() * .08); },
  land(i) { play('land', 0.9, 1 + i * 0.05); },
  bad() { play('bad', 0.8); },
  complete() { play('complete', 0.9); },
  win() { play('win', 0.9); },
  click() { play('click', 0.9); }
};

/* ---------- লেভেল ও সমাধানকারী ---------- */
function levelConfig(L, hard) {
  if (!hard) {
    let colors;
    if (L === 1) colors = 2; else if (L <= 3) colors = 3; else colors = Math.min(10, 3 + Math.floor((L - 2) / 4));
    return { colors, empty: 2, mask: L >= 12 && L % 5 === 0, hard: false };
  }
  // বড় খেলোয়াড়: দ্রুত রঙ বাড়ে, মাঝে মাঝে একটা খালি বোল্ট কম, প্রতি ৩ লেভেলে রহস্য
  const colors = Math.min(10, 4 + Math.floor((L - 1) / 2));
  const empty = (L >= 10 && L % 3 === 1) ? 1 : 2;
  return { colors, empty, mask: L >= 6 && L % 3 === 0, hard: true };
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
function generateLevel(L, hard) {
  let cfg = levelConfig(L, hard); const rnd = mulberry32(L * 7919 + 13 + (hard ? 500009 : 0));
  for (let attempt = 0; attempt < 80; attempt++) {
    if (attempt === 40 && cfg.empty === 1) cfg = { ...cfg, empty: 2 };   // খুব কঠিন হলে নিরাপদে ফেরা
    const nuts = []; for (let c = 0; c < cfg.colors; c++) for (let k = 0; k < CAP; k++) nuts.push(c);
    for (let i = nuts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [nuts[i], nuts[j]] = [nuts[j], nuts[i]]; }
    const arr = []; for (let b = 0; b < cfg.colors; b++) arr.push(nuts.slice(b * CAP, b * CAP + CAP));
    for (let e = 0; e < cfg.empty; e++) arr.push([]);
    if (arr.some(b => b.length === CAP && b.every(c => c === b[0]))) continue;
    if (hard) { // পাশাপাশি একই রঙ কম থাকলে বেশি ভাবতে হয়
      let same = 0; arr.forEach(b => { for (let k = 1; k < b.length; k++) if (b[k] === b[k - 1]) same++; });
      if (same > Math.max(1, cfg.colors * 0.35)) continue;
    }
    const sol = solve(arr, hard ? 60000 : 80000);
    if (!sol || sol.length < (hard ? cfg.colors * 2 : Math.min(3, cfg.colors + 1))) continue;
    return { arr, cfg };
  }
  const arr = []; for (let c = 0; c < cfg.colors; c++) arr.push([c, c, c, (c + 1) % cfg.colors]); arr.push([], []);
  return { arr, cfg: { ...cfg, empty: 2 } };
}

/* ---------- খেলোয়াড় ---------- */
const PLAYERS = [
  { name: 'ছোট খেলোয়াড়', emoji: '🧒', hard: false, tag: 'সহজ', c1: '#ffbf4a', c2: '#ff7a1a' },
  { name: 'বড় খেলোয়াড়', emoji: '🧔', hard: true, tag: 'কঠিন', c1: '#7fa2ff', c2: '#3557e0' }
];
const playerLevel = p => store.get('bp_lv' + p, p === 0 ? store.get('bp_level', 1) : 1);
const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const PRAISE = ['দারুণ!', 'সাবাশ!', 'চমৎকার!', 'অসাধারণ!', 'বাহ!'];

/* ---------- খেলার অবস্থা ---------- */
let nutId = 1;
const G = {
  level: store.get('bp_level', 1), bolts: [], history: [], extraUsed: false, sel: -1, selT: 0,
  anims: [], particles: [], won: false, winT: 0, hint: null, msg: null, msgT: 0,
  completeT: {}, shakeT: {}, moves: 0, mask: false,
  mode: 'menu', player: 0, introT: 0, hintsUsed: 0, combo: 0, lastCompleteT: 0, popups: [], prog: 0, stars: 3, fwT: []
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
scene.environmentIntensity = 0.42;

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const TILT = THREE.MathUtils.degToRad(36);
camera.position.set(0, Math.sin(TILT) * 60, Math.cos(TILT) * 60);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xeef2ff, 0x2a3060, 0.5));
const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.position.set(-14, 16, 12); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xb8c8ff, 0.35); fill.position.set(12, 6, 8); scene.add(fill);

/* মাপ (3D একক) */
const R = 1.0;              // নাটের ব্যাসার্ধ (কোণা পর্যন্ত)
const NUT_H = 0.74;         // মোটা নাট
const PITCH = NUT_H + 0.004;
const ROD_R = 0.42;
const BASE_R = 1.22, BASE_H = 0.4;
const ROD_H = CAP * PITCH + 0.55;
const COL_W = 2.7;
const LIFT_Y = BASE_H + ROD_H + 0.22;   // তোলা নাট দণ্ডের ঠিক উপরে ভাসে
const ROW_H = LIFT_Y + NUT_H + 0.9;

/* রঙ ও উপাদান */
const nutMats = PALETTE.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.34, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
const glowMats = PALETTE.map(c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
const baseCol = PALETTE.map(c => new THREE.Color(c)), lightCol = PALETTE.map(c => new THREE.Color(c).offsetHSL(0, 0.04, 0.1));
function tintNut(c, t) { glowMats[c].color.copy(baseCol[c]).lerp(lightCol[c], t); }
const hiddenMat = new THREE.MeshPhysicalMaterial({ color: HIDDEN_COLOR, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 });
const stripeTex = (() => {
  const c = document.createElement('canvas'); c.width = 8; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 8, 64); x.fillStyle = '#b9c0ca'; x.fillRect(0, 40, 8, 14); x.fillStyle = '#d9dee5'; x.fillRect(0, 34, 8, 6);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const rodMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.45, metalness: 0.05, map: stripeTex });
const baseMat = new THREE.MeshStandardMaterial({ color: 0xc3d3e8, roughness: 0.45 });
const BASE_C = new THREE.Color(0xc3d3e8), BASE_HI = new THREE.Color(0xeef5ff);
const baseHiMat = new THREE.MeshStandardMaterial({ color: 0xc3d3e8, roughness: 0.45 });
const capMat = new THREE.MeshStandardMaterial({ color: 0xf6f7f9, roughness: 0.35 });
const ghostRodMat = new THREE.MeshStandardMaterial({ color: 0x8e9ab8, roughness: 0.5, transparent: true, opacity: 0.42, depthWrite: false });
const ghostBaseMat = new THREE.MeshStandardMaterial({ color: 0x7d89aa, roughness: 0.5, transparent: true, opacity: 0.38, depthWrite: false });

/* জ্যামিতি: আসল নাটের মতো কোণা সামনে, উপর-নিচের কিনারা ঢালু */
function makeNutGeo() {
  // গোলগাল কোণার ষড়ভুজ, নরম গোল কিনারা
  const shape = new THREE.Shape(); const rr = R - 0.14, rc = 0.2; // rc = কোণার গোলত্ব
  const V = []; for (let a = 0; a < 6; a++) { const an = Math.PI / 6 + a * Math.PI / 3; V.push(new THREE.Vector2(rr * Math.cos(an), rr * Math.sin(an))); }
  for (let i = 0; i < 6; i++) {
    const p = V[i], prev = V[(i + 5) % 6], next = V[(i + 1) % 6];
    const d1 = prev.clone().sub(p).normalize(), d2 = next.clone().sub(p).normalize();
    const cut = rc / Math.tan(Math.PI / 3);            // ১২০° কোণে বৃত্তচাপ
    const a1 = p.clone().add(d1.clone().multiplyScalar(cut)), a2 = p.clone().add(d2.clone().multiplyScalar(cut));
    i ? shape.lineTo(a1.x, a1.y) : shape.moveTo(a1.x, a1.y);
    shape.quadraticCurveTo(p.x, p.y, a2.x, a2.y);
  }
  shape.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, ROD_R + 0.04, 0, Math.PI * 2, true); shape.holes.push(hole);
  const bev = 0.15;
  const g = new THREE.ExtrudeGeometry(shape, { depth: NUT_H - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: 0.13, bevelSegments: 8, curveSegments: 10 });
  g.rotateX(-Math.PI / 2); g.translate(0, bev, 0); g.computeVertexNormals();
  return g;
}
const NUT_GEO = makeNutGeo();
// খাঁজকাটা দণ্ড (০ থেকে ROD_H)
function makeRodGeo() {
  const pts = [new THREE.Vector2(0, 0)]; const step = 0.085;
  for (let y = 0; y < ROD_H - 0.12; y += step) { pts.push(new THREE.Vector2(ROD_R, y)); pts.push(new THREE.Vector2(ROD_R - 0.03, y + step * 0.5)); }
  pts.push(new THREE.Vector2(ROD_R, ROD_H - 0.1)); pts.push(new THREE.Vector2(ROD_R - 0.03, ROD_H - 0.02)); pts.push(new THREE.Vector2(ROD_R - 0.1, ROD_H)); pts.push(new THREE.Vector2(0, ROD_H));
  const g = new THREE.LatheGeometry(pts, 40);
  // খাঁজের দাগ: উচ্চতা অনুযায়ী UV
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / 0.13);
  uv.needsUpdate = true; return g;
}
const ROD_GEO = makeRodGeo();
const ROD_PLAIN_GEO = new THREE.CylinderGeometry(ROD_R, ROD_R, ROD_H, 32); ROD_PLAIN_GEO.translate(0, ROD_H / 2, 0);
const BASE_GEO = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(BASE_R - 0.04, 0), new THREE.Vector2(BASE_R, 0.05),
  new THREE.Vector2(BASE_R, BASE_H - 0.06), new THREE.Vector2(BASE_R - 0.05, BASE_H), new THREE.Vector2(0, BASE_H)], 56);
const CAP_GEO = (() => { const g = new THREE.CylinderGeometry(ROD_R + 0.06, ROD_R + 0.1, 0.16, 32); g.translate(0, 0.08, 0); return g; })();
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 10, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,10,.55)'); g.addColorStop(.6, 'rgba(0,0,10,.25)'); g.addColorStop(1, 'rgba(0,0,10,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
})();
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
const SHADOW_GEO = new THREE.PlaneGeometry(BASE_R * 3.1, BASE_R * 3.1); SHADOW_GEO.rotateX(-Math.PI / 2); SHADOW_GEO.translate(0.25, 0, 0.35);
const GLOW_GEO = new THREE.CylinderGeometry(R * 1.08, R * 1.08, 1, 40, 1, true); GLOW_GEO.translate(0, 0.5, 0);

const qTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.font = 'bold 104px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = 'rgba(0,0,0,.35)'; x.strokeText('?', 64, 70); x.fillStyle = '#fff'; x.fillText('?', 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const qMat = new THREE.SpriteMaterial({ map: qTex, depthTest: true, transparent: true });

const boltGroups = [];
const nutMeshes = new Map();
const world = new THREE.Group(); scene.add(world);

function makeBoltGroup() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(BASE_GEO, baseMat); base.receiveShadow = true; base.castShadow = true; g.add(base);
  const sh = new THREE.Mesh(SHADOW_GEO, shadowMat); sh.position.y = -0.02; sh.renderOrder = -2; g.add(sh);
  const rodG = new THREE.Group(); rodG.position.y = BASE_H; g.add(rodG);
  const rod = new THREE.Mesh(ROD_GEO, rodMat); rod.castShadow = true; rod.receiveShadow = true; rodG.add(rod);
  const cap = new THREE.Mesh(CAP_GEO, capMat); cap.visible = false; cap.castShadow = true; g.add(cap);
  const glowM = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const glow = new THREE.Mesh(GLOW_GEO, glowM); glow.visible = false; glow.position.y = BASE_H; g.add(glow);
  g.userData = { base, rodG, cap, glow };
  return g;
}
const ghost = (() => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(BASE_GEO, ghostBaseMat));
  const r = new THREE.Mesh(ROD_PLAIN_GEO, ghostRodMat); r.position.y = BASE_H; g.add(r);
  g.visible = false; world.add(g); return g;
})();
// শুরুর পর্দার ঘুরন্ত নাট-বোল্ট
const showcase = (() => {
  const g = new THREE.Group(); const b = makeBoltGroup(); g.add(b);
  const cols = [0, 3, 2]; const nuts = cols.map((c, k) => { const m = new THREE.Mesh(NUT_GEO, nutMats[c]); m.castShadow = m.receiveShadow = true; m.position.y = slotY(k); g.add(m); return m; });
  const fly = new THREE.Mesh(NUT_GEO, nutMats[1]); fly.castShadow = true; g.add(fly);
  g.userData = { nuts, fly }; g.visible = false; scene.add(g); return g;
})();
function fitShowcase() {
  camera.updateMatrixWorld(); const inv = camera.matrixWorldInverse; const v = new THREE.Vector3();
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [dx, dy, dz] of [[-BASE_R, 0, BASE_R], [BASE_R, 0, BASE_R], [BASE_R, LIFT_Y + NUT_H + 0.6, -R], [-BASE_R, LIFT_Y + NUT_H + 0.6, -R]]) {
    v.set(dx, dy, dz).applyMatrix4(inv); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
  }
  const topPx = H * 0.2, botPx = H * 0.53;
  pxPerUnit = Math.min((botPx - topPx) / (maxY - minY), W * 0.5 / (maxX - minX));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, mid = (topPx + botPx) / 2;
  camera.left = cx - (W / 2) / pxPerUnit; camera.right = cx + (W / 2) / pxPerUnit;
  camera.top = cy + mid / pxPerUnit; camera.bottom = camera.top - H / pxPerUnit; camera.updateProjectionMatrix();
}
function updateShowcase(now) {
  showcase.rotation.y = now * 0.0006;
  const { fly } = showcase.userData; const t = (now % 2600) / 2600;
  // উপরের নাট: ঘুরে নামে, আবার ঘুরে ওঠে
  const e = t < 0.5 ? easeInOut(t * 2) : easeInOut(2 - t * 2);
  fly.position.y = lerp(LIFT_Y + 0.3, slotY(3), e); fly.rotation.y = e * Math.PI * 2;
  if (Math.abs(t - 0.5) < 0.008 && !G.scTick) { G.scTick = true; } if (Math.abs(t - 0.5) > 0.05) G.scTick = false;
}
function nutMesh(n) {
  let m = nutMeshes.get(n.id);
  if (!m) {
    m = new THREE.Mesh(NUT_GEO, n.hidden ? hiddenMat : nutMats[n.c]);
    m.castShadow = true; m.receiveShadow = true;
    const q = new THREE.Sprite(qMat); q.scale.set(0.7, 0.7, 1); q.position.set(0, NUT_H * 0.5, R * 0.98); q.visible = !!n.hidden; m.add(q);
    m.userData.q = q;
    world.add(m); nutMeshes.set(n.id, m);
  }
  return m;
}
function syncNutLook(n) { const m = nutMesh(n); m.material = n.hidden ? hiddenMat : nutMats[n.c]; m.userData.q.visible = !!n.hidden; }
function clearScene() {
  for (const m of nutMeshes.values()) world.remove(m);
  nutMeshes.clear();
  for (const g of boltGroups) world.remove(g);
  boltGroups.length = 0;
}

/* ---------- বিন্যাস ---------- */
const UI = { top: 100, bottom: 140 };
const boltPos = []; // বোল্টের অবস্থান (শেষেরটা আবছা অতিরিক্ত বোল্ট হতে পারে)
let pxPerUnit = 40;
const slotCount = () => G.bolts.length + (G.extraUsed ? 0 : 1);
function relayout() {
  const n = slotCount();
  let perRow = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n === 9 ? 3 : n <= 12 ? 4 : 5;
  const rows = Math.ceil(n / perRow);
  boltPos.length = 0;
  for (let r = 0; r < rows; r++) {
    const cnt = Math.min(perRow, n - r * perRow);
    for (let k = 0; k < cnt; k++) boltPos.push({ x: (k - (cnt - 1) / 2) * COL_W, y: ((rows - 1) / 2 - r) * ROW_H - LIFT_Y * .45 });
  }
  const nb = G.bolts.length;
  while (boltGroups.length < nb) { const g = makeBoltGroup(); world.add(g); boltGroups.push(g); }
  while (boltGroups.length > nb) world.remove(boltGroups.pop());
  boltGroups.forEach((g, i) => g.position.set(boltPos[i].x, boltPos[i].y, 0));
  ghost.visible = !G.extraUsed; if (ghost.visible) ghost.position.set(boltPos[nb].x, boltPos[nb].y, 0);
  fitCamera();
}
function fitCamera() {
  UI.top = 100; UI.bottom = Math.max(140, H * 0.17);
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const v = new THREE.Vector3();
  for (const p of boltPos) for (const [dx, dy, dz] of [[-BASE_R, 0, BASE_R], [BASE_R, 0, BASE_R], [-BASE_R, 0, -BASE_R], [BASE_R, LIFT_Y + NUT_H + 0.2, -R], [-BASE_R, LIFT_Y + NUT_H + 0.2, -R]]) {
    v.set(p.x + dx, p.y + dy, dz).applyMatrix4(inv);
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
  }
  const cw = maxX - minX, ch = maxY - minY;
  const availH = H - UI.top - UI.bottom;
  pxPerUnit = Math.min(W * 0.84 / cw, availH * 0.88 / ch, 80);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const mid = (UI.top + (H - UI.bottom)) / 2;
  camera.left = cx - (W / 2) / pxPerUnit; camera.right = cx + (W / 2) / pxPerUnit;
  camera.top = cy + mid / pxPerUnit; camera.bottom = camera.top - H / pxPerUnit;
  camera.updateProjectionMatrix();
  const span = Math.max(cw, ch) * 0.75 + 4;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 90 });
  sun.shadow.camera.updateProjectionMatrix();
}
const _v = new THREE.Vector3();
function toScreen(x, y, z = 0) { _v.set(x, y, z).project(camera); return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H }; }
function slotY(k) { return BASE_H + k * PITCH; }
function boltScreen(i) {
  const p = boltPos[i];
  const base = toScreen(p.x, p.y, BASE_R), top = toScreen(p.x, p.y + LIFT_Y + NUT_H, 0), mid = toScreen(p.x, p.y + ROD_H * .5, 0);
  return { x: base.x, bottom: base.y, top: top.y, mid: mid.y, halfW: COL_W * pxPerUnit * 0.5 };
}
function boltHit(x, y) {
  for (let i = 0; i < boltPos.length; i++) { const b = boltScreen(i); if (Math.abs(x - b.x) < b.halfW && y > b.top - 24 && y < b.bottom + 24) return i; }
  return -1;
}

/* ---------- লেভেল শুরু ---------- */
function startLevel(L) {
  G.mode = 'play'; world.visible = true; showcase.visible = false;
  G.level = L; store.set('bp_lv' + G.player, L);
  const { arr, cfg } = generateLevel(L, PLAYERS[G.player].hard);
  G.introT = performance.now(); G.hintsUsed = 0; G.combo = 0; G.popups = []; G.prog = 0; G.newBoltT = 0;
  G.mask = cfg.mask;
  clearScene();
  G.bolts = arr.map(b => b.map((c, k) => ({ c, id: nutId++, hidden: cfg.mask && k < b.length - 1, rev: 0 })));
  G.history = []; G.extraUsed = false; G.sel = -1; G.anims = []; G.particles = [];
  G.won = false; G.hint = null; G.msg = null; G.completeT = {}; G.shakeT = {}; G.moves = 0;
  relayout();
  G.bolts.forEach(b => b.forEach(n => syncNutLook(n)));
  if (L <= 2 && !PLAYERS[G.player].hard) setTimeout(autoHint, 1300);
}
function goMenu() { G.mode = 'menu'; G.won = false; G.sel = -1; world.visible = false; showcase.visible = true; fitShowcase(); SFX.click(); }
function snapshot() { return { bolts: G.bolts.map(b => b.map(n => ({ c: n.c, id: n.id, hidden: n.hidden }))), extraUsed: G.extraUsed }; }
function restore(s) {
  G.bolts = s.bolts.map(b => b.map(n => ({ ...n, rev: 0 }))); G.extraUsed = s.extraUsed;
  G.anims = []; G.sel = -1; G.hint = null; relayout();
  G.bolts.forEach(b => b.forEach(n => syncNutLook(n)));
  const t = performance.now(), c = {}; G.bolts.forEach((b, i) => { if (isComplete(b)) c[i] = G.completeT[i] || t - 3000; }); G.completeT = c;
}

/* ---------- চাল ---------- */
const T_UP = 230, T_HOP = 210, T_DOWN = 300; // মিলিসেকেন্ড: প্যাঁচ খোলা, লাফ, প্যাঁচ লাগানো
function doMove(s, t) {
  G.history.push(snapshot());
  const a = G.bolts[s], b = G.bolts[t];
  const m = Math.min(runLen(a), CAP - b.length);
  const moved = a.splice(a.length - m, m).reverse();
  const now = performance.now(); const wasLifted = G.sel === s;
  moved.forEach((nut, idx) => {
    const fromK = a.length + (m - 1 - idx), toK = b.length + idx;
    nut.hidden = false; syncNutLook(nut); b.push(nut);
    const lifted = wasLifted && idx === 0;
    G.anims.push({ nut, s, t, fromK, toK, t0: now + idx * 170, lifted, dur: (lifted ? 0 : T_UP) + T_HOP + T_DOWN, landed: false, idx });
  });
  if (a.length && a[a.length - 1].hidden) { const n = a[a.length - 1]; n.hidden = false; n.rev = 1; syncNutLook(n); }
  G.sel = -1; G.hint = null; G.msg = null; G.moves++;
  delete G.completeT[s];
}
// প্যাঁচ খুলে ওঠা → ছোট লাফ → ঘুরে ঘুরে প্যাঁচ লাগিয়ে নামা
function animState(an, now) {
  const t = now - an.t0, up = an.lifted ? 0 : T_UP;
  const sp = boltPos[an.s], tp = boltPos[an.t];
  const sy0 = sp.y + slotY(an.fromK), ly0 = sp.y + LIFT_Y, ly1 = tp.y + LIFT_Y, ty = tp.y + slotY(an.toK);
  const k = clamp(t / an.dur, 0, 1);
  if (t < up) { const u = easeOut(t / up); return { x: sp.x, y: lerp(sy0, ly0, u), rot: -u * Math.PI * 2, k }; }
  if (t < up + T_HOP) {
    const u = easeInOut((t - up) / T_HOP); const peak = Math.max(ly0, ly1) + 0.7;
    return { x: lerp(sp.x, tp.x, u), y: (1 - u) * (1 - u) * ly0 + 2 * (1 - u) * u * peak + u * u * ly1, rot: 0, k };
  }
  const u = clamp((t - up - T_HOP) / T_DOWN, 0, 1);
  const e = u * u * (3 - 2 * u);
  return { x: tp.x, y: lerp(ly1, ty, e), rot: e * Math.PI * 2, k, down: u };
}
function stepAnims(now) {
  for (const an of G.anims) {
    if (now < an.t0 || an.landed) continue;
    const st = animState(an, now);
    if (st.down !== undefined && !an.scr) { an.scr = true; SFX.screw(); }
    if (st.k >= 1) {
      an.landed = true; SFX.land(an.idx);
      const p = boltPos[an.t]; const sp = toScreen(p.x, p.y + slotY(an.toK) + 0.1, 0); sparkle(sp.x, sp.y, R * pxPerUnit);
    }
  }
  if (G.anims.length && G.anims.every(a => a.landed)) { const t = G.anims[0].t; G.anims = []; afterLanding(t); }
}
function afterLanding(t) {
  const b = G.bolts[t];
  if (isComplete(b) && !G.completeT[t]) {
    G.completeT[t] = performance.now(); SFX.complete();
    const p = boltPos[t]; const top = toScreen(p.x, p.y + slotY(CAP), 0); const bot = toScreen(p.x, p.y + BASE_H, 0);
    ribbons(top.x, top.y, bot.y, 70);
    const now = performance.now();
    G.combo = now - G.lastCompleteT < 4500 ? G.combo + 1 : 1; G.lastCompleteT = now;
    const txt = G.combo >= 2 ? 'কম্বো x' + bn(G.combo) + '!' : PRAISE[Math.floor(Math.random() * PRAISE.length)];
    G.popups.push({ text: txt, x: top.x, y: top.y - 30, t0: now, big: G.combo >= 2 });
  }
  if (G.bolts.every(b => b.length === 0 || isComplete(b))) {
    const now = performance.now();
    G.won = true; G.waveT = now + 250; G.winT = now + 1900; store.set('bp_lv' + G.player, G.level + 1);
    G.stars = Math.max(1, 3 - (G.extraUsed ? 1 : 0) - (G.hintsUsed > 0 ? 1 : 0));
    // আতশবাজি
    [350, 650, 950, 1250, 1550].forEach((d, i) => setTimeout(() => { if (!G.won) return;
      fireworks(W * (0.2 + Math.random() * 0.6), H * (0.12 + Math.random() * 0.25)); play('land', 0.5, 0.45 + Math.random() * 0.2); }, d));
    setTimeout(() => { if (G.won) SFX.win(); }, 1750);
    return;
  }
  if (!anyMove()) showMsg(G.extraUsed ? 'আর চাল নেই! ↶ চাপো বা আবার শুরু করো' : 'আটকে গেছ! আবছা বোল্টটা চাপো');
  else if (G.level <= 2) setTimeout(autoHint, 350);
}
function showMsg(text) { G.msg = text; G.msgT = performance.now(); }
function undo() { if (G.anims.length || !G.history.length || G.won) return SFX.bad(); restore(G.history.pop()); SFX.click(); }
function restart() { if (G.anims.length) return; startLevel(G.level); SFX.click(); }
function addBolt() {
  if (G.extraUsed || G.won || G.anims.length) return SFX.bad();
  G.history.push(snapshot()); G.bolts.push([]); G.extraUsed = true; G.msg = null; relayout(); SFX.complete();
  G.newBoltT = performance.now();
}
function hint() {
  if (G.anims.length || G.won) return;
  const sol = solve(trueState(), 150000);
  if (!sol) { showMsg(G.extraUsed ? 'এভাবে হবে না, ↶ চেপে পেছাও' : 'এখন আবছা বোল্টটা চেপে চালু করো'); SFX.bad(); return; }
  if (!sol.length) return;
  G.hint = { s: sol[0][0], t: sol[0][1], t0: performance.now() }; G.sel = -1; G.hintsUsed++; SFX.click();
}
function autoHint() { if (G.level <= 2 && !PLAYERS[G.player].hard && G.mode === 'play' && !G.won && !G.anims.length && G.sel < 0) { const sol = solve(trueState(), 20000); if (sol && sol.length) G.hint = { s: sol[0][0], t: sol[0][1], t0: performance.now(), auto: true }; } }

/* ---------- প্রতি ফ্রেমে 3D অবস্থান ---------- */
// লেভেল শুরুতে উপর থেকে লাফিয়ে নামা, জিতলে ঢেউয়ের মতো লাফ
function boltOffY(i, now) {
  let off = 0;
  const t = (now - G.introT - i * 75) / 520;
  if (t < 1) off += t <= 0 ? 7 : (1 - easeOutBack(t)) * 7;
  if (G.won && G.waveT) { const w = (now - G.waveT - i * 90) / 380; if (w > 0 && w < 1) off += Math.sin(w * Math.PI) * 0.9; }
  return off;
}
function update3D(now, dt) {
  const animByNut = new Map(G.anims.map(a => [a.nut, a]));
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
  const H_ = G.anims.length ? null : G.hint;
  const srcGlow = G.sel >= 0 ? G.sel : (H_ ? H_.s : -1);
  if (ghost.visible) { const gp = boltPos[G.bolts.length]; ghost.position.set(gp.x, gp.y + boltOffY(G.bolts.length, now), 0); }
  for (let i = 0; i < G.bolts.length; i++) {
    const p = boltPos[i], g = boltGroups[i]; if (!p || !g) continue;
    let sx = 0; const sh = G.shakeT[i]; if (sh && now - sh < 320) sx = Math.sin((now - sh) / 22) * 0.16 * (1 - (now - sh) / 320);
    g.position.x = p.x + sx;
    const off = boltOffY(i, now); g.position.y = p.y + off;
    // নতুন বোল্ট আবছা থেকে উঠে আসে
    if (G.newBoltT && i === G.bolts.length - 1) { const u = clamp((now - G.newBoltT) / 350, 0, 1); g.scale.set(1, 0.3 + 0.7 * easeOut(u), 1); } else g.scale.set(1, 1, 1);
    const b = G.bolts[i];
    const ct = G.completeT[i];
    const { cap, glow, rodG, base } = g.userData;
    if (ct !== undefined && b.length) {
      // পূর্ণ: দণ্ড নিচে নেমে যায়, ঢাকনা বসে, সোনালি আলো মিলিয়ে যায়
      const e = now - ct, ck = easeOut(clamp(e / 380, 0, 1));
      const stackTop = slotY(b.length) - BASE_H;
      rodG.scale.y = lerp(1, (stackTop - 0.05) / ROD_H, ck);
      cap.visible = true; cap.position.set(0, slotY(b.length) - 0.06 + (1 - ck) * 0.8, 0);
      const gk = e < 900 ? Math.sin(clamp(e / 900, 0, 1) * Math.PI) : 0;
      glow.visible = gk > 0.01; glow.material.opacity = 0.55 * gk; glow.scale.set(1 + gk * 0.06, CAP * PITCH + 0.2, 1 + gk * 0.06);
    } else { cap.visible = false; glow.visible = false; rodG.scale.y = 1; }
    // সাহায্য: খালি লক্ষ্য বোল্টের বেস হালকা-গাঢ়
    const isTarget = !G.anims.length && !G.won && H_ && H_.t === i;
    g.userData.targetTop = isTarget && b.length ? b.length - 1 : -1;
    if (isTarget && !b.length) { if (base.material === baseMat) base.material = baseHiMat; baseHiMat.color.copy(BASE_C).lerp(BASE_HI, pulse); }
    else if (base.material !== baseMat) base.material = baseMat;
    for (let k = 0; k < b.length; k++) {
      const n = b[k]; const m = nutMesh(n);
      const an = animByNut.get(n);
      if (an) {
        m.scale.setScalar(1); if (!n.hidden) m.material = nutMats[n.c];
        if (now < an.t0) { m.position.set(p.x, p.y + slotY(an.fromK), 0); m.rotation.set(0, 0, 0); continue; }
        const st = animState(an, now);
        m.position.set(st.x, st.y, 0); m.rotation.set(0, st.rot, 0);
        continue;
      }
      const isTop = k === b.length - 1;
      let y = p.y + off + slotY(k), rot = 0, sc = 1;
      const lit = isTop && !G.anims.length && !G.won && !n.hidden && (i === srcGlow || g.userData.targetTop === k);
      if (i === G.sel && isTop) {
        const u = easeOut(G.selT); y = lerp(y, p.y + off + LIFT_Y, u) + Math.sin(now * .006) * 0.05 * u; rot = -u * Math.PI * 2;
      } else if (lit) sc = 1 + pulse * 0.07;
      m.position.set(p.x + sx, y, 0); m.rotation.set(0, rot, 0);
      if (lit) { m.material = glowMats[n.c]; tintNut(n.c, i === G.sel ? 0.35 : pulse); }
      else if (!n.hidden) m.material = nutMats[n.c];
      if (n.rev > 0) { n.rev = Math.max(0, n.rev - .03 * dt); sc *= 1 + Math.sin(n.rev * Math.PI) * 0.1; }
      m.scale.setScalar(sc);
    }
  }
}

/* ---------- পেছনের দৃশ্য: সাদামাটা গাঢ় নীল ---------- */
let BG = null;
function buildBG() {
  BG = document.createElement('canvas'); BG.width = W * DPR; BG.height = H * DPR;
  const b = BG.getContext('2d'); b.setTransform(DPR, 0, 0, DPR, 0, 0);
  b.fillStyle = '#0e1540'; b.fillRect(0, 0, W, H);
  const g = b.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, Math.max(W, H) * 0.75);
  g.addColorStop(0, '#2b3683'); g.addColorStop(0.5, '#1a2260'); g.addColorStop(1, '#0b1034');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
}
const bokeh = Array.from({ length: 22 }, (_, i) => ({ x: Math.random(), y: Math.random(), r: 6 + Math.random() * 26, v: 0.00002 + Math.random() * 0.00005, p: Math.random() * 6.28, h: [210, 230, 260, 190][i % 4] }));
function drawBG(now = 0) {
  bctx.drawImage(BG, 0, 0, W, H);
  for (const b of bokeh) {
    const y = ((b.y - now * b.v) % 1 + 1) % 1 * (H + 80) - 40, x = b.x * W + Math.sin(now * 0.0004 + b.p) * 18;
    const a = 0.06 + 0.05 * Math.sin(now * 0.001 + b.p);
    const g = bctx.createRadialGradient(x, y, 0, x, y, b.r); g.addColorStop(0, `hsla(${b.h},90%,75%,${a})`); g.addColorStop(1, `hsla(${b.h},90%,75%,0)`);
    bctx.fillStyle = g; bctx.fillRect(x - b.r, y - b.r, b.r * 2, b.r * 2);
  }
}

/* ---------- কনফেটি ---------- */
function confetti(x, y, n = 40, spread = 1) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - .5) * 2.2 * spread, v = 4 + Math.random() * 6;
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4, c: PALETTE[Math.floor(Math.random() * 9)], s: 4 + Math.random() * 5, life: 1, star: Math.random() < .25 });
  }
}
// আতশবাজি
function fireworks(x, y) {
  const cols = ['#ff4d6d', '#ffd23a', '#4de1ff', '#8cff5a', '#ff9a3c', '#d27bff', '#ffffff'];
  const c = cols[Math.floor(Math.random() * cols.length)], c2 = cols[Math.floor(Math.random() * cols.length)];
  for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2, v = 3 + Math.random() * 3.5;
    G.particles.push({ kind: 'fw', x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: .06, r: 0, vr: 0, c: i % 3 ? c : c2, s: 2.2, life: 1, decay: .013 + Math.random() * .006 }); }
  G.particles.push({ kind: 'flash', x, y, vx: 0, vy: 0, g: 0, r: 0, vr: 0, s: 60, life: 1, decay: .08 });
}
// বসার সময় বেসের চারপাশে ছোট সাদা ঝিলিক
function sparkle(x, y, r) {
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + Math.random() * .3, v = 1.6 + Math.random() * 1.4;
    G.particles.push({ kind: 'spark', x: x + Math.cos(a) * r * .9, y: y + Math.sin(a) * r * .35, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .35 - .4, g: .02, r: 0, vr: 0, s: 2.5 + Math.random() * 2.5, life: 1, decay: .045 }); }
}
// বোল্ট পূর্ণ হলে রঙিন ফিতার ফোয়ারা
function ribbons(x, topY, botY, n) {
  const cols = ['#ff3b6b', '#ffd23a', '#3be0ff', '#7cff4a', '#ff8a1e', '#c56bff', '#ffffff'];
  for (let i = 0; i < n; i++) {
    const y = lerp(botY, topY, Math.random());
    G.particles.push({ kind: 'rib', x: x + (Math.random() - .5) * 46, y, vx: (Math.random() - .5) * 2.2, vy: -(3 + Math.random() * 5.5), g: .16,
      r: (Math.random() - .5) * .35, vr: (Math.random() - .5) * .12, c: cols[i % cols.length], s: 3 + Math.random() * 3, len: 10 + Math.random() * 16, life: 1, decay: .012 + Math.random() * .008, star: false });
  }
  for (let i = 0; i < 14; i++) G.particles.push({ kind: 'spark', x: x + (Math.random() - .5) * 60, y: lerp(botY, topY, Math.random()), vx: (Math.random() - .5) * 2, vy: -1 - Math.random() * 2, g: .01, r: 0, vr: 0, s: 3 + Math.random() * 3, life: 1, decay: .02 });
}
function stepParticles(dt) {
  for (const p of G.particles) { p.px = p.x; p.py = p.y; p.vy += (p.g !== undefined ? p.g : .22) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .985; p.r += p.vr * dt; p.life -= (p.decay || .008) * dt; }
  G.particles = G.particles.filter(p => p.life > 0 && p.y < H + 30);
}
function drawStar(x, y, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
function drawParticles() {
  for (const p of G.particles) {
    ctx.save(); ctx.globalAlpha = clamp(p.life * 1.5, 0, 1); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    if (p.kind === 'fw') { ctx.restore(); ctx.save(); ctx.globalAlpha = clamp(p.life * 1.4, 0, 1); ctx.strokeStyle = p.c; ctx.lineWidth = p.s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x - p.vx * 3, p.y - p.vy * 3); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    else if (p.kind === 'flash') { ctx.restore(); ctx.save(); const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s); g.addColorStop(0, `rgba(255,255,230,${.8 * p.life})`); g.addColorStop(1, 'rgba(255,255,230,0)'); ctx.fillStyle = g; ctx.fillRect(p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); }
    else if (p.kind === 'spark') drawStar(0, 0, p.s, '#ffffff');
    else if (p.kind === 'rib') { ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.len / 2, p.s, p.len); }
    else if (p.star) drawStar(0, 0, p.s, '#ffe14d'); else { ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); }
    ctx.restore();
  }
}

/* ---------- বাটন ও লেখা ---------- */
function buttons() {
  const r = Math.min(36, W * .09), y = H - UI.bottom / 2 - 8, gap = Math.min(W * .25, 120), ty = 52;
  return [
    { id: 'undo', x: W / 2 - gap, y, r, label: 'পেছাও', on: () => undo(), off: !G.history.length },
    { id: 'hint', x: W / 2, y, r, label: 'সাহায্য', on: () => hint() },
    { id: 'add', x: W / 2 + gap, y, r, label: 'বোল্ট', on: () => addBolt(), off: G.extraUsed },
    { id: 'home', x: 34, y: ty, r: 22, on: () => goMenu() },
    { id: 'restart', x: W - 34, y: ty, r: 22, on: () => restart() },
  ];
}
function drawIcon(id, x, y, r, col) {
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = r * .16; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (id === 'undo') { ctx.beginPath(); ctx.arc(x + r * .05, y + r * .08, r * .42, Math.PI * 1.1, Math.PI * 2.35); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - r * .55, y - r * .32); ctx.lineTo(x - r * .36, y + r * .06); ctx.lineTo(x - r * .02, y - r * .2); ctx.stroke(); }
  if (id === 'restart') { ctx.beginPath(); ctx.arc(x, y, r * .42, -Math.PI * .35, Math.PI * 1.45); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + r * .18, y - r * .62); ctx.lineTo(x + r * .36, y - r * .3); ctx.lineTo(x + r * .02, y - r * .18); ctx.stroke(); }
  if (id === 'hint') { ctx.beginPath(); ctx.arc(x, y - r * .12, r * .34, Math.PI * .8, Math.PI * 2.2); ctx.lineTo(x + r * .16, y + r * .3); ctx.lineTo(x - r * .16, y + r * .3); ctx.closePath(); ctx.fill(); ctx.fillRect(x - r * .16, y + r * .36, r * .32, r * .1); ctx.fillRect(x - r * .12, y + r * .5, r * .24, r * .08); }
  if (id === 'home') { ctx.beginPath(); ctx.moveTo(x - r * .5, y - r * .02); ctx.lineTo(x, y - r * .5); ctx.lineTo(x + r * .5, y - r * .02); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r * .34, y - r * .1); ctx.lineTo(x - r * .34, y + r * .42); ctx.lineTo(x + r * .34, y + r * .42); ctx.lineTo(x + r * .34, y - r * .1); ctx.stroke(); }
  if (id === 'add') { ctx.beginPath(); ctx.moveTo(x - r * .4, y); ctx.lineTo(x + r * .4, y); ctx.moveTo(x, y - r * .4); ctx.lineTo(x, y + r * .4); ctx.stroke(); }
  if (id === 'sound') {
    ctx.beginPath(); ctx.moveTo(x - r * .5, y - r * .18); ctx.lineTo(x - r * .22, y - r * .18); ctx.lineTo(x + r * .08, y - r * .45); ctx.lineTo(x + r * .08, y + r * .45); ctx.lineTo(x - r * .22, y + r * .18); ctx.lineTo(x - r * .5, y + r * .18); ctx.closePath(); ctx.fill();
    if (soundOn) { ctx.beginPath(); ctx.arc(x + r * .12, y, r * .3, -.8, .8); ctx.stroke(); ctx.beginPath(); ctx.arc(x + r * .12, y, r * .52, -.8, .8); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(x + r * .25, y - r * .25); ctx.lineTo(x + r * .6, y + r * .25); ctx.moveTo(x + r * .6, y - r * .25); ctx.lineTo(x + r * .25, y + r * .25); ctx.stroke(); }
  }
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function hexPath(x, y, r) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; const px = x + r * Math.cos(a), py = y + r * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); }
function hexButton(r, off) {
  ctx.globalAlpha = off ? .45 : 1;
  ctx.fillStyle = '#1d3aa8'; hexPath(0, r * .12, r); ctx.fill();
  const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, '#6f97ff'); g.addColorStop(1, '#2f5fe6');
  ctx.fillStyle = g; hexPath(0, 0, r); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.ellipse(0, -r * .42, r * .55, r * .2, 0, 0, 7); ctx.fill();
}
function drawUI(now) {
  const ly = 52;
  ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('লেভেল ' + bn(G.level), W / 2, ly - 6);
  // অগ্রগতির দাগ
  const total = G.bolts.reduce((a, b) => a + (b.length ? 1 : 0), 0) - 0 || 1;
  const done = Object.keys(G.completeT).length, colors = new Set(G.bolts.flat().map(n => n.c)).size || 1;
  G.prog = lerp(G.prog, done / colors, 0.12);
  const bw = 150, bx = W / 2 - bw / 2, by = ly + 16;
  ctx.fillStyle = 'rgba(255,255,255,.14)'; roundRect(bx, by, bw, 9, 4.5); ctx.fill();
  if (G.prog > 0.01) { const gg = ctx.createLinearGradient(bx, 0, bx + bw, 0); gg.addColorStop(0, '#ffd23a'); gg.addColorStop(1, '#ff7a1a');
    ctx.fillStyle = gg; roundRect(bx, by, Math.max(9, bw * G.prog), 9, 4.5); ctx.fill(); }
  ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.fillText(PLAYERS[G.player].emoji + ' ' + PLAYERS[G.player].name + (G.mask ? '  •  ★ রহস্য' : ''), W / 2, by + 24);
  // প্রশংসার লেখা
  G.popups = G.popups.filter(pp => now - pp.t0 < 1300);
  for (const pp of G.popups) {
    const k = (now - pp.t0) / 1300, sc = easeOutBack(clamp(k * 4, 0, 1)) * (pp.big ? 1.25 : 1);
    ctx.save(); ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1; ctx.translate(pp.x, pp.y - k * 50); ctx.scale(sc, sc);
    ctx.font = 'bold 28px sans-serif'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(30,20,80,.8)'; ctx.strokeText(pp.text, 0, 0);
    const pg = ctx.createLinearGradient(0, -14, 0, 14); pg.addColorStop(0, '#fff7b0'); pg.addColorStop(1, pp.big ? '#ff6a3d' : '#ffc21a');
    ctx.fillStyle = pg; ctx.fillText(pp.text, 0, 0); ctx.restore();
  }
  for (const b of buttons()) {
    const small = b.id === 'home' || b.id === 'restart';
    const press = (G.press === b.id && now - G.pressT < 140) ? .88 : 1;
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(press, press);
    hexButton(b.r, b.off);
    drawIcon(b.id, 0, 0, small ? b.r * 1.05 : b.r * .95, '#fff');
    ctx.globalAlpha = b.off ? .45 : 1;
    if (!small) { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'bold 14px sans-serif'; ctx.fillText(b.label, 0, b.r + 18); }
    if (b.id === 'add' && !G.extraUsed) { ctx.fillStyle = '#2bc653'; ctx.beginPath(); ctx.arc(b.r * .72, -b.r * .72, 11, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.fillText(bn(1), b.r * .72, -b.r * .72 + 1); }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (G.msg) {
    const a = clamp((now - G.msgT) / 200, 0, 1); ctx.globalAlpha = a; ctx.font = 'bold 17px sans-serif';
    const tw = Math.min(W - 30, ctx.measureText(G.msg).width + 40), y = H - UI.bottom - 22;
    ctx.fillStyle = 'rgba(8,14,50,.88)'; roundRect(W / 2 - tw / 2, y - 22, tw, 44, 22); ctx.fill();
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
  const a = clamp((now - G.winT) / 420, 0, 1); if (a <= 0) return;
  // কার্ড আসার পর উপর থেকে কনফেটির বৃষ্টি
  if (a >= 1 && now - (G.rainT || 0) > 110 && G.particles.length < 260) { G.rainT = now;
    for (let i = 0; i < 4; i++) G.particles.push({ x: Math.random() * W, y: -10, vx: (Math.random() - .5) * 1.5, vy: 1.5 + Math.random() * 2, g: .03, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: PALETTE[Math.floor(Math.random() * 9)], s: 6 + Math.random() * 5, life: 1, decay: .004 }); }
  ctx.fillStyle = `rgba(5,10,35,${.6 * a})`; ctx.fillRect(0, 0, W, H);
  const s = easeOutBack(a), cw = Math.min(W - 44, 340), ch = 330, x = W / 2 - cw / 2, y = H / 2 - ch / 2;
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
  // আলোর রশ্মি
  ctx.save(); ctx.translate(W / 2, y + 120); ctx.rotate(now * 0.0004);
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = 'rgba(255,220,120,.07)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-26, -260); ctx.lineTo(26, -260); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  const cg = ctx.createLinearGradient(0, y, 0, y + ch); cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, '#e8eefc');
  ctx.fillStyle = cg; roundRect(x, y, cw, ch, 30); ctx.fill();
  const hg = ctx.createLinearGradient(0, y, 0, y + 80); hg.addColorStop(0, '#6f97ff'); hg.addColorStop(1, '#2f5fe6');
  ctx.fillStyle = hg; roundRect(x, y, cw, 80, 30); ctx.fill(); ctx.fillRect(x, y + 44, cw, 36);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 32px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(G.stars === 3 ? 'অসাধারণ!' : G.stars === 2 ? 'দারুণ!' : 'শাবাশ!', W / 2, y + 42);
  for (let i = 0; i < 3; i++) {
    const t0 = G.winT + 350 + i * 260, d = clamp((now - t0) / 320, 0, 1);
    if (d > 0 && !G['st' + i]) { G['st' + i] = true; if (i < G.stars) play('land', 0.8, 0.9 + i * 0.2); }
    const big = i === 1 ? 40 : 32, cx = W / 2 + (i - 1) * 84, cy = y + 140 - (i === 1 ? 12 : 0);
    drawStar(cx, cy, big, '#d9e0ee');
    if (i < G.stars && d > 0) { ctx.save(); ctx.translate(cx, cy); ctx.scale(easeOutBack(d), easeOutBack(d)); ctx.rotate((1 - d) * 1.2);
      drawStar(0, 0, big, '#ffc21a'); drawStar(-big * .12, -big * .14, big * .45, 'rgba(255,255,255,.45)'); ctx.restore(); }
  }
  ctx.fillStyle = '#41506e'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('লেভেল ' + bn(G.level) + ' শেষ!', W / 2, y + 205);
  ctx.fillStyle = '#7a86a0'; ctx.font = '15px sans-serif'; ctx.fillText('চাল: ' + bn(G.moves) + (G.hintsUsed ? '  •  সাহায্য: ' + bn(G.hintsUsed) : ''), W / 2, y + 232);
  const pulse = 1 + Math.sin(now * 0.006) * 0.035;
  const bx = W / 2 - 115, by = y + ch - 76;
  ctx.save(); ctx.translate(W / 2, by + 29); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -(by + 29));
  ctx.fillStyle = '#23913f'; roundRect(bx, by + 5, 230, 58, 29); ctx.fill();
  const bg2 = ctx.createLinearGradient(0, by, 0, by + 58); bg2.addColorStop(0, '#6ee68f'); bg2.addColorStop(1, '#2fbf56');
  ctx.fillStyle = bg2; roundRect(bx, by, 230, 58, 29); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.fillText('পরের লেভেল ▶', W / 2, by + 30);
  ctx.restore(); ctx.restore();
  G.nextBtn = { x: bx, y: by, w: 230, h: 58 };
}

/* ---------- শুরুর পর্দা ---------- */
function menuCards() {
  const cw = Math.min(W - 40, 380), ch = 96, x = W / 2 - cw / 2;
  return PLAYERS.map((p, i) => ({ i, x, y: H * 0.585 + i * (ch + 18), w: cw, h: ch }));
}
function drawMenu(now) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // শিরোনাম
  const ty = H * 0.1 + Math.sin(now * 0.002) * 3;
  ctx.font = 'bold 38px sans-serif'; ctx.lineWidth = 8; ctx.strokeStyle = '#1a1f5c'; ctx.strokeText('My Nut Bolt', W / 2, ty);
  const tg = ctx.createLinearGradient(0, ty - 20, 0, ty + 20); tg.addColorStop(0, '#fff6b0'); tg.addColorStop(1, '#ffb21a');
  ctx.fillStyle = tg; ctx.fillText('My Nut Bolt', W / 2, ty);
  ctx.font = 'bold 22px sans-serif'; ctx.strokeText('GAME', W / 2, ty + 34); ctx.fillStyle = '#8fd0ff'; ctx.fillText('GAME', W / 2, ty + 34);
  for (const c of menuCards()) {
    const p = PLAYERS[c.i], bob = Math.sin(now * 0.003 + c.i * 1.5) * 2;
    const press = G.press === 'card' + c.i && now - G.pressT < 150 ? .95 : 1;
    ctx.save(); ctx.translate(c.x + c.w / 2, c.y + c.h / 2 + bob); ctx.scale(press, press); ctx.translate(-(c.x + c.w / 2), -(c.y + c.h / 2));
    ctx.fillStyle = 'rgba(0,0,30,.35)'; roundRect(c.x, c.y + 6, c.w, c.h, 26); ctx.fill();
    const g = ctx.createLinearGradient(c.x, c.y, c.x + c.w, c.y + c.h); g.addColorStop(0, p.c1); g.addColorStop(1, p.c2);
    ctx.fillStyle = g; roundRect(c.x, c.y, c.w, c.h, 26); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; roundRect(c.x + 8, c.y + 6, c.w - 16, c.h * 0.4, 20); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(c.x + 52, c.y + c.h / 2, 33, 0, 7); ctx.fill();
    ctx.font = '40px sans-serif'; ctx.fillText(p.emoji, c.x + 52, c.y + c.h / 2 + 2);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif'; ctx.fillText(p.name, c.x + 98, c.y + c.h / 2 - 14);
    ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillText('লেভেল ' + bn(playerLevel(c.i)) + '  •  ' + p.tag, c.x + 98, c.y + c.h / 2 + 15);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(c.x + c.w - 40, c.y + c.h / 2, 22, 0, 7); ctx.fill();
    ctx.fillStyle = p.c2; ctx.beginPath(); ctx.moveTo(c.x + c.w - 46, c.y + c.h / 2 - 10); ctx.lineTo(c.x + c.w - 30, c.y + c.h / 2); ctx.lineTo(c.x + c.w - 46, c.y + c.h / 2 + 10); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // সাউন্ড বাটন ও নিচের লেখা
  const sb = { x: W / 2, y: H - 70, r: 24 };
  ctx.save(); ctx.translate(sb.x, sb.y); hexButton(sb.r, false); drawIcon('sound', 0, 0, sb.r * 1.05, '#fff'); ctx.restore();
  ctx.font = '13px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillText('কোনো অ্যাড নেই  •  ইন্টারনেট লাগে না', W / 2, H - 30);
  G.menuSound = sb;
}

/* ---------- মূল লুপ ---------- */
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 16.67, 0, 3); last = now;
  stepAnims(now); stepParticles(dt);
  if (G.sel >= 0) G.selT = Math.min(1, G.selT + .075 * dt); else G.selT = 0;
  drawBG(now);
  if (G.mode === 'menu') updateShowcase(now); else update3D(now, dt);
  renderer.render(scene, camera);
  ctx.clearRect(0, 0, W, H);
  if (G.mode === 'menu') { drawParticles(); drawMenu(now); }
  else { drawHint(now); drawParticles(); drawUI(now); if (G.won) drawWin(now); }
  requestAnimationFrame(frame);
}

/* ---------- ছোঁয়া ---------- */
function onTap(x, y) {
  audio();
  if (G.mode === 'menu') {
    if (G.menuSound && Math.hypot(x - G.menuSound.x, y - G.menuSound.y) < 34) { soundOn = !soundOn; store.set('bp_sound', soundOn); SFX.click(); return; }
    for (const c of menuCards()) if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) {
      G.press = 'card' + c.i; G.pressT = performance.now(); SFX.click();
      setTimeout(() => { G.player = c.i; startLevel(playerLevel(c.i)); }, 160); return;
    }
    return;
  }
  if (G.intro && performance.now() - G.introT < 600) return;
  if (G.won) { const b = G.nextBtn; if (performance.now() > G.winT + 400 && b && x > b.x && x < b.x + b.w && y > b.y - 10 && y < b.y + b.h + 10) { SFX.click(); ['st0','st1','st2'].forEach(k => G[k] = false); startLevel(G.level + 1); } return; }
  for (const b of buttons()) if (Math.hypot(x - b.x, y - b.y) < b.r + 14) { G.press = b.id; G.pressT = performance.now(); b.on(); return; }
  if (G.anims.length) return;
  const i = boltHit(x, y);
  if (i < 0) { if (G.sel >= 0) { G.sel = -1; SFX.drop(); } return; }
  if (i === G.bolts.length) { addBolt(); G.sel = -1; return; }   // আবছা বোল্ট চাপলে চালু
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
  buildBG(); if (G.mode === 'menu') fitShowcase(); else if (G.bolts.length) relayout();
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (AC) { document.hidden ? AC.suspend() : AC.resume(); } });

/* ---------- টেস্টের হুক ---------- */
window.BP = {
  G, startLevel, solve, trueState, onTap, canMove, hint, goMenu, setPlayer: p => { G.player = p; },
  boltPoint: i => { const b = boltScreen(i); return { x: b.x, y: b.mid }; },
  busy: () => G.anims.length > 0
};

world.visible = false; showcase.visible = true; resize(); requestAnimationFrame(frame);
