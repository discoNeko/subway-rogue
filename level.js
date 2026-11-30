// 階の構築(グリッド → メッシュ)と毎フレーム更新
import * as THREE from 'three';
import * as PR from './props.js';
import {
  WALL, FLOOR, TRACK, DOWN, UP, VOID, DEPTH, GOAL, DIRS, Z, CH_OF, LINES, STATIONS, anomalyOf, glitch,
  tAt, inb, wellLocal, isEntry, wallRuns, rand, randi, pick, clamp, shuffle,
} from './grid.js';
import { layoutFloor } from './layout.js';
import { planFloor, buildDescents } from './descents.js';
const { box, plane, lam, bas, texMat, canvasTex } = PR;

export { WALL, FLOOR, TRACK, DOWN, UP, VOID, DEPTH, GOAL, glitch, wellLocal, isEntry };

// ===== 自販機の商品 =====
const ITEMS = [
  { name: '天然水', price: 100, col: '#7ec8ff', fx: (s) => { s.water += 30; return '冷たい水が喉を通る。'; } },
  { name: '麦茶', price: 120, col: '#c98a3a', fx: (s) => { s.water += 40; return '香ばしい。'; } },
  { name: 'コーンスープ', price: 130, col: '#f2c94c', fx: (s) => { s.water += 20; return '粒が最後まで出てこない…'; } },
  { name: 'おしるこ', price: 130, col: '#7a2e2e', fx: (s) => { s.water += 5; return '甘い。かえって喉が渇く。'; } },
  { name: 'エナドリ', price: 200, col: '#3ddc84', fx: (s) => { s.water += 15; s.boost = 40; return '足が軽い。(40秒 早歩き)'; } },
  { name: '構内図サイダー', price: 100, col: '#4ab4ff', fx: (s, L) => { L.showBoards = true; L.mapDirty = true; return '缶の裏に、構内図のある場所が書いてあった。(地図に印)'; } },
  { name: '謎の缶', price: 150, col: '#9b59b6', fx: (s, L) => {
      const r = Math.random();
      if (r < 0.4) { L.explored.fill(1); L.mapDirty = true; return '缶の裏に構内図が印刷されていた。'; }
      if (r < 0.8) { s.water += 50; return '…当たりの味がした。'; }
      s.water -= 10; return 'ぬるい。'; } },
];
const WEIRD = [
  { name: 'あたたかい水', price: 100, col: '#ffb07e', fx: (s) => { s.water += 30; return '…体温と同じ温度だった。'; } },
  { name: 'きのう', price: 120, col: '#cccccc', fx: (s) => { s.water += 35; return '飲んだ覚えのある味がする。'; } },
  { name: '　', price: 0, col: '#222222', fx: (s) => { s.water += 20; return '名前のない缶。中身は水だった、と思う。'; } },
  { name: 'しずく緑茶', price: 130, col: '#2f7a3a', fx: (s) => { s.water += 40; return '広告で見た味がする。'; } },
];
const ODD_ADS = [
  { bg: ['#f4f4f4', '#f4f4f4'], t: '　', s: '　', a: '#f4f4f4', shape: 'none', dark: true },
  { bg: ['#101010', '#202020'], t: 'あなたはもう降りましたか', s: 'お降りの際は', a: '#555', shape: 'none' },
  { bg: ['#fff6dc', '#ffd98a'], t: 'ゆずって、ゆずって、ゆずって。', s: '地下鉄マナーキャンペーン', a: '#e0601a', shape: 'sun', dark: true },
  { bg: ['#0e3b5c', '#1d7fa8'], t: '終点は、まだです。', s: '地下鉄で行く', a: '#ffd27a', shape: 'sun' },
  { bg: ['#202020', '#3a3a3a'], t: '三度目は、ちがう道。', s: '', a: '#888', shape: 'none' },
];
const EXIT_NAMES = ['市役所前', '中央公園', '北口商店街', '市立美術館', '県庁通り', '旧市場', 'バスターミナル', '大学病院', '運河通り', '時計塔広場'];

export function heightAt(L, x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  if (i < 0 || j < 0 || i >= L.W || j >= L.Hh) return 0;
  const tt = L.t[j * L.W + i];
  if (tt === DOWN || tt === UP) {
    const wl = L.wells[L.well[j * L.W + i]];
    return (wl.kind === 'down' ? -1 : 1) * DEPTH * clamp(wellLocal(wl, x, z).t, 0, 1);
  }
  if (tt === TRACK) return -1.2;
  return 0;
}

function disposeGroup(grp) {
  grp.traverse((o) => {
    if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (m.userData.keep) return; m.map && m.map.dispose(); m.dispose();
    });
  });
}

