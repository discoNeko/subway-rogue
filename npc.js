// 駅の人々(と、紛れ込むもの)
import * as THREE from 'three';
import { FLOOR, DOWN, UP, isEntry, heightAt } from './level.js';
import { keep, lam, bas, pick, rand } from './props.js';

let GEO = null;
function geos() {
  if (GEO) return GEO;
  const k = (g) => keep(g);
  GEO = {
    leg: k(new THREE.BoxGeometry(0.13, 0.8, 0.15).translate(0, -0.4, 0)),
    arm: k(new THREE.BoxGeometry(0.09, 0.6, 0.11).translate(0, -0.3, 0)),
    torso: k(new THREE.BoxGeometry(0.4, 0.6, 0.22)),
    coat: k(new THREE.BoxGeometry(0.44, 0.95, 0.26)),
    skirt: k(new THREE.CylinderGeometry(0.17, 0.25, 0.42, 10)),
    head: k(new THREE.SphereGeometry(0.115, 12, 10)),
    hair: k(new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    cap: k(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 12)),
    bag: k(new THREE.BoxGeometry(0.3, 0.38, 0.14)),
    brief: k(new THREE.BoxGeometry(0.36, 0.26, 0.08)),
    phone: k(new THREE.PlaneGeometry(0.07, 0.13)),
  };
  return GEO;
}
const SKIN = [0xf1c8a6, 0xe0b08a, 0xd29c76, 0xf5d3b8];
const HAIR = [0x141414, 0x1e1a16, 0x3a2a1c, 0x5a4030, 0x8a8a8a];
const SUIT = [0x1d2433, 0x2a2d33, 0x191919, 0x34394a];
const CASUAL = [0xc8402e, 0xe0b23a, 0x3a7a4a, 0x3a5aa8, 0xeeeeee, 0x7a4a8a, 0xd87aa0, 0x5a6a6a];
const COAT = [0xb89a72, 0x8a8478, 0x5a5048, 0x2c2c30, 0x7a3a2a];

export function look(type) {
  const L = { skin: pick(SKIN), hair: pick(HAIR), scale: rand(0.93, 1.07), speed: Math.random() < 0.15 ? rand(1.6, 1.9) : rand(0.95, 1.6) };   // 15% は急ぎ足
  if (type === 'suit') Object.assign(L, { top: pick(SUIT), bottom: null, bag: Math.random() < 0.6 ? 'brief' : null });
  else if (type === 'coat') Object.assign(L, { top: pick(COAT), coat: true, bottom: pick([0x222222, 0x3a3030, L.skin]), bag: Math.random() < 0.5 ? 'brief' : null });
  else if (type === 'student') Object.assign(L, { top: pick([0x1a2238, 0x111111]), skirt: Math.random() < 0.5, bottom: 0x1a2238, bag: 'back', scale: rand(0.88, 0.98) });
  else if (type === 'elder') Object.assign(L, { top: pick(COAT), coat: true, bottom: 0x4a4440, hair: pick([0x9a9a9a, 0xc8c8c8]), speed: rand(0.65, 0.9) });
  else if (type === 'staff') Object.assign(L, { top: 0x1b2a4a, bottom: 0x1b2a4a, cap: true, speed: 1 });
  else Object.assign(L, { top: pick(CASUAL), bottom: pick([0x2f4a78, 0x3a3a3a, 0x6a5a40]), bag: Math.random() < 0.4 ? 'back' : null, hair: pick(HAIR) });
  if (!L.bottom) L.bottom = L.top;
  return L;
}

export function makePerson(lk, opts = {}) {
  const G = geos();
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  body.scale.setScalar(lk.scale);
  if (opts.tall) body.scale.set(lk.scale * 0.82, lk.scale * rand(1.4, 1.7), lk.scale * 0.82);
  const topM = lam(lk.top), botM = lam(lk.bottom), skinM = lam(opts.faceless ? 0x050505 : lk.skin);
  const hip = 0.84;
  const legL = new THREE.Mesh(G.leg, botM), legR = new THREE.Mesh(G.leg, botM);
  legL.position.set(-0.09, hip, 0); legR.position.set(0.09, hip, 0); body.add(legL, legR);
  const torso = new THREE.Mesh(G.torso, topM); torso.position.y = hip + 0.32; body.add(torso);
  if (lk.coat) { const c = new THREE.Mesh(G.coat, topM); c.position.y = hip + 0.12; body.add(c); }
  if (lk.skirt) { const s = new THREE.Mesh(G.skirt, botM); s.position.y = hip - 0.1; body.add(s); }
  const armL = new THREE.Mesh(G.arm, topM), armR = new THREE.Mesh(G.arm, topM);
  armL.position.set(-0.26, hip + 0.58, 0); armR.position.set(0.26, hip + 0.58, 0); body.add(armL, armR);
  const head = new THREE.Mesh(G.head, skinM); head.position.y = hip + 0.78; body.add(head);
  if (!opts.faceless) {
    const hair = new THREE.Mesh(G.hair, lam(lk.hair)); hair.position.y = hip + 0.8; hair.rotation.x = -0.25; body.add(hair);
  }
  if (lk.cap) { const c = new THREE.Mesh(G.cap, lam(0x1b2a4a)); c.position.y = hip + 0.9; body.add(c); }
  if (lk.bag === 'back') { const b = new THREE.Mesh(G.bag, lam(pick([0x222222, 0x8a2a2a, 0x2a4a8a]))); b.position.set(0, hip + 0.32, -0.19); body.add(b); }
  if (lk.bag === 'brief') { const b = new THREE.Mesh(G.brief, lam(0x2a1e16)); b.position.set(0, -0.62, 0.02); armR.add(b); }
  const phone = new THREE.Mesh(G.phone, bas(0xbfe0ff)); phone.position.set(0, hip + 0.5, 0.22); phone.rotation.x = -0.6; phone.visible = false; body.add(phone);
  return { root, body, legL, legR, armL, armR, phone, head, baseSY: body.scale.y };
}

// ===== ナビゲーション =====
export function navOK(L, x, z) {
  if (x < 0 || z < 0 || x >= L.W || z >= L.Hh) return false;
  const i = z * L.W + x, tt = L.t[i];
  if (tt === FLOOR) return !L.block[i] && !L.navBlock[i];
  if (tt === DOWN || tt === UP) return !L.wells[L.well[i]].sealed;
  return false;
}
const isWellT = (tt) => tt === DOWN || tt === UP;
function canStep(L, x, z, nx, nz) {
  const ia = z * L.W + x, ib = nz * L.W + nx;
  const aw = isWellT(L.t[ia]), bw = isWellT(L.t[ib]);
  if (!aw && !bw) return true;
  if (aw && bw) return L.well[ia] === L.well[ib];
  if (bw) return isEntry(L.wells[L.well[ib]], nx, nz, x - nx, z - nz);
  return isEntry(L.wells[L.well[ia]], x, z, nx - x, nz - z);
}
export const zoneOf = (L, x, z) => { const i = Math.floor(z) * L.W + Math.floor(x); return isWellT(L.t[i]) ? L.well[i] + 1 : 0; };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function bfs(L, sx, sz, gx, gz) {
  if (!navOK(L, gx, gz)) return null;
  const W = L.W, N = W * L.Hh;
  const prev = new Int32Array(N).fill(-1);
  const s = sz * W + sx, goal = gz * W + gx;
  prev[s] = s; const q = [s]; let qi = 0;
  while (qi < q.length) {
    const c = q[qi++]; if (c === goal) break;
    const x = c % W, z = (c / W) | 0;
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz, n = nz * W + nx;
      if (nx < 0 || nz < 0 || nx >= W || nz >= L.Hh || prev[n] >= 0) continue;
      if (!navOK(L, nx, nz) || !canStep(L, x, z, nx, nz)) continue;
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] < 0) return null;
  const cells = []; let c = goal;
  while (c !== s) { cells.push([c % W, (c / W) | 0]); c = prev[c]; }
  cells.push([sx, sz]); cells.reverse();
  return cells;
}
function losNav(L, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.25), za = zoneOf(L, a.x, a.z);
  for (let k = 1; k < n; k++) {
    const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (!navOK(L, Math.floor(x), Math.floor(z)) || zoneOf(L, x, z) !== za) return false;
    for (const o of L.obstacles) if (Math.abs(x - o.x) < o.hx + 0.22 && Math.abs(z - o.z) < o.hz + 0.22) return false;
  }
  return true;
}
export function makePath(L, fx, fz, tx, tz) {
  const cells = bfs(L, Math.floor(fx), Math.floor(fz), Math.floor(tx), Math.floor(tz));
  if (!cells) return null;
  const pts = cells.map(([x, z]) => ({ x: x + 0.5, z: z + 0.5 }));
  pts[0] = { x: fx, z: fz }; pts[pts.length - 1] = { x: tx, z: tz };
  const out = [pts[0]]; let a = 0;
  for (let i = 1; i < pts.length; i++) {
    if (zoneOf(L, pts[i].x, pts[i].z) !== zoneOf(L, pts[a].x, pts[a].z)) {
      if (out[out.length - 1] !== pts[i - 1]) out.push(pts[i - 1]);
      out.push(pts[i]); a = i; continue;
    }
    if (!losNav(L, pts[a], pts[i])) { out.push(pts[i - 1]); a = i - 1; }
  }
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}