export function buildLevel(f, scene, prev) {
  if (prev) { scene.remove(prev.group); disposeGroup(prev.group); }
  const A = anomalyOf(f);
  const G = layoutFloor(f, A);
  const plan = planFloor(G, f, A);
  const group = new THREE.Group(); scene.add(group);
  const line = LINES[(f * 3) % LINES.length], nextLine = LINES[((f + 1) * 3) % LINES.length];
  const st = { ...STATIONS[(f - 1) % STATIONS.length], code: `${line.name[0]}${String(f).padStart(2, '0')}` };
  const chAt = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    if (!inb(G, i, j)) return 3.2;
    const tt = G.t[j * G.W + i];
    if (tt === DOWN || tt === UP) return G.wells[G.well[j * G.W + i]].CH;
    return CH_OF(G.zone[j * G.W + i] || Z.CORRIDOR);
  };
  const L = {
    floor: f, A, CH: 4.8, W: G.W, Hh: G.Hh, t: G.t, well: G.well, wells: G.wells, block: G.block, zone: G.zone,
    group, line, nextLine, station: st, spawn: G.spawn, gates: G.gates, staff: G.staff, chAt, plan,
    obstacles: [], vendings: [], coins: [], portals: [], pois: [], trains: [], leds: [], clocks: [], walkways: [],
    escalators: [], flickers: [], events: [], explored: new Uint8Array(G.W * G.Hh), mapDirty: true, chimeSpots: [], triggers: [],
    blockNames: G.placed, blockRects: G.occupied.filter((r) => r.id), vendItems: ITEMS, swings: [], mapBoards: [], goalMarks: [], boardRedraws: [],
    lowBars: [], wetZones: [],
  };
  const usedLabels = new Set(G.wells.map((w) => w.label).filter(Boolean));
  let exN = 1;
  for (const wl of G.wells) if (wl.role === 'exit') {
    while (!wl.label) { const lb = `A${exN++}`; if (!usedLabels.has(lb)) { wl.label = lb; usedLabels.add(lb); } }
    wl.dest = wl.dest || pick(EXIT_NAMES);
  }
  L.endlessAd = pick(PR.ADS);
  const dummy = new THREE.Object3D();

  // ---- 床・天井 ----
  const floorCells = [], trackCells = [], ceilCells = [];
  for (let z = 0; z < G.Hh; z++) for (let x = 0; x < G.W; x++) {
    const tt = G.t[z * G.W + x];
    if (tt === FLOOR) floorCells.push([x, z]);
    if (tt === TRACK) trackCells.push([x, z]);
    if (tt === FLOOR || tt === TRACK || tt === DOWN) ceilCells.push([x, z]);
  }
  const fGeo = new THREE.PlaneGeometry(1, 1); fGeo.rotateX(-Math.PI / 2);
  const fMesh = new THREE.InstancedMesh(fGeo, new THREE.MeshLambertMaterial({ map: PR.floorTex() }), floorCells.length);
  const col = new THREE.Color();
  floorCells.forEach(([x, z], k) => {
    dummy.position.set(x + 0.5, 0, z + 0.5); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); fMesh.setMatrixAt(k, dummy.matrix);
    let n = 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (tAt(G, x + dx, z + dz) === WALL) n++;
    const zn = G.zone[z * G.W + x];
    const base = zn === Z.OLD ? 0.7 : zn === Z.FLOOD ? 0.62 : zn === Z.BACKYARD ? 0.8 : zn === Z.WORKS ? 0.85 : 1;
    col.setScalar(Math.max(0.6, base - n * 0.07)); fMesh.setColorAt(k, col);
  });
  group.add(fMesh);
  if (trackCells.length) {
    const tMesh = new THREE.InstancedMesh(fGeo.clone(), new THREE.MeshLambertMaterial({ map: PR.trackTex() }), trackCells.length);
    trackCells.forEach(([x, z], k) => { dummy.position.set(x + 0.5, -1.2, z + 0.5); dummy.updateMatrix(); tMesh.setMatrixAt(k, dummy.matrix); });
    group.add(tMesh);
  }
  const cGeo = new THREE.PlaneGeometry(1, 1); cGeo.rotateX(Math.PI / 2);
  const cMesh = new THREE.InstancedMesh(cGeo, new THREE.MeshLambertMaterial({ map: PR.ceilTex() }), ceilCells.length);
  ceilCells.forEach(([x, z], k) => { dummy.position.set(x + 0.5, chAt(x + 0.5, z + 0.5), z + 0.5); dummy.updateMatrix(); cMesh.setMatrixAt(k, dummy.matrix); });
  group.add(cMesh);

  // ---- 壁面 ----
  const wallMats = new Map();
  const wallMat = (ch) => {
    if (!wallMats.has(ch)) { const m = new THREE.MeshLambertMaterial({ map: PR.wallTex(line.color, ch) }); m.color.lerp(new THREE.Color(0xc8d8b8), A * 0.6); wallMats.set(ch, m); }
    return wallMats.get(ch);
  };
  const buckets = new Map();
  const face = (key, makeMat, h, yc, x, z, nx, nz) => {
    let b = buckets.get(key);
    if (!b) { b = { mat: makeMat(), h, yc, list: [] }; buckets.set(key, b); }
    b.list.push([x, z, nx, nz]);
  };
  const tall = (h, base) => () => new THREE.MeshLambertMaterial({ map: PR.tallTex(base, h) });
  const railEdges = [];
  for (const wl of G.wells) if (wl.kind === 'down') wl.ext = extLen(G, wl);
  for (let z = 0; z < G.Hh; z++) for (let x = 0; x < G.W; x++) {
    const tt = G.t[z * G.W + x]; if (tt === WALL) continue;
    const ch = chAt(x + 0.5, z + 0.5);
    for (const [sx, sz] of DIRS) {
      const nx = x + sx, nz = z + sz, nt = tAt(G, nx, nz);
      const bx = x + 0.5 + sx * 0.5, bz = z + 0.5 + sz * 0.5;
      if (tt === FLOOR) {
        const nwl = (nt === UP || nt === DOWN) ? G.wells[G.well[nz * G.W + nx]] : null;
        const entry = nwl && isEntry(nwl, nx, nz, -sx, -sz);
        if (nt === WALL || (nt === UP && !entry)) face('wall' + ch, () => wallMat(ch), ch, ch / 2, bx, bz, -sx, -sz);
        else if (nt === TRACK) face('edge', () => lam(0x6e6b66), 1.2, -0.6, bx, bz, sx, sz);
        else if (nt === FLOOR || entry) {
          const nch = nt === FLOOR ? chAt(nx + 0.5, nz + 0.5) : nwl.CH;
          if (nch < ch - 0.01) face(`hdr${nch}_${ch}`, tall(ch - nch, '#b8bab4'), ch - nch, (ch + nch) / 2, bx, bz, -sx, -sz);
        }
      } else if (tt === TRACK) {
        if (nt === WALL) face('trackwall' + ch, tall(ch + 1.2, '#7d817c'), ch + 1.2, (ch - 1.2) / 2, bx, bz, -sx, -sz);
      } else if (tt === DOWN) {
        const wl = G.wells[G.well[z * G.W + x]], wch = wl.CH;
        if (wl.ext && sx === wl.dir[0] && sz === wl.dir[1]) { /* 突き当たりは buildWell が先の通路として描く */ }
        else if (nt === WALL || nt === UP || nt === TRACK || nt === VOID || (nt === DOWN && G.well[nz * G.W + nx] !== wl.id)) face('dtall' + wch, tall(wch + DEPTH + 0.5, '#a9ada6'), wch + DEPTH + 0.5, (wch - DEPTH - 0.5) / 2, bx, bz, -sx, -sz);
        else if (nt === FLOOR && !isEntry(wl, x, z, sx, sz)) {
          face('dlow', tall(DEPTH + 0.5, '#8d918b'), DEPTH + 0.5, -(DEPTH + 0.5) / 2, bx, bz, -sx, -sz);
          railEdges.push([bx, bz, sx, sz]);
        } else if (nt === FLOOR && wl.sealed) railEdges.push([bx, bz, sx, sz]);
      } else if (tt === UP) {
        const wl = G.wells[G.well[z * G.W + x]], wch = wl.CH;
        if (nt !== FLOOR || !isEntry(wl, x, z, sx, sz)) {
          if (!(nt === UP && G.well[nz * G.W + nx] === wl.id)) face('utall' + wch, tall(wch + DEPTH + 1.2, '#b3b6b0'), wch + DEPTH + 1.2, (wch + DEPTH + 1.2) / 2, bx, bz, -sx, -sz);
        }
      } else if (tt === VOID) {
        if (nt === FLOOR) { face('vlow', tall(10, '#8d918b'), 10, -5, bx, bz, -sx, -sz); railEdges.push([bx, bz, sx, sz]); }
        else if (nt === WALL) face('vtall', tall(13.8, '#9a9e98'), 13.8, -3.1, bx, bz, -sx, -sz);
      }
    }
  }
  for (const b of buckets.values()) {
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, b.h), b.mat, b.list.length);
    b.list.forEach(([x, z, nx, nz], k) => { dummy.position.set(x, b.yc, z); dummy.rotation.set(0, Math.atan2(nx, nz), 0); dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix); });
    group.add(m);
  }
  for (const [bx, bz, sx] of railEdges) {
    const ax = sx === 0;
    box(group, ax ? 1 : 0.04, 1.0, ax ? 0.04 : 1, PR.glass, bx, 0.5, bz);
    box(group, ax ? 1 : 0.07, 0.06, ax ? 0.07 : 1, lam(0xb8bcc0), bx, 1.03, bz);
    L.obstacles.push({ x: bx, z: bz, hx: ax ? 0.5 : 0.06, hz: ax ? 0.06 : 0.5 });
  }

  // ---- 蛍光灯 ----
  const lightCol = new THREE.Color(0xf4f8ff).lerp(new THREE.Color(0xd8ffd0), A * 0.7);
  const steady = [], flick = [], warm = [];
  for (const r of G.rects) {
    const long = r.w >= r.h, L1 = long ? r.w : r.h, S1 = long ? r.h : r.w;
    const rows = Math.max(1, Math.round(S1 / 5));
    // 無限回廊だけは1本も切れていない
    const broken = r.zone === Z.ENDLESS ? -1 : r.zone === Z.OLD ? 0.55 : r.zone === Z.FLOOD ? 0.3 : r.zone === Z.BACKYARD ? 0.25 : 0.02;
    const flickP = r.zone === Z.ENDLESS ? -1 : r.zone === Z.BACKYARD || r.zone === Z.OLD || r.zone === Z.FLOOD ? 0.2 : 0.01;
    for (let i = 0; i < rows; i++) {
      const off = S1 * (i + 0.5) / rows;
      for (let s = 1.2; s < L1 - 0.6; s += 2.4) {
        const x = long ? r.x0 + s : r.x0 + off, z = long ? r.z0 + off : r.z0 + s;
        const tt = tAt(G, Math.floor(x), Math.floor(z));
        if (tt !== FLOOR && tt !== DOWN) continue;
        if (Math.random() < broken + A * 0.18) continue;
        const fx = [x, z, long ? Math.PI / 2 : 0, chAt(x, z)];
        if (r.zone === Z.WORKS) warm.push(fx);
        else (Math.random() < flickP + A * 0.08 ? flick : steady).push(fx);
      }
    }
  }
  const lMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.07, 1.25), new THREE.MeshBasicMaterial({ color: lightCol }), Math.max(1, steady.length));
  steady.forEach(([x, z, r, ch], k) => { dummy.position.set(x, ch - 0.04, z); dummy.rotation.set(0, r, 0); dummy.updateMatrix(); lMesh.setMatrixAt(k, dummy.matrix); });
  group.add(lMesh);
  for (const [x, z, r, ch] of flick) {
    const m = box(group, 0.26, 0.07, 1.25, new THREE.MeshBasicMaterial({ color: lightCol }), x, ch - 0.04, z); m.rotation.y = r;
    L.flickers.push({ mesh: m, t: Math.random() * 5 });
  }
  for (const [x, z, , ch] of warm) {   // 工事中の仮設照明
    box(group, 0.02, 0.4, 0.02, lam(0x222222), x, ch - 0.2, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), bas(0xffd890)); bulb.position.set(x, ch - 0.45, z); group.add(bulb);
  }

  // ---- 吹き抜け(階段・エスカレーター)----
  for (const wl of G.wells) buildWell(L, wl, f, A);

  // ---- 案内サイン ----
  const targets = [];
  for (const wl of G.wells) {
    const ex = wl.ox - wl.dir[0] * 1.2, ez = wl.oz - wl.dir[1] * 1.2;
    if (wl.kind === 'down' && wl.style === 'normal') {
      if (wl.b11) targets.push({ x: ex, z: ez, pri: 3, badge: { text: 'B11F', bg: '#222', fg: '#fff', round: true }, text: '立入禁止', sub: '' });
      else targets.push({ x: ex, z: ez, pri: 0, badge: { text: `B${f + 1}F`, bg: wl.sealed ? '#777' : nextLine.color, fg: '#fff', round: true }, text: wl.sealed ? '点検中' : nextLine.name, sub: '下りエスカレーター' });
    } else if (wl.role === 'exit') targets.push({ x: ex, z: ez, pri: 1, badge: { text: wl.label, bg: '#ffd400', fg: '#111' }, text: '出口', sub: wl.dest });
    else if (wl.role === 'arrive') targets.push({ x: ex, z: ez, pri: 2, badge: { text: '↑', bg: '#8a9099', fg: '#fff' }, text: f === 1 ? '地上' : `B${f - 1}F`, sub: '上り' });
  }
  for (const sp of G.signSpots) hangingSign(L, G, sp, targets, chAt(sp.x, sp.z), A);
  for (const wl of G.wells) if (wl.style === 'normal') entrySign(L, wl, f, A);

  // ---- ブロック固有の設備 ----
  const T = toolkit(L, G, A);
  for (const fn of G.decos) fn(L, T);
  G.platforms.forEach((pl) => buildPlatform(L, G, pl, f, A));
  for (const v of G.voids) buildVoid(L, v);
  for (const wk of G.walkways) buildWalkway(L, wk, A);
  for (const c of G.clocks) buildClock(L, c, chAt(c.x, c.z));
  for (const p of G.doors) closedDoor(L, p, A);

  // ---- 下り口の仕掛け ----
  buildDescents(L, G, plan);

  // ---- 壁沿いの小物 ----
  const noProp = new Uint8Array(G.W * G.Hh);
  const mark = (x, z) => { if (inb(G, x, z)) noProp[z * G.W + x] = 1; };
  for (const wl of G.wells) {
    if (wl.kind === 'down') for (let z = wl.z0 - 1; z <= wl.z0 + wl.h; z++) for (let x = wl.x0 - 1; x <= wl.x0 + wl.w; x++) mark(x, z);
    const half = wl.wid / 2 + 1;
    for (let d = 0.5; d < 3; d += 1) for (let s = -half; s <= half; s += 1) mark(Math.floor(wl.ox - wl.dir[0] * d + wl.lx * s), Math.floor(wl.oz - wl.dir[1] * d + wl.lz * s));
  }
  for (const i of plan.reserved) noProp[i] = 1;
  for (const g of G.gates) for (let a = Math.floor(g.lo) - 2; a < g.hi + 2; a++) for (let b = -4; b <= 4; b++) mark(Math.floor(g.axis === 'x' ? g.pos + b : a), Math.floor(g.axis === 'x' ? a : g.pos + b));
  for (const p of G.doors) for (let b = -1; b <= 1; b++) mark(Math.floor(p.x - p.dir[0] * 0.5 + (p.dir[0] ? 0 : b)), Math.floor(p.z - p.dir[1] * 0.5 + (p.dir[1] ? 0 : b)));
  if (G.spawn) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) mark(Math.floor(G.spawn.x) + dx, Math.floor(G.spawn.z) + dz);
  // 券売機・窓口の前など、ブロックが空けておきたい範囲
  for (const c of G.clear) for (let z = c.z0; z < c.z0 + c.h; z++) for (let x = c.x0; x < c.x0 + c.w; x++) mark(x, z);
  placeLowBars(L, G, noProp, chAt);
  placeWetFloors(L, G, noProp);
  placeMapBoards(L, G, noProp);
  decorateWalls(L, G, noProp, A, chAt);
  buildHallBenches(L, G);
  buildTactile(L, G);

  // ---- 小銭 ----
  const coinGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.02, 18);
  const coinCells = floorCells.filter(([x, z]) => !noProp[z * G.W + x] && !G.block[z * G.W + x]);
  for (let k = 0; k < randi(5, 9) && coinCells.length; k++) {
    const [x, z] = pick(coinCells);
    if (Math.hypot(x - G.spawn.x, z - G.spawn.z) < 4) continue;
    const val = pick([10, 10, 50, 100, 100, 500]);
    const m = new THREE.Mesh(coinGeo, new THREE.MeshLambertMaterial({ color: val === 500 ? 0xe8d9a0 : val === 10 ? 0xb06a3b : 0xd8d8d8, emissive: 0x222200 }));
    m.position.set(x + rand(0.2, 0.8), 0.012, z + rand(0.2, 0.8)); m.rotation.y = Math.random() * 6;
    group.add(m); L.coins.push({ mesh: m, val, x: m.position.x, z: m.position.z });
  }

  // ---- 人の出入り口 ----
  for (const wl of G.wells) {
    if (wl.sealed || wl.style !== 'normal') continue;
    const far = wl.len - 0.7;
    L.portals.push({ x: wl.ox + wl.dir[0] * far, z: wl.oz + wl.dir[1] * far, active: () => true, well: wl });
    if (wl.kind === 'down') L.chimeSpots.push({ x: wl.ox - wl.dir[0] * 0.5, z: wl.oz - wl.dir[1] * 0.5 });
  }
  L.floorCells = floorCells;
  return L;
}

// ===== 吹き抜け =====
function escTex() {
  const t = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#5a5f63'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 4) { g.fillStyle = '#7f858a'; g.fillRect(x, 0, 2, h); }
    g.fillStyle = '#e8c200'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
    g.fillStyle = '#25282b'; g.fillRect(w - 3, 0, 3, h);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function buildWell(L, wl, f, A) {
  const grp = new THREE.Group(); grp.position.set(wl.ox, 0, wl.oz); grp.rotation.y = wl.r; L.group.add(grp);
  const sg = wl.kind === 'down' ? -1 : 1, len = wl.len, wid = wl.wid, D = DEPTH, CH = wl.CH;
  const Ls = Math.hypot(len, D), ang = Math.atan2(sg * D, len);
  const slope = (w, h, d, mat, yOff, v) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(len / 2, sg * D / 2 + yOff, v); m.rotation.z = ang; grp.add(m); return m; };
  if (wl.ext) buildWellExt(grp, wl);
  const stepMat = lam(wl.style === 'narrow' ? 0x77796f : 0xa3a59f), noseMat = lam(0xe0b400), narrowNose = lam(0x8f7d3a);
  const steps = (v0, v1) => {
    const N = Math.round(len / 0.38), sw = v1 - v0, vc = (v0 + v1) / 2;
    for (let k = 0; k < N; k++) {
      const u0 = k * len / N, u1 = (k + 1) * len / N;
      const top = sg * D * (k + 1) / N, bottom = sg < 0 ? -D - 0.4 : 0;
      const s = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, Math.abs(top - bottom), sw), stepMat);
      s.position.set((u0 + u1) / 2, (top + bottom) / 2, vc); grp.add(s);
      // 段鼻(細い階段も、平らな床に見えないよう暗めの段鼻をつける)
      box(grp, 0.05, 0.012, sw, wl.style === 'narrow' ? narrowNose : noseMat, sg < 0 ? u1 - 0.03 : u0 + 0.03, top + 0.006, vc);
    }
  };
  if (wl.style === 'ramp') {
    const t = PR.floorTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Ls, wid);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(Ls, 0.1, wid), new THREE.MeshLambertMaterial({ map: t }));
    ramp.position.set(len / 2, sg * D / 2 - 0.05, 0); ramp.rotation.z = ang; grp.add(ramp);
    // 点字ブロックが途中で途切れる
    for (let u = 0.5; u < len * 0.35; u += 1) box(grp, 1, 0.01, 0.3, lam(0xe9b800), u, sg * D * u / len + 0.006, 0);
    return;
  }
  if (wl.style === 'narrow') {
    steps(-wid / 2, wid / 2);
    slope(Ls, 0.04, 0.04, lam(0x888888), 0.85, wid / 2 - 0.05);
    return;
  }
  const v0 = -wid / 2 + 1.45;
  steps(v0, wid / 2);
  const vE = -wid / 2 + 0.72;
  const tex = escTex(); tex.repeat.set(Ls / 0.4, 1);
  const esc = new THREE.Mesh(new THREE.BoxGeometry(Ls, 0.06, 1.0), new THREE.MeshLambertMaterial({ map: tex }));
  esc.position.set(len / 2, sg * D / 2, vE); esc.rotation.z = ang; grp.add(esc);
  const flow = wl.kind === 'down' ? -1 : 1;
  L.escalators.push({ tex, speed: flow * 0.75 / 0.4 });
  for (const vv of [vE - 0.56, vE + 0.56]) {
    slope(Ls, 0.85, 0.03, PR.glass, 0.55, vv);
    slope(Ls, 0.08, 0.11, lam(0x151515), 1.0, vv);
    slope(Ls, 0.3, 0.05, lam(0xb8bcc0), 0.15, vv);
  }
  slope(Ls, 0.05, 0.05, lam(0xb8bcc0), 0.9, wid / 2 - 0.1);
  box(grp, 0.9, 0.01, 1.0, lam(0x3d4145), -0.1, 0.006, vE);
  if (sg > 0) {
    // 吹き抜けの壁面と同じ位置に重なるとちらつくので、少し内側に縮める
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(len - 0.06, D + 1.4, wid - 0.06), new THREE.MeshLambertMaterial({ color: 0x55585c, side: THREE.BackSide }));
    shaft.position.set(len / 2, CH + (D + 1.4) / 2 - 0.02, 0); grp.add(shaft);
    plane(grp, wid, 2.2, bas(wl.role === 'exit' ? 0x9fb4c8 : 0xf2ead2), len - 0.05, D + 1.3, 0, -Math.PI / 2);
  } else {
    plane(grp, Math.min(3, wid - 0.4), 0.8, texMat(384, 100, (g, w, h) => {
      g.fillStyle = wl.sealed ? '#111' : L.nextLine.color; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; g.font = `bold 60px ${PR.FONT}`; g.textAlign = 'center';
      g.fillText(wl.b11 ? 'B11F' : `B${f + 1}F`, w / 2, 74);
    }), len - 0.04, wl.ext ? -D + EXT_CH + 0.5 : -D + 2.0, 0, -Math.PI / 2);
    if (wl.sealed) {
      for (const vv of [-wid / 4, wid / 4]) {
        const bar = new THREE.Group(); bar.position.set(-0.4, 0, vv); grp.add(bar);
        box(bar, 0.05, 0.9, wid / 2 - 0.1, lam(0xffcc00), 0, 0.6, 0);
        plane(bar, 1.3, 0.3, texMat(256, 60, (g, w, h) => { g.fillStyle = '#ffcc00'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `bold 34px ${PR.FONT}`; g.textAlign = 'center'; g.fillText(wl.sealText || '立入禁止', w / 2, 44); }), -0.03, 0.7, 0, -Math.PI / 2);
      }
    }
  }
}

// 下り階段の先の通路(見た目だけ)。階段を下り切る前に階が切り替わるので歩けなくてよい
const EXT_CH = 2.6, EXT_MAX = 14;
function extLen(G, wl) {
  const [dx, dz] = wl.dir, half = Math.ceil(wl.wid / 2) + 1;
  const cx = wl.ox + dx * wl.len, cz = wl.oz + dz * wl.len;   // 突き当たりの辺の中心
  let n = 0;
  for (; n < EXT_MAX; n++) {
    for (let s = -half; s < half; s++) {
      const x = Math.floor(cx + dx * (n + 0.5) + (dx ? 0 : s + 0.5)), z = Math.floor(cz + dz * (n + 0.5) + (dz ? 0 : s + 0.5));
      // 地上の床より下まで伸びる物(他の吹き抜け・穴)とぶつかる手前で止める
      if (!inb(G, x, z) || x < 1 || z < 1 || x >= G.W - 1 || z >= G.Hh - 1) return n >= 3 ? n : 0;
      const tt = G.t[z * G.W + x];
      if (tt === DOWN || tt === VOID) return n >= 3 ? n : 0;
    }
  }
  return n;
}
function buildWellExt(grp, wl) {
  const len = wl.len, wid = wl.wid, D = DEPTH, E = wl.ext, top = -D + EXT_CH;
  // 階段の天井と通路の天井の段差
  plane(grp, wid, wl.CH - top, lam(0xa9ada6), len, (wl.CH + top) / 2, 0, -Math.PI / 2);
  for (let i = 0; i < E; i++) {
    const k = Math.max(0.04, 1 - Math.pow((i + 0.5) / E, 0.8) * 0.96);   // 奥ほど暗く
    const c = (hex) => new THREE.Color(hex).multiplyScalar(k);
    const u = len + i + 0.5;
    const fl = plane(grp, 1, wid, new THREE.MeshLambertMaterial({ color: c(0x8f918b) }), u, -D + 0.002, 0); fl.rotation.set(-Math.PI / 2, 0, 0);
    const ce = plane(grp, 1, wid, new THREE.MeshLambertMaterial({ color: c(0xcfd1cb) }), u, top, 0); ce.rotation.set(Math.PI / 2, 0, 0);
    const wm = new THREE.MeshLambertMaterial({ color: c(0xb9bbb5) });
    plane(grp, 1, EXT_CH, wm, u, -D + EXT_CH / 2, -wid / 2, 0);
    plane(grp, 1, EXT_CH, wm, u, -D + EXT_CH / 2, wid / 2, Math.PI);
    if (i % 3 === 1 && k > 0.25) box(grp, 0.9, 0.04, Math.min(0.2, wid * 0.3), bas(new THREE.Color(0xfff6dc).multiplyScalar(k).getHex()), u, top - 0.03, 0);
  }
  plane(grp, wid, EXT_CH, bas(0x050506), len + E, -D + EXT_CH / 2, 0, -Math.PI / 2);
}

// ===== 吊り下げサイン =====
function arrowFor(sx, sz, n, tg) {
  const fx = -n[0], fz = -n[1], vx = tg.x - sx, vz = tg.z - sz;
  const ang = Math.atan2(vx * -fz + vz * fx, vx * fx + vz * fz);
  if (Math.abs(ang) < 0.55) return '↑';
  return ang > 0 ? '→' : '←';
}
function hangingSign(L, G, sp, targets, CH, A) {
  const dd = (t) => Math.hypot(t.x - sp.x, t.z - sp.z);
  const near = targets.filter((t) => dd(t) > 1.5).sort((a, b) => (a.pri === 0 ? -1e6 : 0) + dd(a) - (b.pri === 0 ? -1e6 : 0) - dd(b)).slice(0, 3);
  if (!near.length) return;
  // 通路の向きに合わせて面の向きを決める
  const open = (dx, dz) => tAt(G, Math.floor(sp.x + dx), Math.floor(sp.z + dz)) !== WALL;
  const openX = open(2, 0) && open(-2, 0), openZ = open(0, 2) && open(0, -2);
  const nAxis = openZ && !openX ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
  const w = near.length * 1.5, y = CH - 0.45;
  const frame = box(L.group, w + 0.06, 0.48, 0.06, lam(0x2a2f36), sp.x, y, sp.z); frame.rotation.y = Math.atan2(nAxis[0][0], nAxis[0][1]);
  for (const n of nAxis) {
    const items = near.map((t) => {
      let it = { ...t, arrow: arrowFor(sp.x, sp.z, n, t) };
      if (Math.random() < A * 0.45) {
        if (Math.random() < 0.5) it = { ...it, badge: { ...it.badge, text: 'B∞F', bg: '#333' }, text: glitch(it.text, 1) };
        else it = { ...it, arrow: pick(['←', '→', '↑']), sub: glitch(it.sub, 1) };
      }
      return it;
    });
    const m = texMat(Math.round(340 * near.length), 110, (g, cw, ch) => PR.drawSign(g, cw, ch, items));
    plane(L.group, w, 0.44, m, sp.x + n[0] * 0.035, y, sp.z + n[1] * 0.035, Math.atan2(n[0], n[1]));
  }
}
function entrySign(L, wl, f, A) {
  const nx = -wl.dir[0], nz = -wl.dir[1], CH = wl.CH;
  const x = wl.ox + nx * 0.15, z = wl.oz + nz * 0.15, y = CH - 0.42;
  let bg = '#1e2733', badge, text, sub;
  if (wl.kind === 'down') { badge = { text: wl.b11 ? 'B11F' : `B${f + 1}F`, bg: L.nextLine.color, fg: '#fff', round: true }; text = wl.sealed ? (wl.sealText || '立入禁止') : `${L.nextLine.name} のりかえ`; sub = '下りエスカレーター'; }
  else if (wl.role === 'exit') { bg = '#ffd400'; badge = { text: wl.label, bg: '#111', fg: '#ffd400' }; text = wl.dest || '出口'; sub = '出口'; }
  else { badge = { text: '↑', bg: '#8a9099', fg: '#fff' }; text = f === 1 ? '地上' : `B${f - 1}F`; sub = '上り'; }
  text = glitch(text, A * 0.6);
  const w = Math.min(3.4, wl.wid - 0.2);
  const m = texMat(512, 110, (g, cw, ch) => {
    PR.drawSign(g, cw, ch, [{ badge, text, sub, arrow: '↑' }], bg);
    if (bg === '#ffd400') {
      g.fillStyle = '#ffd400'; g.fillRect(100, 0, cw - 160, ch);
      g.fillStyle = '#111'; g.font = `bold 30px ${PR.FONT}`; g.fillText(text, 110, 50); g.font = `18px ${PR.FONT}`; g.fillText(sub, 110, 84);
      g.font = `bold 60px ${PR.FONT}`; g.textAlign = 'center'; g.fillText('↑', cw - 52, 74);
    }
  });
  box(L.group, nz ? w + 0.06 : 0.06, 0.46, nz ? 0.06 : w + 0.06, lam(0x2a2f36), x - nx * 0.04, y, z - nz * 0.04);
  plane(L.group, w, 0.42, m, x, y, z, Math.atan2(nx, nz));
}