// ===== 人の管理 =====
export function initNPCs(L, P) {
  // 小物のある床は通らない
  L.navBlock = new Uint8Array(L.W * L.Hh);
  for (const o of L.obstacles) {
    for (let z = Math.floor(o.z - o.hz); z <= Math.floor(o.z + o.hz); z++) for (let x = Math.floor(o.x - o.hx); x <= Math.floor(o.x + o.hx); x++) {
      if (Math.abs(x + 0.5 - o.x) < o.hx && Math.abs(z + 0.5 - o.z) < o.hz && x >= 0 && z >= 0 && x < L.W && z < L.Hh) L.navBlock[z * L.W + x] = 1;
    }
  }
  const A = L.A;
  const base = Math.max(24, Math.min(56, Math.round(L.floorCells.length / 45)));
  const count = Math.round(base * (1 - 0.72 * A) * (L.lowSpec ? 0.65 : 1));
  L.npcs = [];
  L.cloneLook = look('suit'); L.cloneLook.top = 0x3a3d42; L.cloneLook.bag = 'brief'; L.cloneLook.scale = 1;
  const anomalyKinds = [];
  if (A > 0.15) anomalyKinds.push('clone', 'still');
  if (A > 0.3) anomalyKinds.push('starer', 'clone');
  if (A > 0.4) anomalyKinds.push('faceless', 'backwards');
  if (A > 0.5) anomalyKinds.push('tall', 'vanisher', 'vanisher');
  for (let i = 0; i < count; i++) {
    const odd = anomalyKinds.length && Math.random() < A * 0.7 ? pick(anomalyKinds) : null;
    L.npcs.push(spawnNPC(L, odd, P, true));
  }
  for (const s of L.staff) {
    if (Math.random() < A * 0.8) continue;
    const n = spawnNPC(L, null, P, true, 'staff');
    n.x = s.x; n.z = s.z; n.yaw = s.yaw; n.mode = 'post'; n.path = null;
    L.npcs.push(n);
  }
  if (A >= 0.75) {
    const f = spawnNPC(L, 'follower', P, true);
    f.mode = 'gone'; f.timer = rand(15, 30);
    L.npcs.push(f);
  }
  for (const n of L.npcs) L.group.add(n.p.root);
}