// ===== ブロック固有の設備(ローカル座標で書ける道具)=====
function toolkit(L, G, A) {
  const g = L.group;
  const place = (B, obj, px, pz, ly = 0) => { const [x, z] = B.pt(px, pz); obj.position.set(x, 0, z); obj.rotation.y = B.yaw(ly); g.add(obj); return obj; };
  const aabb = (B, px, pz, hx, hz, h) => { const [x, z] = B.pt(px, pz); const o = B.r % 2 ? { x, z, hx: hz, hz: hx } : { x, z, hx, hz }; if (h) o.h = h; L.obstacles.push(o); };
  // 自動改札機1台(x 方向に長い)
  const gateUnit = (B, px, pz) => {
    const u = new THREE.Group();
    box(u, 1.6, 0.95, 0.24, lam(0xd8dbde), 0, 0.475, 0);
    box(u, 1.6, 0.04, 0.26, bas(0x2f6fbf), 0, 0.97, 0);
    for (const s of [-1, 1]) box(u, 0.12, 0.12, 0.26, bas(Math.random() < 0.15 ? 0xff3030 : 0x30d060), s * 0.7, 0.8, 0);
    box(u, 0.3, 0.02, 0.2, bas(0x88ccff), -0.45, 0.99, 0);
    place(B, u, px, pz); aabb(B, px, pz, 0.8, 0.13, 0.95);   // 高さ 0.95: ダッシュジャンプなら飛び越えられる
  };
  const fence = (B, px, z0, z1) => {
    const len = z1 - z0, zc = (z0 + z1) / 2, fe = new THREE.Group();
    box(fe, 0.05, 1.1, len, PR.glass, 0, 0.55, 0); box(fe, 0.08, 0.06, len, lam(0xb8bcc0), 0, 1.12, 0);
    place(B, fe, px, zc); aabb(B, px, zc, 0.08, len / 2);
  };
  // 駅員室の窓口(ly: 向き。0 で +z を向く)
  const boothWindow = (B, px, pz, ly, label) => {
    const grp = new THREE.Group();
    box(grp, 2.2, 2.3, 0.1, lam(0x9aa0a6), 0, 1.15, 0.05);
    plane(grp, 1.7, 0.85, new THREE.MeshLambertMaterial({ color: 0x2a3540, transparent: true, opacity: 0.85 }), 0, 1.45, 0.105);
    box(grp, 1.9, 0.05, 0.35, lam(0xb8bcc0), 0, 0.98, 0.25);
    box(grp, 0.5, 0.06, 0.25, lam(0x3a3f45), -0.5, 1.02, 0.25);   // 釣り銭トレー
    plane(grp, 1.9, 0.32, texMat(320, 54, (c, cw, ch) => { c.fillStyle = '#1e2733'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#fff'; c.font = `bold 30px ${PR.FONT}`; c.textAlign = 'center'; c.fillText(label, cw / 2, 38); }), 0, 2.12, 0.105);
    box(grp, 0.4, 0.6, 0.05, bas(0x101418), 0.35, 1.3, 0.04);   // 窓の奥の人影
    place(B, grp, px, pz, ly);
  };
  return {
    concourse(B) {
      for (let z = 8; z <= 18; z++) gateUnit(B, 20.5, z);
      for (const [z0, z1] of [[0, 8], [18, 26]]) fence(B, 20.5, z0, z1);
      const tm = PR.ticketMachines(5, STATIONS, L.line.color);
      place(B, tm, 0, 4.5, Math.PI / 2); aabb(B, 0.3, 4.5, 0.32, 2.4);
      for (let i = 0; i < 5; i++) { const [x, z] = B.pt(1.3, 4.5 + (i - 2) * 0.95); L.pois.push({ x, z, yaw: B.yaw(-Math.PI / 2), kind: 'look' }); }
    },
    smallgate(B) {
      for (let z = 3; z <= 6; z++) gateUnit(B, 8.5, z);   // 4台 → 通れるのは3レーン
      fence(B, 8.5, 0, 3);
      boothWindow(B, 7, 8.5, -Math.PI / 2, 'のりこし精算'); aabb(B, 6.8, 8.5, 0.2, 1.1);
      boothWindow(B, 10, 8.5, Math.PI / 2, 'お問い合わせ'); aabb(B, 10.2, 8.5, 0.2, 1.1);
      for (const [x, ly] of [[5.6, Math.PI / 2], [11.4, -Math.PI / 2]]) { const [wx, wz] = B.pt(x, 8.5); L.pois.push({ x: wx, z: wz, yaw: B.yaw(ly), kind: 'look' }); }
      // 改札の外側の壁に券売機と運賃表
      const tm = PR.ticketMachines(3, STATIONS, L.line.color);
      place(B, tm, 3.6, 0); aabb(B, 3.6, 0.3, 1.45, 0.32);
      for (let i = 0; i < 3; i++) { const [x, z] = B.pt(3.6 + (i - 1) * 0.95, 1.3); L.pois.push({ x, z, yaw: B.yaw(Math.PI), kind: 'look' }); }
    },
    lockerRow(B, px, pz) {
      for (const dz of [-1.35, 1.35]) for (const ly of [Math.PI / 2, -Math.PI / 2]) place(B, PR.lockers(), px, pz + dz, ly);
      aabb(B, px, pz, 0.58, 2.7);
    },
    officeWindow(B, px, label) {
      const grp = new THREE.Group();
      box(grp, 2.2, 2.3, 0.12, lam(0x9aa0a6), 0, 1.15, 0.06);
      plane(grp, 1.8, 0.9, new THREE.MeshLambertMaterial({ color: 0x2a3540, transparent: true, opacity: 0.85 }), 0, 1.45, 0.125);
      box(grp, 1.9, 0.05, 0.35, lam(0xb8bcc0), 0, 0.98, 0.25);
      plane(grp, 1.9, 0.32, texMat(320, 54, (c, cw, ch) => { c.fillStyle = '#1e2733'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#fff'; c.font = `bold 30px ${PR.FONT}`; c.textAlign = 'center'; c.fillText(label, cw / 2, 38); }), 0, 2.15, 0.125);
      // 窓の奥に人影(深い階ほど動かない)
      box(grp, 0.4, 0.6, 0.05, bas(0x101418), 0.3, 1.3, 0.05);
      place(B, grp, px, 0); aabb(B, px, 0.2, 1.1, 0.2);
      const [x, z] = B.pt(px, 1.4); L.pois.push({ x, z, yaw: B.yaw(Math.PI), kind: 'look' });
    },
    endBench(B, px, pz) {
      const b = PR.bench(1.8); place(B, b, px, pz, Math.PI); aabb(B, px, pz, 0.95, 0.35);
      const [x, z] = B.pt(px, pz - 0.3); L.pois.push({ x, z, yaw: B.yaw(Math.PI), kind: 'sit' });
    },
    puddles(B, s) {
      const mat = new THREE.MeshLambertMaterial({ color: 0x1c2a33, transparent: true, opacity: 0.7, emissive: 0x0a1418 });
      for (let i = 0; i < 9; i++) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(rand(0.4, 1.1), 18), mat);
        const [x, z] = B.pt(rand(0.8, 5.2), rand(1, s.h - 1));
        m.position.set(x, 0.006 + i * 0.0005, z); m.rotation.x = -Math.PI / 2; m.scale.set(1, rand(0.5, 1), 1); g.add(m);
      }
      // 天井からの水滴の筋
      for (let i = 0; i < 4; i++) { const [x, z] = B.pt(rand(1, 5), rand(2, s.h - 2)); box(g, 0.01, 0.6, 0.01, new THREE.MeshBasicMaterial({ color: 0x8ab4c8, transparent: true, opacity: 0.4 }), x, 2.6, z); }
    },
    // カーブミラー: (px,pz) に付け、(tx,tz) の方へ向ける(ブロックのローカル座標)
    mirror(B, [px, pz], [tx, tz] = [7, 7]) {
      const [x, z] = B.pt(px, pz);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 8, 0, Math.PI * 2, 0, 0.6), new THREE.MeshLambertMaterial({ color: 0xdfe6ea, emissive: 0x2a3034 }));
      const [cx, cz] = B.pt(tx, tz);
      m.position.set(x, 2.5, z); m.lookAt(cx, 2.2, cz); m.rotateX(Math.PI / 2);
      g.add(m);
    },
  };
}

function closedDoor(L, p, A) {
  const grp = new THREE.Group();
  const w = Math.min(1.1, p.width - 0.3);
  box(grp, w, 2.1, 0.06, lam(A > 0.5 ? 0x5a5d58 : 0x8d9296), 0, 1.05, 0.03);
  box(grp, 0.06, 0.2, 0.06, lam(0x333333), w * 0.38, 1.0, 0.08);
  if (Math.random() > A * 0.8) plane(grp, 0.9, 0.22, texMat(256, 64, (cg, cw, ch) => { cg.fillStyle = '#fff'; cg.fillRect(0, 0, cw, ch); cg.fillStyle = '#c00'; cg.font = `bold 24px ${PR.FONT}`; cg.textAlign = 'center'; cg.fillText('関係者以外立入禁止', cw / 2, 42); }), 0, 1.65, 0.065);
  grp.position.set(p.x, 0, p.z); grp.rotation.y = Math.atan2(-p.dir[0], -p.dir[1]);
  L.group.add(grp);
}

// ===== 壁沿いの配置 =====
function mount(obj, wx, wz, sx, sz) { obj.position.set(wx, 0, wz); obj.rotation.y = Math.atan2(-sx, -sz); return obj; }
function aabbW(L, wx, wz, sx, sz, w, d) { L.obstacles.push({ x: wx - sx * d / 2, z: wz - sz * d / 2, hx: sx ? d / 2 : w / 2, hz: sx ? w / 2 : d / 2 }); }
// 構内図を各階に2〜3枚、なるべく離して置く(見るとマップに書き写せる)
function placeMapBoards(L, G, noProp) {
  const cands = [];
  for (const run of wallRuns(G, noProp)) {
    if (run.cells.length < 5 || run.zone === Z.SHOP || run.zone === Z.ENDLESS || run.zone === Z.WORKS) continue;
    for (let i = 2; i < run.cells.length - 2; i += 3) {
      const [x, z] = run.cells[i], [sx, sz] = run.side;
      const wx = run.alongZ ? x + 0.5 + sx * 0.5 : x + 0.5, wz = run.alongZ ? z + 0.5 : z + 0.5 + sz * 0.5;
      if (Math.hypot(wx - G.spawn.x, wz - G.spawn.z) < 8) continue;
      cands.push({ run, i, wx, wz, sx, sz });
    }
  }
  const want = randi(2, 3), chosen = [];
  while (chosen.length < want && cands.length) {
    let best = null, bd = -1;
    if (!chosen.length) best = pick(cands);
    else for (const c of cands) {
      const d = Math.min(...chosen.map((o) => Math.hypot(o.wx - c.wx, o.wz - c.wz)));
      if (d > bd) { bd = d; best = c; }
    }
    if (chosen.length && bd < 12) break;
    chosen.push(best);
    cands.splice(cands.indexOf(best), 1);
  }
  for (const c of chosen) {
    const grp = PR.mapBoard((cg, cw, chh) => drawMap(L, cg, cw, chh, { x: c.wx - c.sx * 0.5, z: c.wz - c.sz * 0.5 }, true));
    L.boardRedraws.push(grp.userData.redraw);
    L.group.add(mount(grp, c.wx, c.wz, c.sx, c.sz));
    const fx = c.wx - c.sx * 1.0, fz = c.wz - c.sz * 1.0;
    L.pois.push({ x: fx, z: fz, yaw: Math.atan2(-c.sx, -c.sz) + Math.PI, kind: 'look' });
    L.mapBoards.push({ x: c.wx, z: c.wz, sx: c.sx, sz: c.sz });
    for (let k = c.i - 2; k <= c.i + 2; k++) { const cell = c.run.cells[k]; if (cell) noProp[cell[1] * G.W + cell[0]] = 1; }
  }
}
// ===== 故障して半分しか開かないシャッター(スライディングでしかくぐれない)=====
function shutterTex(w) {
  return texMat(Math.round(64 * w), 128, (g, cw, chh) => {
    g.fillStyle = '#8c9196'; g.fillRect(0, 0, cw, chh);
    for (let y = 0; y < chh; y += 8) { g.fillStyle = '#6f7479'; g.fillRect(0, y, cw, 2); g.fillStyle = '#a3a8ad'; g.fillRect(0, y + 2, cw, 1); }
    // 下端の黄黒しま
    for (let x = -20; x < cw; x += 20) { g.fillStyle = '#f2c200'; g.beginPath(); g.moveTo(x, chh); g.lineTo(x + 10, chh); g.lineTo(x + 20, chh - 14); g.lineTo(x + 10, chh - 14); g.fill(); }
    g.fillStyle = '#111'; g.fillRect(0, chh - 15, cw, 1);
  }, true);
}
function shutterSign() {
  return texMat(256, 96, (g, cw, chh) => {
    g.fillStyle = '#f2c200'; g.fillRect(0, 0, cw, chh); g.fillStyle = '#111'; g.fillRect(6, 6, cw - 12, chh - 12);
    g.fillStyle = '#f2c200'; g.textAlign = 'center'; g.font = `bold 30px ${PR.FONT}`; g.fillText('シャッター故障中', cw / 2, 42);
    g.font = `bold 20px ${PR.FONT}`; g.fillText('頭上注意 かがんで通行', cw / 2, 74);
  }, true);
}
function placeLowBars(L, G, noProp, chAt) {
  const want = randi(1, 3), fl = (x, z) => tAt(G, x, z) === FLOOR && !G.block[z * G.W + x];
  const cands = [];
  for (let z = 2; z < G.Hh - 2; z++) for (let x = 2; x < G.W - 2; x++) {
    if (!fl(x, z) || noProp[z * G.W + x]) continue;
    const zn = G.zone[z * G.W + x];
    if (zn === Z.ENDLESS || zn === Z.PLATFORM) continue;
    cands.push([x, z]);
  }
  shuffle(cands);
  const spanOK = (cells) => cells.every(([cx, cz]) => fl(cx, cz) && !noProp[cz * G.W + cx]);
  for (const [x, z] of cands) {
    if (L.lowBars.length >= want) break;
    for (const ax of shuffle(['x', 'z'])) {
      // ax='x': シャッターは x 方向に張る(通路は z 方向に伸びる)
      const ux = ax === 'x' ? 1 : 0, uz = 1 - ux;
      let a = 0, b = 0;
      while (a < 5 && fl(x - ux * (a + 1), z - uz * (a + 1))) a++;
      while (b < 5 && fl(x + ux * (b + 1), z + uz * (b + 1))) b++;
      const w = a + b + 1;
      if (w < 2 || w > 4) continue;
      const x0 = x - ux * a, z0 = z - uz * a, x1 = x + ux * b, z1 = z + uz * b;
      if (tAt(G, x0 - ux, z0 - uz) !== WALL || tAt(G, x1 + ux, z1 + uz) !== WALL) continue;
      // 前後2マスまで同じ幅のまっすぐな通路であること
      const rows = [];
      for (let k = -2; k <= 2; k++) { const row = []; for (let s = 0; s < w; s++) row.push([x0 + ux * s + uz * k, z0 + uz * s + ux * k]); rows.push(row); }
      if (!rows.every(spanOK)) continue;
      const cx = (x0 + x1 + 1) / 2, cz = (z0 + z1 + 1) / 2;
      const bx = ax === 'x' ? cx : x + 0.5, bz = ax === 'x' ? z + 0.5 : cz;
      if (L.lowBars.some((o) => Math.hypot(o.x - bx, o.z - bz) < 12)) continue;
      if (L.obstacles.some((o) => Math.abs(o.x - bx) < o.hx + w / 2 + 1 && Math.abs(o.z - bz) < o.hz + w / 2 + 1)) continue;
      const ch = chAt(bx, bz), y0 = 1.0, hgt = ch - y0;
      const bar = { x: bx, z: bz, hx: ax === 'x' ? w / 2 : 0.12, hz: ax === 'x' ? 0.12 : w / 2, y0 };
      L.lowBars.push(bar);
      const grp = new THREE.Group(); grp.position.set(bx, 0, bz); grp.rotation.y = ax === 'x' ? 0 : Math.PI / 2;
      box(grp, w, hgt, 0.08, shutterTex(w), 0, y0 + hgt / 2, 0);
      box(grp, w, 0.06, 0.12, lam(0x3a3d40), 0, y0 + 0.03, 0);
      for (const sd of [-1, 1]) plane(grp, 1.2, 0.45, shutterSign(), 0, 1.55, sd * 0.045, sd > 0 ? 0 : Math.PI);
      L.group.add(grp);
      for (const row of rows) for (const [rx, rz] of row) noProp[rz * G.W + rx] = 1;
      break;
    }
  }
}
// ===== 清掃直後の濡れた床(スライディングがよく滑る)=====
function placeWetFloors(L, G, noProp) {
  const want = randi(2, 4), fl = (x, z) => tAt(G, x, z) === FLOOR && !G.block[z * G.W + x] && !noProp[z * G.W + x];
  const cands = [];
  for (let z = 1; z < G.Hh - 4; z++) for (let x = 1; x < G.W - 4; x++) {
    const zn = G.zone[z * G.W + x];
    if (zn === Z.HALL || zn === Z.CORRIDOR || zn === Z.SHOP || zn === Z.PLATFORM) cands.push([x, z]);
  }
  shuffle(cands);
  const mat = new THREE.MeshLambertMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.32, emissive: 0x16303f, depthWrite: false });
  for (const [x, z] of cands) {
    if (L.wetZones.length >= want) break;
    const long = Math.random() < 0.5, w = long ? randi(4, 6) : 2, h = long ? 2 : randi(4, 6);
    let ok = true;
    for (let dz = 0; dz < h && ok; dz++) for (let dx = 0; dx < w; dx++) if (!fl(x + dx, z + dz)) { ok = false; break; }
    if (!ok) continue;
    const cx = x + w / 2, cz = z + h / 2;
    if (Math.hypot(cx - G.spawn.x, cz - G.spawn.z) < 6 || L.wetZones.some((o) => Math.hypot(o.x - cx, o.z - cz) < 14)) continue;
    if (L.obstacles.some((o) => Math.abs(o.x - cx) < o.hx + w / 2 && Math.abs(o.z - cz) < o.hz + h / 2)) continue;
    L.wetZones.push({ x: cx, z: cz, x0: x, z0: z, x1: x + w, z1: z + h });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, h - 0.2), mat); m.rotation.x = -Math.PI / 2; m.position.set(cx, 0.006, cz); L.group.add(m);
    // 黄色いA型看板(床の角)
    const sg = new THREE.Group(); sg.position.set(x + 0.25, 0, z + 0.25); sg.rotation.y = Math.random() * 6;
    const sm = texMat(96, 128, (g, cw, chh) => { g.fillStyle = '#f2c200'; g.fillRect(0, 0, cw, chh); g.fillStyle = '#111'; g.textAlign = 'center'; g.font = `bold 26px ${PR.FONT}`; g.fillText('清掃中', cw / 2, 46); g.font = `bold 16px ${PR.FONT}`; g.fillText('足元注意', cw / 2, 80); g.fillText('すべります', cw / 2, 104); }, true);
    for (const sd of [-1, 1]) { const pl = plane(sg, 0.32, 0.5, sm, 0, 0.27, sd * 0.07, sd > 0 ? 0 : Math.PI); pl.rotation.x = sd * -0.25; }
    L.group.add(sg);
    for (let dz = 0; dz < h; dz++) for (let dx = 0; dx < w; dx++) noProp[(z + dz) * G.W + x + dx] = 1;
  }
}
function decorateWalls(L, G, noProp, A, chAt) {
  const runs = wallRuns(G, noProp);
  runs.sort(() => Math.random() - 0.5);
  const counts = { vend: 0, ext: 0, aed: 0, locker: 0, map: 0, toilet: 0, door: 0 };
  const vendTarget = 4 + (L.blockNames.length >> 1);
  let shopK = Math.random() * 6 | 0;
  for (const run of runs) {
    const [sx, sz] = run.side, n = run.cells.length;
    if (n < 2) continue;
    const [cx0, cz0] = run.cells[0];
    const base = run.alongZ ? cz0 : cx0;
    const wallPt = (s) => (run.alongZ ? [cx0 + 0.5 + sx * 0.5, s] : [s, cz0 + 0.5 + sz * 0.5]);
    let c = 0.4;
    const forced = run.zone === Z.REST ? ['toilet', 'vend', 'bench'] : [];
    while (c < n - 0.6) {
      const room = n - c - 0.3;
      let item, w, k = 1;
      if (run.zone === Z.SHOP) { item = 'shop'; w = 4.0; }
      else if (run.zone === Z.ENDLESS) { item = 'samead'; w = 1.5; }
      else if (run.zone === Z.WORKS) { item = c < 1 && Math.random() < 0.5 ? 'worksign' : 'ply'; w = item === 'ply' ? 1.0 : 1.4; }
      else if (forced.length) {
        item = forced.shift(); w = item === 'vend' ? 2.55 : 2.2;
        if (item === 'toilet' && counts.toilet) { item = 'gap'; w = 1; }
      } else {
        const opts = run.zone === Z.LOCKER
          ? [['locker', 3.0, 6], ['gap', 0, 0.6]]
          : run.zone === Z.GALLERY
            ? [['ad', 1.5, 8], ['adBig', 3.4, room > 4 ? 3 : 0], ['gap', 0, 0.5]]
            : run.zone === Z.FLOOD
              ? [['oldad', 1.5, 1.2], ['bucket', 0.8, 1.2], ['wetsign', 0.9, 0.8], ['gap', 0, 3]]
              : run.zone === Z.OFFICE
                ? [['ad', 1.5, 2], ['ext', 0.9, 1], ['bench', 2.2, 1], ['gap', 0, 2]]
                : run.zone === Z.BACKYARD
          ? [['boxes', 1.3, 3], ['panel', 1.0, 2], ['locker', 3.0, counts.locker < 3 ? 0.6 : 0], ['gap', 0, 2]]
          : run.zone === Z.OLD
            ? [['oldad', 1.5, 2], ['bench', 2.2, 0.5], ['gap', 0, 4]]
            : [
              ['ad', 1.5, 5 * (1 - A * 0.4)], ['adBig', 3.4, room > 5 ? 1.2 : 0],
              ['vend', 0, counts.vend < vendTarget ? 2.0 : 0], ['ext', 0.9, counts.ext < 6 ? 1 : 0],
              ['aed', 0.9, counts.aed < 1 ? 0.5 : 0], ['locker', 3.0, counts.locker < 2 ? 0.6 : 0],
              ['toilet', 2.2, counts.toilet < 1 && run.zone !== Z.PLATFORM ? 0.4 : 0],
              ['bench', 2.2, 0.7], ['door', 1.5, counts.door < 1 + A * 4 ? 0.2 + A * 1.4 : 0], ['gap', 0, 2.5 + A * 4],
            ];
        const tot = opts.reduce((s, op) => s + op[2], 0);
        let r = Math.random() * tot, o = opts[0];
        for (const op of opts) { r -= op[2]; if (r <= 0) { o = op; break; } }
        item = o[0]; w = o[1];
        if (item === 'vend') { k = A > 0.6 ? 1 : randi(1, 3); w = k * 1.15 + 1.4; }
        if (item === 'gap') w = rand(1, 3.5);
      }
      if (w > room) { if (room < 1) break; c += 1; continue; }
      const s = base + c + w / 2;
      const [wx, wz] = wallPt(s);
      placeWallItem(L, item, wx, wz, sx, sz, run, A, shopK, k, chAt(wx - sx * 0.5, wz - sz * 0.5));
      if (item === 'shop') shopK++;
      if (counts[item] !== undefined) counts[item]++;
      c += w + (run.zone === Z.SHOP ? 0.3 : run.zone === Z.WORKS ? 0.05 : run.zone === Z.ENDLESS ? 2.5 : run.zone === Z.LOCKER ? 0.1 : run.zone === Z.GALLERY ? 0.25 : rand(0.3, 1.5));
    }
  }
}
function placeWallItem(L, item, wx, wz, sx, sz, run, A, shopK, k, ch) {
  const g = L.group;
  const along = run.alongZ ? [0, 1] : [1, 0];
  const outYaw = Math.atan2(-sx, -sz);
  const fwd = (d) => [wx - sx * d, wz - sz * d];
  if (item === 'ad' || item === 'adBig') {
    const ad = Math.random() < A * 0.5 ? pick(ODD_ADS) : pick(PR.ADS);
    g.add(mount(PR.adFrame(ad, item === 'adBig'), wx, wz, sx, sz));
    L.pois.push({ x: fwd(1.2)[0], z: fwd(1.2)[1], yaw: outYaw + Math.PI, kind: 'look' });
  } else if (item === 'samead') {
    g.add(mount(PR.adFrame(L.endlessAd), wx, wz, sx, sz));
  } else if (item === 'bucket') {
    const grp = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 14), lam(pick([0x2a6fc9, 0xd8b020, 0x777777]))); b.position.set(rand(-0.2, 0.2), 0.15, 0.35); grp.add(b);
    const w2 = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), new THREE.MeshBasicMaterial({ color: 0x223038 })); w2.rotation.x = -Math.PI / 2; w2.position.set(b.position.x, 0.28, 0.35); grp.add(w2);
    g.add(mount(grp, wx, wz, sx, sz));
  } else if (item === 'wetsign') {
    const grp = new THREE.Group();
    for (const s2 of [-1, 1]) { const p2 = box(grp, 0.42, 0.62, 0.02, lam(0xffcc00), 0, 0.33, 0.45 + s2 * 0.1); p2.rotation.x = s2 * 0.28; }
    plane(grp, 0.36, 0.26, texMat(128, 92, (c, cw, ch) => { c.fillStyle = '#ffcc00'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#111'; c.font = `bold 26px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('足元', cw / 2, 40); c.fillText('注意', cw / 2, 74); }), 0, 0.38, 0.565).rotation.x = -0.28;
    g.add(mount(grp, wx, wz, sx, sz));
  } else if (item === 'oldad') {
    const fr = PR.adFrame(pick(PR.ADS)); g.add(mount(fr, wx, wz, sx, sz));
    fr.children[1].material.color.setRGB(0.55, 0.5, 0.42);
  } else if (item === 'ext') g.add(mount(PR.extinguisher(), wx, wz, sx, sz));
  else if (item === 'aed') g.add(mount(PR.aed(), wx, wz, sx, sz));
  else if (item === 'locker') { g.add(mount(PR.lockers(), wx, wz, sx, sz)); aabbW(L, wx, wz, sx, sz, 2.7, 0.56); }
  else if (item === 'toilet') g.add(mount(PR.toiletSign(), wx, wz, sx, sz));
  else if (item === 'map') {
    const grp = PR.mapBoard((cg, cw, chh) => drawMap(L, cg, cw, chh, { x: wx - sx * 0.5, z: wz - sz * 0.5 }, true));
    L.boardRedraws.push(grp.userData.redraw);
    g.add(mount(grp, wx, wz, sx, sz));
    L.pois.push({ x: fwd(1.0)[0], z: fwd(1.0)[1], yaw: outYaw + Math.PI, kind: 'look' });
  } else if (item === 'bench') {
    const b = PR.bench(1.8); mount(b, wx, wz, sx, sz); b.position.x -= sx * 0.3; b.position.z -= sz * 0.3; g.add(b);
    aabbW(L, wx, wz, sx, sz, 1.8, 0.6);
    L.pois.push({ x: fwd(0.35)[0], z: fwd(0.35)[1], yaw: outYaw, kind: 'sit' });
  } else if (item === 'door') {
    closedDoor(L, { x: wx, z: wz, dir: [sx, sz], width: 1.5 }, A);
  } else if (item === 'boxes') {
    const grp = new THREE.Group();
    for (let i = 0; i < randi(2, 5); i++) box(grp, 0.5, 0.36, 0.44, lam(pick([0xb08a5a, 0xa07a4a, 0xc09a6a])), rand(-0.3, 0.3), 0.18 + i * 0.36, 0.3).rotation.y = rand(-0.2, 0.2);
    g.add(mount(grp, wx, wz, sx, sz)); aabbW(L, wx, wz, sx, sz, 1.2, 0.6);
  } else if (item === 'panel') {
    const grp = new THREE.Group();
    box(grp, 0.8, 1.8, 0.35, lam(0x8a9096), 0, 0.9, 0.175);
    plane(grp, 0.5, 0.2, texMat(128, 50, (c, w, h) => { c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = `bold 22px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('分電盤', w / 2, 34); }), 0, 1.5, 0.352);
    box(grp, 0.05, 0.05, 0.03, bas(Math.random() < 0.5 ? 0x30ff60 : 0xff3030), 0.3, 1.7, 0.36);
    g.add(mount(grp, wx, wz, sx, sz)); aabbW(L, wx, wz, sx, sz, 0.8, 0.36);
  } else if (item === 'ply') {
    const grp = new THREE.Group(), hh = Math.min(2.4, ch - 0.2);
    box(grp, 0.98, hh, 0.03, lam(0xc8a878), 0, hh / 2, 0.08);
    box(grp, 0.98, 0.15, 0.04, lam(0x2a6a3a), 0, 0.3, 0.1);
    g.add(mount(grp, wx, wz, sx, sz));
  } else if (item === 'worksign') {
    const grp = new THREE.Group();
    plane(grp, 1.2, 1.4, texMat(240, 280, (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffcc00'; c.fillRect(0, 0, w, 50); c.fillStyle = '#111'; c.font = `bold 32px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('工事中', w / 2, 37);
      c.font = `20px ${PR.FONT}`; c.fillText('ご迷惑を', w / 2, 120); c.fillText('おかけしております', w / 2, 150);
      c.font = `14px ${PR.FONT}`; c.fillText(`工期 令和${randi(7, 99)}年まで`, w / 2, 230);
    }), 0, 1.4, 0.12);
    g.add(mount(grp, wx, wz, sx, sz));
  } else if (item === 'vend') {
    const total = k * 1.15 + 1.4;
    for (let i = 0; i < k; i++) {
      const off = -total / 2 + 0.575 + i * 1.15;
      const px = wx + along[0] * off, pz = wz + along[1] * off;
      const lineup = [...ITEMS].sort(() => Math.random() - 0.5).slice(0, 3)
        .map((it) => (Math.random() < A * 0.6 ? pick(WEIRD) : it)).map((it) => ({ ...it, stock: 1 + (Math.random() * 3 | 0) }));
      const v = PR.vending(lineup, pick([0xc8202a, 0x1f5fbf, 0xeeeeee, 0x2d9a4a, 0xe7b416]));
      g.add(mount(v.group, px, pz, sx, sz));
      v.x = px - sx * 0.4; v.z = pz - sz * 0.4; v.fx = -sx; v.fz = -sz;
      L.vendings.push(v); aabbW(L, px, pz, sx, sz, 1.1, 0.8);
      L.pois.push({ x: px - sx * 1.25, z: pz - sz * 1.25, yaw: outYaw + Math.PI, kind: 'vend' });
    }
    const toff = -total / 2 + k * 1.15 + 0.75;
    g.add(mount(PR.trashBins(), wx + along[0] * toff, wz + along[1] * toff, sx, sz));
    aabbW(L, wx + along[0] * toff, wz + along[1] * toff, sx, sz, 1.3, 0.45);
  } else if (item === 'shop') {
    g.add(mount(PR.shopfront(Math.random() < A * 0.7 ? 4 : shopK), wx, wz, sx, sz));
    aabbW(L, wx, wz, sx, sz, 3.9, 0.3);
    L.pois.push({ x: fwd(1.0)[0], z: fwd(1.0)[1], yaw: outYaw + Math.PI, kind: 'look' });
  }
}

// ===== ホーム =====
const dummy0 = new THREE.Object3D();
function buildPlatform(L, G, pl, f, A) {
  const g = L.group, CH = 4.8;
  const prevSt = STATIONS[(f + 8) % 10], nextSt = STATIONS[f % 10];
  const STOP = (pl.px0 + pl.px1) / 2;
  for (const bz of pl.boards) {
    const trackSide = tAt(G, Math.floor((pl.tx0 + pl.tx1) / 2), Math.floor(bz)) === TRACK;
    const nz = trackSide ? 1 : -1, wz = bz + nz * 0.02, ry = nz > 0 ? 0 : Math.PI;
    for (let x = pl.tx0 + 8, k = 0; x <= pl.tx1 - 6; x += 12, k++) {
      if (pl.abandoned || k % 2 === 0) {
        const name = pl.abandoned ? { ...L.station, k: `旧${L.station.k}`, r: '', e: '' } : { ...L.station, k: glitch(L.station.k, A * 0.8) };
        const brd = PR.stationBoard(name, prevSt, nextSt, pl.abandoned ? '#6b5a3a' : L.line.color);
        if (pl.abandoned) brd.color.setRGB(0.62, 0.55, 0.44);
        box(g, 3.1, 1.1, 0.06, lam(0x30343a), x, 1.9, wz + nz * 0.01);
        plane(g, 3.0, 1.0, brd, x, 1.9, wz + nz * 0.045, ry);
      } else {
        const ad = PR.adFrame(Math.random() < A * 0.5 ? pick(ODD_ADS) : pick(PR.ADS), true);
        ad.position.set(x, 0.3, wz); ad.rotation.y = ry; g.add(ad);
      }
    }
  }
  for (const tr of pl.tracks) {
    for (const o of [-0.72, 0.72]) box(g, pl.tx1 - pl.tx0, 0.14, 0.08, lam(pl.abandoned ? 0x6a4a35 : 0x8a8580), (pl.tx0 + pl.tx1) / 2, -1.08, tr.zc + o);
    const n = Math.floor((pl.tx1 - pl.tx0) / 0.66);
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.08, 2.3), lam(0x555049), n);
    for (let i = 0; i < n; i++) { dummy0.position.set(pl.tx0 + i * 0.66 + 0.3, -1.16, tr.zc); dummy0.rotation.set(0, 0, 0); dummy0.updateMatrix(); sl.setMatrixAt(i, dummy0.matrix); }
    g.add(sl);
    if (pl.abandoned) continue;
    const midZ = tr.edge - tr.side * 2.5;
    for (const [x, ry] of [[pl.tx0 + 0.03, Math.PI / 2], [pl.tx1 - 0.03, -Math.PI / 2]]) plane(g, 5, CH + 1.2, bas(0x020203), x, (CH - 1.2) / 2, midZ, ry);
    // ホームドア
    const ez = tr.edge + tr.side * 0.35, car = [-18.6, 0, 18.6];
    const gaps = []; for (const c of car) for (const dd of PR.DOOR_OFFS) gaps.push(STOP + c + dd);
    gaps.sort((a, b) => a - b);
    let x = pl.px0 + 0.2; const doorMat = lam(0xe2e5e8);
    const panels = [];
    for (const gx of [...gaps, pl.px1 + 1]) {
      const x1 = Math.min(gx - 1.0, pl.px1 - 0.2);
      if (x1 - x > 0.05) {
        box(g, x1 - x, 1.25, 0.18, doorMat, (x + x1) / 2, 0.625, ez);
        box(g, x1 - x, 0.06, 0.2, bas(0x33aaff), (x + x1) / 2, 1.28, ez);
        L.obstacles.push({ x: (x + x1) / 2, z: ez, hx: (x1 - x) / 2, hz: 0.12 });
      }
      if (gx < pl.px1) {
        const l = box(g, 1.0, 1.15, 0.06, PR.glass, gx - 0.5, 0.65, ez - tr.side * 0.13);
        const r = box(g, 1.0, 1.15, 0.06, PR.glass, gx + 0.5, 0.65, ez - tr.side * 0.13);
        box(l, 1.0, 0.08, 0.08, lam(0xb8bcc0), 0, 0.55, 0); box(r, 1.0, 0.08, 0.08, lam(0xb8bcc0), 0, 0.55, 0);
        panels.push({ l, r, x: gx });
        L.pois.push({ x: gx + rand(-0.6, 0.6), z: tr.edge + tr.side * rand(1.2, 1.8), yaw: tr.side > 0 ? Math.PI : 0, kind: 'wait', track: tr });
      }
      x = gx + 1.0;
    }
    plane(g, pl.px1 - pl.px0, 0.12, bas(0xf0f0f0), STOP, 0.006, tr.edge + tr.side * 0.08).rotation.x = -Math.PI / 2;
    // 電車
    const deep = A > 0.6;
    const final = f >= GOAL && tr.num === 1;
    const dest = final ? '始発' : deep && Math.random() < 0.5 ? '　　' : Math.random() < 0.3 + A * 0.4 ? '回送' : `各停 ${pick(STATIONS).k}`;
    const train = PR.makeTrain(L.line.color, dest, 3, deep ? 0.95 : 0.45 - A * 0.2);
    clipTrain(train, pl.tx0, pl.tx1);
    train.group.position.set(-999, 0, tr.zc); train.group.visible = false; g.add(train.group);
    const dir = tr.num === 1 ? 1 : -1;
    const T = {
      ...tr, train, panels, dest, stop: STOP, dir, x: -999, phase: 'wait', t: 0,
      start: dir > 0 ? pl.tx0 - 40 : pl.tx1 + 40, end: dir > 0 ? pl.tx1 + 45 : pl.tx0 - 45,
      waitT: final ? 7 : rand(6, 25), doorOpen: 0, speed: 0, final,
    };
    L.trains.push(T);
    for (const p of panels) L.portals.push({ x: p.x, z: tr.edge + tr.side * 0.7, active: () => T.phase === 'stop' && T.doorOpen > 0.9 && !T.final, train: T });
  }
  if (pl.abandoned) return;
  // 発車標・ベンチ
  const t0 = pl.tracks[0], t1 = pl.tracks[1];
  const island = !!t1 && t0.side !== t1.side && (t0.side > 0 ? t0.edge < t1.edge : t0.edge > t1.edge);
  const mids = island ? [(t0.edge + t1.edge) / 2] : pl.tracks.map((t) => t.edge + t.side * 2.5);
  for (const mz of mids) {
    for (const x of [pl.px0 + 12, pl.px1 - 12]) {
      const grp = new THREE.Group(); grp.position.set(x, CH - 0.7, mz); g.add(grp);
      box(grp, 0.12, 0.62, 2.6, lam(0x1a1a1a), 0, 0, 0);
      for (const dz of [-1, 1]) box(grp, 0.03, 0.7, 0.03, lam(0x888888), 0, 0.65, dz);
      const tex = canvasTex(512, 120, () => {});
      for (const s of [1, -1]) plane(grp, 2.5, 0.56, new THREE.MeshBasicMaterial({ map: tex }), s * 0.065, 0, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2);
      L.leds.push({ tex, last: '', tracks: island ? pl.tracks : pl.tracks.filter((t) => Math.abs(t.edge + t.side * 2.5 - mz) < 0.1) });
    }
    if (!island) continue;
    for (let bx = pl.px0 + 5; bx < pl.px1 - 4; bx += 7) {
      if (Math.random() < 0.3) continue;
      const cells = [[bx, mz - 0.5], [bx, mz + 0.5], [bx - 1, mz], [bx + 1, mz]];
      if (cells.some(([cx, cz]) => tAt(G, Math.floor(cx), Math.floor(cz)) !== FLOOR)) continue;
      for (const s of [1, -1]) {
        const b = PR.bench(1.8); b.position.set(bx, 0, mz + s * 0.3); b.rotation.y = s > 0 ? 0 : Math.PI; g.add(b);
        L.pois.push({ x: bx + rand(-0.5, 0.5), z: mz + s * 0.55, yaw: s > 0 ? Math.PI : 0, kind: 'sit' });
      }
      L.obstacles.push({ x: bx, z: mz, hx: 0.95, hz: 0.6 });
    }
  }
}
function clipTrain(train, x0, x1) {
  const planes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -x0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), x1)];
  const cache = new Map();
  const fix = (m) => { if (!cache.has(m)) { const c = m.clone(); c.clippingPlanes = planes; c.userData = {}; cache.set(m, c); } return cache.get(m); };
  train.group.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material); });
}

// ===== 吹き抜けホールの穴 =====
function buildVoid(L, v) {
  const g = L.group, top = 3.8;
  const cx = v.x0 + v.w / 2, cz = v.z0 + v.h / 2;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(v.w - 0.06, 12, v.h - 0.06), new THREE.MeshLambertMaterial({ color: 0x9a9e98, side: THREE.BackSide }));
  shaft.position.set(cx, top + 6, cz); g.add(shaft);
  for (let k = 1; k <= 3; k++) {
    const y = top + k * 3.4;
    for (const [w, h, dx, dz] of [[v.w, 0.1, 0, -v.h / 2 + 0.05], [v.w, 0.1, 0, v.h / 2 - 0.05], [0.1, v.h, -v.w / 2 + 0.05, 0], [0.1, v.h, v.w / 2 - 0.05, 0]]) box(g, w, 0.08, h, bas(0xf0f4ff), cx + dx, y, cz + dz);
    for (const [w, h, dx, dz] of [[v.w, 0.04, 0, -v.h / 2 + 0.1], [v.w, 0.04, 0, v.h / 2 - 0.1]]) box(g, w, 1.0, h, PR.glass, cx + dx, y - 1.2, cz + dz);
  }
  const t = PR.floorTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(v.w, v.h);
  const fl = plane(g, v.w, v.h, new THREE.MeshLambertMaterial({ map: t }), cx, -10, cz);
  fl.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 6; i++) box(g, 0.25, 0.05, 1.2, bas(0xf4f8ff), cx + rand(-v.w / 2 + 1, v.w / 2 - 1), -6.3, cz + rand(-v.h / 2 + 1, v.h / 2 - 1));
  for (let i = 0; i < 3; i++) box(g, 0.35, 1.6, 0.25, bas(0x111111), cx + rand(-v.w / 2 + 1, v.w / 2 - 1), -9.2, cz + rand(-v.h / 2 + 1, v.h / 2 - 1));
}