function spawnNPC(L, odd, P, initial, forceType) {
  const type = forceType || pick(['suit', 'suit', 'coat', 'coat', 'student', 'casual', 'casual', 'elder']);
  const lk = odd === 'clone' || odd === 'follower' ? { ...L.cloneLook } : look(type);
  if (odd === 'follower') { lk.top = 0x111111; lk.bottom = 0x111111; lk.bag = null; }
  const p = makePerson(lk, { faceless: odd === 'faceless' || odd === 'follower', tall: odd === 'tall' });
  const n = { p, lk, odd, x: 0, z: 0, y: 0, yaw: 0, speed: lk.speed * (odd === 'tall' ? 0.7 : 1), phase: Math.random() * 6, path: null, pi: 0, mode: 'walk', timer: 0, goal: null, moving: 0 };
  if (odd === 'still' || odd === 'starer') n.mode = 'post';
  if (initial) {
    let tries = 0;
    do { const [x, z] = pick(L.floorCells); n.x = x + 0.5; n.z = z + 0.5; tries++; }
    while (tries < 50 && (!navOK(L, Math.floor(n.x), Math.floor(n.z)) || Math.hypot(n.x - P.x, n.z - P.z) < 4));
    n.yaw = Math.random() * 6.28;
    if (odd === 'still') n.yaw = Math.round(n.yaw / (Math.PI / 2)) * (Math.PI / 2);
    if (n.mode === 'walk') chooseGoal(L, n);
  }
  return n;
}

function chooseGoal(L, n) {
  if (n.goal && n.goal.poi) n.goal.poi.busy = null;
  n.goal = null;
  const r = Math.random();
  const portals = L.portals.filter((p) => p.active() && !p.train && !p.odd);
  const oddP = L.portals.filter((p) => p.odd && p.active());
  let tx, tz, goal;
  if (!n.odd && oddP.length && Math.random() < 0.12) { const p = pick(oddP); tx = p.x; tz = p.z; goal = { portal: p }; }
  else if (r < 0.45 && portals.length) { const p = pick(portals); tx = p.x; tz = p.z; goal = { portal: p }; }
  else if (r < 0.85 && L.pois.length) {
    let pool = L.pois.filter((p) => !p.busy);
    if (L.trains.length && Math.random() < 0.35) pool = pool.filter((p) => p.kind === 'wait');
    const poi = pool.length ? pick(pool) : null;
    if (poi) { poi.busy = n; tx = poi.x; tz = poi.z; goal = { poi }; }
  }
  if (!goal) { const [x, z] = pick(L.floorCells); tx = x + 0.5; tz = z + 0.5; goal = { wander: true }; }
  const path = makePath(L, n.x, n.z, tx, tz);
  if (!path) { if (goal.poi) goal.poi.busy = null; n.mode = 'idle'; n.timer = rand(1, 3); return; }
  n.goal = goal; n.path = path; n.pi = 1; n.mode = 'walk';
}

function respawn(L, n, P) {
  const portals = L.portals.filter((p) => p.active());
  if (!portals.length) { n.timer = 2; return; }
  const p = pick(portals);
  if (Math.hypot(p.x - P.x, p.z - P.z) < 3) { n.timer = 1; return; }
  n.x = p.x; n.z = p.z; n.p.root.visible = true; n.mode = 'walk';
  resetNPC(n);
  chooseGoal(L, n);
}
function resetNPC(n) {
  n.hp = undefined; n.fleeing = false; n.fall = 0; n.hitBy = false; n.pose = null; n.role = null; n.robbed = false;
  n.stagT = 0; n.kbT = 0;
  if (n.marker) { n.p.root.remove(n.marker); n.marker = null; }
}