// ===== 動く歩道 =====
function buildWalkway(L, wk, A) {
  const g = L.group;
  const vert = wk.dir[0] === 0;
  const len = vert ? wk.h : wk.w, wd = vert ? wk.w : wk.h;
  const tex = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#4a4f54'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#6a7076'; for (let y = 0; y < h; y += 4) c.fillRect(6, y, w - 12, 2);
    c.fillStyle = '#e8c200'; c.fillRect(0, 0, 5, h); c.fillRect(w - 5, 0, 5, h);
    c.fillStyle = '#9fd0ff'; c.beginPath(); c.moveTo(w / 2, 14); c.lineTo(w / 2 + 12, 34); c.lineTo(w / 2 - 12, 34); c.fill();
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, len);
  // 平面のローカル +y(テクスチャの上方向)を dir に向ける
  const m = plane(g, wd, len, new THREE.MeshLambertMaterial({ map: tex }), wk.x0 + wk.w / 2, 0.02, wk.z0 + wk.h / 2);
  m.rotation.order = 'YXZ'; m.rotation.x = -Math.PI / 2; m.rotation.y = Math.atan2(-wk.dir[0], -wk.dir[1]);
  for (const s of [-1, 1]) {
    const px = vert ? wk.x0 + wk.w / 2 + s * (wk.w / 2) : wk.x0 + wk.w / 2;
    const pz = vert ? wk.z0 + wk.h / 2 : wk.z0 + wk.h / 2 + s * (wk.h / 2);
    box(g, vert ? 0.05 : len, 0.9, vert ? len : 0.05, PR.glass, px, 0.5, pz);
    box(g, vert ? 0.09 : len, 0.07, vert ? len : 0.09, lam(0x151515), px, 0.97, pz);
  }
  L.walkways.push({ ...wk, tex, vert });
}

function buildHallBenches(L, G) {
  let n = 0;
  for (const r of G.rects) {
    if (r.zone !== Z.HALL || r.h < 9 || r.w < 9) continue;
    const zc = r.z0 + Math.floor(r.h / 2);
    for (let x = r.x0 + 3; x < r.x0 + r.w - 3 && n < 8; x += 5) {
      if (G.gates.some((gt) => (gt.axis === 'x' ? Math.abs(x - gt.pos) < 4 : Math.abs(zc - gt.pos) < 4))) continue;
      if ([[x, zc], [x, zc - 1], [x + 1, zc], [x - 1, zc]].some(([cx, cz]) => tAt(G, cx, cz) !== FLOOR || G.block[cz * G.W + cx])) continue;
      if (Math.random() < 0.35) continue;
      for (const s of [1, -1]) {
        const b = PR.bench(1.8); b.position.set(x + 0.5, 0, zc + s * 0.3); b.rotation.y = s > 0 ? 0 : Math.PI; L.group.add(b);
        L.pois.push({ x: x + 0.5 + rand(-0.5, 0.5), z: zc + s * 0.55, yaw: s > 0 ? Math.PI : 0, kind: 'sit' });
      }
      L.obstacles.push({ x: x + 0.5, z: zc, hx: 0.95, hz: 0.6 });
      n++;
    }
  }
}