// 台本で動かす人(困っている人・絡む人など)を足す
export function newNPC(L, lk, x, z, yaw, extra = {}) {
  const p = makePerson(lk, extra.opts || {});
  const n = { p, lk, odd: null, x, z, y: 0, yaw, speed: lk.speed, phase: Math.random() * 6, path: null, pi: 0, mode: 'script', timer: 0, goal: null, moving: 0, ...extra };
  delete n.opts;
  L.npcs.push(n); L.group.add(p.root);
  return n;
}
// 殴られた・ぶつかられた。'hit' | 'down' | false を返す
export function hitNPC(L, n, dmg, dx, dz, force = 3.2) {
  if (n.mode === 'gone' || n.mode === 'down' || n.mode === 'getup') return false;
  const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  n.kbx = dx * force; n.kbz = dz * force; n.kbT = 0.28;
  n.yaw = Math.atan2(-dx, -dz);
  n.hp = (n.hp ?? 1) - dmg; n.hitBy = true;
  n.p.phone.visible = false;
  if (n.hp > 0) { n.stagT = 0.45; return 'hit'; }
  if (n.goal && n.goal.poi) n.goal.poi.busy = null;
  n.goal = null; n.path = null; n.mode = 'down';
  n.timer = n.downT ?? (n.odd ? 1.4 : rand(6, 9));
  n.kbx *= 1.4; n.kbz *= 1.4;
  return 'down';
}
// 起き上がったら、プレイヤーから遠い出入り口へ走って逃げる
export function fleeFrom(L, n, P) {
  const ps = L.portals.filter((p) => p.active() && !p.train && !p.odd)
    .sort((a, b) => Math.hypot(b.x - P.x, b.z - P.z) - Math.hypot(a.x - P.x, a.z - P.z));
  for (const p of ps.slice(0, 4)) {
    const path = makePath(L, n.x, n.z, p.x, p.z);
    if (path) { n.goal = { portal: p }; n.path = path; n.pi = 1; n.mode = 'walk'; n.fleeing = true; n.pose = null; return true; }
  }
  n.mode = 'idle'; n.timer = 2; n.pose = null;
  return false;
}

export function updateNPCs(L, dt, P, view, events) {
  const A = L.A;
  // 降車
  for (const T of L.trains || []) {
    if (T.phase === 'stop' && T.doorOpen > 0.9 && !T.alighted && !T.final) {
      T.alighted = true;
      const gone = L.npcs.filter((n) => n.mode === 'gone' && !n.odd);
      const doors = L.portals.filter((p) => p.train === T);
      for (let k = 0; k < Math.min(gone.length, 3 + (Math.random() * 5 | 0)); k++) {
        const n = gone[k], d = pick(doors);
        n.x = d.x + rand(-0.4, 0.4); n.z = d.z; n.p.root.visible = true; n.mode = 'walk';
        chooseGoal(L, n);
      }
    }
    if (T.phase !== 'stop') T.alighted = false;
  }
  for (const n of L.npcs) {
    const dxp = P.x - n.x, dzp = P.z - n.z, dp = Math.hypot(dxp, dzp);
    if (n.mode !== 'script') n.moving = 0;
    if (n.mode === 'gone') {
      n.timer -= dt;
      if (n.timer <= 0) {
        if (n.odd === 'follower') {
          // プレイヤーの後方、見えない位置に現れる
          for (let k = 0; k < 30; k++) {
            const [x, z] = pick(L.floorCells), cx = x + 0.5, cz = z + 0.5, d = Math.hypot(cx - P.x, cz - P.z);
            const dot = ((cx - P.x) * view.fx + (cz - P.z) * view.fz) / (d || 1);
            if (d > 12 && d < 22 && dot < -0.3) { n.x = cx; n.z = cz; n.p.root.visible = true; n.mode = 'follow'; n.timer = 0; break; }
          }
          if (n.mode === 'gone') n.timer = 1;
        } else respawn(L, n, P);
      }
      continue;
    }
    if (n.stagT > 0) n.stagT -= dt;
    if (n.kbT > 0) {
      n.kbT -= dt;
      const nx = n.x + n.kbx * dt, nz = n.z + n.kbz * dt;
      if (navOK(L, Math.floor(nx), Math.floor(nz)) && zoneOf(L, nx, nz) === zoneOf(L, n.x, n.z)) { n.x = nx; n.z = nz; }
    }
    const downish = n.mode === 'down' || n.mode === 'getup';
    if (n.odd === 'vanisher' && dp < 5.5 && !downish) { vanish(n, rand(5, 15)); continue; }
    if (n.mode === 'down') {
      n.timer -= dt;
      if (n.timer <= 0) { n.mode = 'getup'; n.timer = 0.9; }
    } else if (n.mode === 'getup') {
      n.timer -= dt;
      if (n.timer <= 0) {
        if (n.odd && n.odd !== 'guard') { vanish(n, rand(20, 40)); continue; }
        if (n.onGetUp) n.onGetUp(n); else fleeFrom(L, n, P);
      }
    } else if (n.mode === 'script') {
      /* troubles.js / main.js が動かす */
    } else if (n.mode === 'follow') {
      const lookDot = (-dxp * view.fx + -dzp * view.fz) / (dp || 1);
      if (dp < 3.5) { vanish(n, rand(20, 40)); continue; }
      n.yaw = Math.atan2(dxp, dzp);
      if (lookDot > 0.9 && dp < 30) { /* 見られている間は動かない */ }
      else if (dp > 8) {
        n.timer -= dt;
        if (!n.path || n.timer <= 0) { n.path = makePath(L, n.x, n.z, P.x, P.z); n.pi = 1; n.timer = 1; }
        stepPath(L, n, dt, n.speed * (dp > 16 ? 1.6 : 1.1));
      }
    } else if (n.mode === 'post') {
      if (n.odd === 'starer') {
        const target = Math.atan2(dxp, dzp);
        n.yaw += angDiff(n.yaw, target) * Math.min(1, dt * 1.5);
      }
    } else if (n.mode === 'idle') {
      n.timer -= dt;
      const poi = n.goal && n.goal.poi;
      if (poi) n.yaw += angDiff(n.yaw, poi.yaw) * Math.min(1, dt * 4);
      if (poi && poi.kind === 'wait') {
        const T = L.trains.find((t) => t.zc === poi.track.zc);
        if (T && T.phase === 'stop' && T.doorOpen > 0.9 && !T.final) {
          const door = L.portals.filter((p) => p.train === T).sort((a, b) => Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z))[0];
          const path = door && makePath(L, n.x, n.z, door.x, door.z);
          if (path) { poi.busy = null; n.goal = { portal: door }; n.path = path; n.pi = 1; n.mode = 'walk'; n.p.phone.visible = false; }
        } else n.timer = Math.max(n.timer, 1);
      }
      if (n.timer <= 0 && n.mode === 'idle') { n.p.phone.visible = false; chooseGoal(L, n); }
    } else if (n.mode === 'walk') {
      const done = n.stagT > 0 ? false : stepPath(L, n, dt, n.speed * (n.fleeing ? 1.9 : 1));
      if (done) {
        const g = n.goal || {};
        if (g.portal) { if (g.portal.train && g.portal.active() === false) chooseGoal(L, n); else vanish(n, rand(2, 10)); }
        else if (g.poi) { n.mode = 'idle'; n.timer = g.poi.kind === 'wait' ? rand(20, 60) : rand(4, 14); n.p.phone.visible = Math.random() < 0.5; }
        else { n.mode = 'idle'; n.timer = rand(0.5, 3); }
      }
      // 改札のピッ
      if (n.lastX !== undefined) for (const gt of L.gates) {
        const a0 = gt.axis === 'x' ? n.lastX : n.lastZ, a1 = gt.axis === 'x' ? n.x : n.z, o = gt.axis === 'x' ? n.z : n.x;
        if ((a0 - gt.pos) * (a1 - gt.pos) < 0 && o > gt.lo && o < gt.hi && dp < 14) events.push({ type: 'gate', d: dp });
      }
    }
    n.lastX = n.x; n.lastZ = n.z;
    // 動く歩道
    // (流れに逆らって歩く人は流さない: 足の遅い人が逆走レーンで進めなくなるため)
    for (const wk of L.walkways) if (n.x > wk.x0 && n.x < wk.x0 + wk.w && n.z > wk.z0 && n.z < wk.z0 + wk.h && n.mode !== 'gone'
      && !(n.moving && (n.hx || 0) * wk.dir[0] + (n.hz || 0) * wk.dir[1] < -0.3)) { n.x += wk.dir[0] * wk.speed * dt; n.z += wk.dir[1] * wk.speed * dt; }
    // 押し合い・すれ違い
    if (n.mode === 'walk' || n.mode === 'follow') {
      let px = 0, pz = 0;
      const hx = n.hx || 0, hz = n.hz || 0, lx = hz, lz = -hx;   // 進行方向と、よける側(全員同じ側)
      const ghost = n.ghostT > 0;
      for (const m of L.npcs) {
        if (m === n || m.mode === 'gone') continue;
        const ddx = n.x - m.x, ddz = n.z - m.z, d = Math.hypot(ddx, ddz);
        if (!ghost && d > 0 && d < 0.55) { px += ddx / d * (0.55 - d); pz += ddz / d * (0.55 - d); }
        // 前方の人を横によけて追い越す/すれ違う(正面衝突で押し合ったまま止まるのを防ぐ)
        if (n.moving && d > 0 && d < 1.4 && (-ddx * hx - ddz * hz) / d > 0.5) {
          const lat = -ddx * lx - ddz * lz;   // 相手が自分の左右どちらにいるか
          const side = Math.abs(lat) > 0.12 ? -Math.sign(lat) : 1;
          const k = (1.4 - d) * 1.6 * dt;
          px += lx * side * k; pz += lz * side * k;
        }
      }
      if (dp > 0 && dp < 0.65) { px -= dxp / dp * (0.65 - dp) * 1.5; pz -= dzp / dp * (0.65 - dp) * 1.5; }
      const nx = n.x + px * 0.5, nz = n.z + pz * 0.5;
      if (navOK(L, Math.floor(nx), Math.floor(nz)) && zoneOf(L, nx, nz) === zoneOf(L, n.x, n.z)) { n.x = nx; n.z = nz; }
    }
    // 進めていなければ経路を引き直し、それでもだめなら少しの間だけ人をすり抜ける
    if (n.ghostT > 0) n.ghostT -= dt;
    if (n.mode === 'walk' || n.mode === 'follow') {
      n.chkT = (n.chkT || 0) + dt;
      if (n.chkT > 1.2) {
        const moved = Math.hypot(n.x - (n.chkX ?? n.x + 9), n.z - (n.chkZ ?? n.z + 9));
        n.stuckT = moved < 0.35 ? (n.stuckT || 0) + n.chkT : 0;
        n.chkT = 0; n.chkX = n.x; n.chkZ = n.z;
        if (n.stuckT > 0 && n.path && n.pi < n.path.length) {
          const end = n.path[n.path.length - 1];
          const np = makePath(L, n.x, n.z, end.x, end.z);
          if (np) { n.path = np; n.pi = 1; }
          if (n.stuckT > 2.2) { n.ghostT = 1.5; n.stuckT = 0; }
        }
      }
    }
    // 見た目
    n.y = heightAt(L, n.x, n.z);
    const r = n.p.root; r.position.set(n.x, n.y, n.z);
    r.rotation.y = n.yaw + (n.odd === 'backwards' && n.moving ? Math.PI : 0);
    const sw = n.moving ? Math.sin(n.phase) : 0;
    n.p.legL.rotation.x = sw * 0.55; n.p.legR.rotation.x = -sw * 0.55;
    n.p.armL.rotation.x = -sw * 0.45; n.p.armR.rotation.x = sw * 0.45;
    if (n.p.phone.visible) { n.p.armR.rotation.x = -1.1; n.p.armL.rotation.x = -0.9; }
    n.p.body.position.y = n.moving ? Math.abs(Math.cos(n.phase)) * 0.03 : 0;
    // ポーズ(台本の人)
    let lean = 0;
    const pz = n.pose, t = n.phase + performance.now() / 1000;
    if (pz === 'cower') { n.p.armL.rotation.x = -2.3; n.p.armR.rotation.x = -2.1; lean = 0.3; }
    else if (pz === 'taunt') { n.p.armR.rotation.x = -1.3 + Math.sin(t * 5) * 0.35; n.p.armL.rotation.x = Math.sin(t * 2) * 0.2; lean = 0.12; }
    else if (pz === 'windup') { n.p.armR.rotation.x = -2.9; n.p.armL.rotation.x = -0.6; lean = -0.15; }
    else if (pz === 'punch') { n.p.armR.rotation.x = -1.6; n.p.armL.rotation.x = 0.3; lean = 0.3; }
    else if (pz === 'search') { lean = 0.45; n.p.armL.rotation.x = -0.5; n.p.armR.rotation.x = -0.4; }
    else if (pz === 'beg') { n.p.armL.rotation.x = -1.2; n.p.armR.rotation.x = -1.2; lean = 0.2; }
    else if (pz === 'handsup') { n.p.armL.rotation.x = -3.0; n.p.armR.rotation.x = -3.0; lean = -0.05; }
    else if (pz === 'chase') { n.p.armL.rotation.x = -1.5 + sw * 0.2; n.p.armR.rotation.x = -1.5 - sw * 0.2; lean = 0.25; }
    if (pz === 'sit') {
      n.p.legL.rotation.x = n.p.legR.rotation.x = -1.45;
      n.p.body.position.y = -0.74 * n.p.body.scale.x; lean = -0.1;
      n.p.armL.rotation.x = 0.4; n.p.armR.rotation.x = -0.8;
    }
    if (n.stagT > 0) lean -= 0.5 * Math.min(0.45, n.stagT);
    const ft = n.mode === 'down' ? 1 : 0;
    n.fall = (n.fall || 0) + (ft - (n.fall || 0)) * Math.min(1, dt * (ft ? 9 : 3));
    n.p.body.rotation.x = n.fall > 0.02 ? -n.fall * 1.5 : lean;
    // 低いシャッターの下ではかがむ
    let duck = 0;
    for (const b of L.lowBars || []) if (Math.abs(n.x - b.x) < b.hx + 0.3 && Math.abs(n.z - b.z) < b.hz + 0.5) duck = 1;
    n.duck = (n.duck || 0) + (duck - (n.duck || 0)) * Math.min(1, dt * 10);
    n.p.body.scale.y = n.p.baseSY * (1 - 0.45 * n.duck);
  }
}
export function vanish(n, t) {
  if (n.goal && n.goal.poi) n.goal.poi.busy = null;
  n.goal = null; n.mode = 'gone'; n.timer = t; n.p.root.visible = false; n.path = null;
}
export function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
export function stepPath(L, n, dt, speed) {
  if (!n.path || n.pi >= n.path.length) return true;
  const wp = n.path[n.pi];
  const dx = wp.x - n.x, dz = wp.z - n.z, d = Math.hypot(dx, dz);
  const st = speed * dt;
  if (d <= st + 0.05) { n.x = wp.x; n.z = wp.z; n.pi++; return n.pi >= n.path.length; }
  n.x += dx / d * st; n.z += dz / d * st;
  n.hx = dx / d; n.hz = dz / d;
  n.yaw += angDiff(n.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
  n.phase += dt * speed * 5.5; n.moving = 1;
  return false;
}