function buildTactile(L, G) {
  const lines = [], dots = [];
  for (const r of G.rects) {
    if (r.zone !== Z.CORRIDOR && r.zone !== Z.SHOP) continue;
    if (r.room || Math.min(r.w, r.h) < 3) continue;   // 店の中などには敷かない
    const long = r.w >= r.h;
    if (long) { const z = r.z0 + r.h / 2; for (let x = r.x0; x < r.x0 + r.w; x++) if (tAt(G, x, Math.floor(z)) === FLOOR) lines.push([x + 0.5, z, Math.PI / 2]); }
    else { const x = r.x0 + r.w / 2; for (let z = r.z0; z < r.z0 + r.h; z++) if (tAt(G, Math.floor(x), z) === FLOOR) lines.push([x, z + 0.5, 0]); }
  }
  for (const pl of G.platforms) if (!pl.abandoned) for (const tr of pl.tracks) for (let x = Math.ceil(pl.px0); x < pl.px1; x++) lines.push([x + 0.5, tr.edge + tr.side * 0.85, Math.PI / 2]);
  for (const wl of G.wells) {
    if (wl.sealed || wl.style !== 'normal') continue;
    for (let s = -wl.wid / 2 + 0.5; s < wl.wid / 2; s += 1) dots.push([wl.ox - wl.dir[0] * 1.0 + wl.lx * s, wl.oz - wl.dir[1] * 1.0 + wl.lz * s, wl.r]);
  }
  const mk = (list, tex) => {
    if (!list.length) return;
    const geo = new THREE.PlaneGeometry(0.3, 1); geo.rotateX(-Math.PI / 2);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map: tex }), list.length);
    list.forEach(([x, z, r], k) => { dummy0.position.set(x, 0.008, z); dummy0.rotation.set(0, r, 0); dummy0.updateMatrix(); m.setMatrixAt(k, dummy0.matrix); });
    L.group.add(m);
  };
  mk(lines, PR.tactileTex(false)); mk(dots, PR.tactileTex(true));
}

function buildClock(L, sp, CH) {
  const grp = new THREE.Group(); grp.position.set(sp.x, CH - 0.75, sp.z); L.group.add(grp);
  box(grp, 0.03, 0.4, 0.03, lam(0x888888), 0, 0.55, 0);
  const faceMat = texMat(256, 256, (g, w, h) => {
    g.fillStyle = '#fafafa'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 4, 0, 7); g.fill();
    g.strokeStyle = '#333'; g.lineWidth = 8; g.stroke();
    g.fillStyle = '#222';
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.fillRect(w / 2 + Math.sin(a) * 100 - 4, h / 2 - Math.cos(a) * 100 - 10, 8, 20); }
  }, false, { transparent: true });
  const hands = [];
  for (const s of [1, -1]) {
    plane(grp, 0.7, 0.7, faceMat, 0.04 * s, 0, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2);
    const hh = new THREE.Group(); hh.position.x = 0.05 * s; hh.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; grp.add(hh);
    const hr = new THREE.Group(), mn = new THREE.Group(); hh.add(hr, mn);
    box(hr, 0.035, 0.18, 0.01, lam(0x111111), 0, 0.08, 0); box(mn, 0.025, 0.28, 0.01, lam(0x111111), 0, 0.13, 0);
    hands.push({ hr, mn });
  }
  box(grp, 0.06, 0.74, 0.74, lam(0x444444), 0, 0, 0);
  L.clocks.push({ hands, stopped: L.zone[Math.floor(sp.z) * L.W + Math.floor(sp.x)] === Z.OLD });
}

// ===== マップ描画(構内図とミニマップ共通) =====
export function drawMap(L, g, w, h, here, board = false) {
  if (!L.bbox) {
    let x0 = L.W, z0 = L.Hh, x1 = 0, z1 = 0;
    for (let z = 0; z < L.Hh; z++) for (let x = 0; x < L.W; x++) if (L.t[z * L.W + x] !== WALL) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    L.bbox = { x0: x0 - 2, z0: z0 - 2, w: x1 - x0 + 5, h: z1 - z0 + 5 };
  }
  const bb = L.bbox;
  const s = Math.min(w / bb.w, h / bb.h), ox = (w - bb.w * s) / 2 - bb.x0 * s, oy = (h - bb.h * s) / 2 - bb.z0 * s;
  if (board) { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); } else g.clearRect(0, 0, w, h);
  for (let z = bb.z0; z < bb.z0 + bb.h; z++) for (let x = bb.x0; x < bb.x0 + bb.w; x++) {
    if (x < 0 || z < 0 || x >= L.W || z >= L.Hh) continue;
    if (!board && !L.explored[z * L.W + x]) continue;
    const tt = L.t[z * L.W + x];
    if (tt === WALL) continue;
    let c;
    if (tt === FLOOR) c = board ? '#c9ccd2' : '#5b6370';
    else if (tt === TRACK) c = board ? '#777' : '#2e2a26';
    else if (tt === VOID) c = board ? '#223' : '#1a2230';
    else if (tt === DOWN) { const wl = L.wells[L.well[z * L.W + x]]; c = wl.style === 'normal' && !wl.sealed ? '#3dff8a' : board ? '#c9ccd2' : '#5b6370'; }
    else { const wl = L.wells[L.well[z * L.W + x]]; c = wl.role === 'exit' ? '#ffd400' : '#6aa0ff'; }
    g.fillStyle = c; g.fillRect(ox + x * s, oy + z * s, s + 0.5, s + 0.5);
  }
  // 構内図を書き写した後は、深い階なら本物の下り口の丸も写る(構内図と同じ)
  if (!board && L.mapCopied && L.A > 0.3) for (const m of L.goalMarks) {
    if (m.hidden) continue;
    g.strokeStyle = '#3dff8a'; g.lineWidth = 2; g.beginPath(); g.arc(ox + m.x * s, oy + m.z * s, 6, 0, 7); g.stroke();
  }
  if (board) {
    g.fillStyle = '#222'; g.font = `bold 18px ${PR.FONT}`; g.fillText(`構内図  ${L.station.k}駅 B${L.floor}F`, 10, 22);
    const marks = L.A > 0.5 ? 3 : 1;
    for (let i = 0; i < marks; i++) {
      const hx = i === 0 ? here.x : bb.x0 + rand(0, bb.w), hz = i === 0 ? here.z : bb.z0 + rand(0, bb.h);
      g.fillStyle = '#e60012'; g.beginPath(); g.arc(ox + hx * s, oy + hz * s, 5, 0, 7); g.fill();
      g.font = `bold 13px ${PR.FONT}`; g.fillText('現在地', ox + hx * s + 7, oy + hz * s + 4);
    }
    // 深い階: 下り口(本物もハズレも)に緑の丸。封鎖したハズレの丸は消える
    if (L.A > 0.3) for (const m of L.goalMarks) {
      if (m.hidden) continue;
      g.strokeStyle = '#0a8a3a'; g.lineWidth = 3; g.beginPath(); g.arc(ox + m.x * s, oy + m.z * s, 7, 0, 7); g.stroke();
    }
  }
  return { s, ox, oy };
}

// ===== 毎フレーム更新 =====
export function updateLevel(L, dt, ctx) {
  for (const e of L.escalators) e.tex.offset.x += e.speed * dt * (L.A > 0.85 ? 0.3 : 1);
  for (const wk of L.walkways) wk.tex.offset.y -= wk.speed * dt;
  for (const sw of L.swings) if (sw.open) sw.obj.rotation.y += (sw.to - sw.obj.rotation.y) * Math.min(1, dt * 2.5);
  for (const fl of L.flickers) {
    fl.t -= dt;
    if (fl.t < 0) { fl.mesh.visible = !fl.mesh.visible; fl.t = fl.mesh.visible ? rand(0.2, 4) : rand(0.03, 0.25); }
  }
  const mins = ctx.clockMin;
  for (const c of L.clocks) for (const hnd of c.hands) {
    let m = mins;
    if (c.stopped) m = 5 * 60 + 1;
    else if (L.A > 0.7) m = performance.now() / 40;
    else if (L.A > 0.3) m = -mins;
    hnd.mn.rotation.z = -(m % 60) / 60 * Math.PI * 2;
    hnd.hr.rotation.z = -((m / 60) % 12) / 12 * Math.PI * 2;
  }
  for (const T of L.trains) updateTrain(L, T, dt);
  ctx.ledT = (ctx.ledT || 0) - dt;
  if (L.leds.length && ctx.ledT <= 0) {
    ctx.ledT = 0.5;
    for (const led of L.leds) {
      const lines = L.trains.filter((T) => led.tracks.some((t) => t.zc === T.zc)).map((T) => {
        let st;
        if (T.final) st = T.phase === 'stop' ? '始発  まもなく発車' : '始発  まもなく到着';
        else if (T.phase === 'wait') st = T.waitT - T.t < 15 ? '電車がまいります' : '';
        else st = T.phase === 'stop' ? '停車中' : T.pass ? '通過' : '電車がまいります';
        return `${T.num}番線 ${glitch(T.dest, L.A * 0.5)}  ${glitch(st, L.A * 0.4)}`;
      });
      const text = lines.join('|');
      if (led.last === text && Math.random() > L.A * 0.2) continue;
      led.last = text;
      const c = led.tex.userData.canvas, g = c.getContext('2d');
      g.fillStyle = '#080808'; g.fillRect(0, 0, c.width, c.height);
      g.font = `bold 34px ${PR.FONT}`;
      lines.forEach((tx, i) => { g.fillStyle = i ? '#7dff7d' : '#ff9a2a'; g.fillText(tx, 14, 48 + i * 52, c.width - 28); });
      led.tex.needsUpdate = true;
    }
  }
}
function updateTrain(L, T, dt) {
  T.t += dt;
  const dir = T.dir, x0 = T.x;
  if (T.phase === 'wait') {
    if (T.t > T.waitT) {
      T.t = 0; T.pass = !T.final && Math.random() < 0.25 + L.A * 0.3; T.phase = T.pass ? 'pass' : 'arrive';
      T.train.group.visible = true;
      L.events.push({ type: 'announce', near: T, text: T.pass
        ? glitch(`${T.num}番線を電車が通過します。ホームドアから離れてください。`, L.A)
        : T.final ? '1番線に、始発電車がまいります。' : glitch(`まもなく、${T.num}番線に電車がまいります。`, L.A) });
      L.events.push({ type: 'chime', near: T });
    }
  } else if (T.phase === 'arrive') {
    const p = Math.min(1, T.t / 9);
    T.x = T.stop - dir * Math.abs(T.stop - T.start) * (1 - p) * (1 - p);
    if (p >= 1) { T.phase = 'stop'; T.t = 0; }
  } else if (T.phase === 'stop') {
    const open = T.final ? T.t > 1.5 : T.t > 1.5 && T.t < 14;
    T.doorOpen = Math.max(0, Math.min(1, T.doorOpen + (open ? dt : -dt) / 1.2));
    if (!T.final && T.t > 11 && !T.melody) { T.melody = true; L.events.push({ type: 'melody', near: T }); }
    if (!T.final && T.t > 13 && !T.closeMsg) { T.closeMsg = true; L.events.push({ type: 'announce', near: T, text: glitch('ドアが閉まります。', L.A) }); }
    if (!T.final && T.t > 16) { T.phase = 'depart'; T.t = 0; T.melody = T.closeMsg = false; }
  } else if (T.phase === 'depart') {
    const p = Math.min(1, T.t / 10);
    T.x = T.stop + dir * Math.abs(T.end - T.stop) * p * p;
    if (p >= 1) { T.phase = 'wait'; T.t = 0; T.waitT = rand(25, 50) * (1 + L.A); T.train.group.visible = false; }
  } else if (T.phase === 'pass') {
    const p = Math.min(1, T.t / 8);
    T.x = T.start + (T.end - T.start) * p;
    if (p >= 1) { T.phase = 'wait'; T.t = 0; T.waitT = rand(25, 50) * (1 + L.A); T.train.group.visible = false; }
  }
  T.speed = Math.abs(T.x - x0) / Math.max(dt, 1e-4);
  T.train.group.position.x = T.x;
  const o = T.doorOpen;
  for (const d of T.train.doors) {
    if (d.side !== T.side) continue;
    d.l.position.x = d.x - 0.325 - o * 0.62; d.r.position.x = d.x + 0.325 + o * 0.62; d.inner.visible = o > 0.02;
  }
  for (const p of T.panels) { p.l.position.x = p.x - 0.5 - o * 0.95; p.r.position.x = p.x + 0.5 + o * 0.95; }
}
