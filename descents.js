// 下り口の段階と種類
import * as THREE from 'three';
import { WALL, FLOOR, DOWN, UP, DIRS, GOAL, Z, addWell, carve, floorDist, wallRuns, tAt, inb, randi, pick, shuffle, stageOf } from './grid.js';
import { stubAtPort } from './layout.js';
import * as PR from './props.js';

export const MSG = {
  toilet: '一番奥の個室の扉だけが、開いていた。',
  elevator: '「B?」のボタンを押した。扉が閉まる。',
  hatch: '開いていた床の非常口から、はしごを降りた。',
  stare: '広告の向こうに、通路が続いていた。',
  loop3: '見覚えのない扉を開けた。',
  stareOpen: 'ポスターだと思っていたのは、扉だった。',
  fake: '…さっきと同じ階に出た。',
};

// ===== 計画(グリッドに階段を彫る段階)=====
export function planFloor(G, f, A) {
  const stage = stageOf(f);
  const dist = floorDist(G, G.spawn.x, G.spawn.z);
  const cellOf = (p) => [Math.floor(p.x - p.dir[0] * 0.5 - (p.dir[0] ? 0 : 0)), Math.floor(p.z - p.dir[1] * 0.5)];
  let ports = G.openPorts.map((p) => { const [x, z] = cellOf(p); return { p, d: inb(G, x, z) ? dist[z * G.W + x] : -1 }; })
    .filter((o) => o.d >= 0).sort((a, b) => b.d - a.d);
  const plan = { stage, items: [], realPos: null, reserved: new Set() };
  const take = (o) => { ports = ports.filter((x) => x !== o); };

  const portWell = (o, kind, wellKind, len, info, wid = 4) => {
    const st = stubAtPort(G, o.p, { len, wid, conn: 2 });
    if (!st) return null;
    const [x0, z0, w, h] = st.rect;
    const wl = addWell(G, wellKind, x0, z0, w, h, st.dir, info);
    take(o);
    return wl;
  };
  // 着いた地点のすぐ近くに下り口を置かない: 到着ブロックの接続口は除外し、最遠の 55% 以上離れた口に限る
  const maxD = ports.length ? ports[0].d : 0;
  const minD = Math.max(20, maxD * 0.55);
  const farPorts = () => {
    const far = ports.filter((o) => o.d >= minD && o.p.owner?.id !== 'stairhall');
    return far.length ? far : ports.filter((o) => o.p.owner?.id !== 'stairhall').slice(0, 1);
  };

  // ---- 正規の下り口 ----
  let normal = null;
  if (stage === 'early' || stage === 'mid') {
    const sealed = stage === 'mid' && Math.random() < 0.7;
    for (const o of farPorts()) { normal = portWell(o, 'normal', 'down', 9, { sealed, sealText: '点検中', real: !sealed }); if (normal) break; }
    if (!normal) for (const o of ports) { normal = portWell(o, 'normal', 'down', 9, { sealed, sealText: '点検中', real: !sealed }); if (normal) break; }
    if (normal) plan.items.push({ kind: 'normal', well: normal, real: normal.real });
  }

  // ---- おかしな下り口 ----
  let oddN = 0;
  if (stage === 'early') oddN = f === 3 && Math.random() < 0.4 ? 1 : 0;
  if (stage === 'mid') oddN = normal && normal.sealed ? randi(1, 2) : randi(0, 1);
  if (stage === 'late') oddN = randi(2, 3);
  if (!normal && stage !== 'final' && stage !== 'late') oddN = Math.max(oddN, 1);

  // 遠い半分の床
  const fl = []; for (let i = 0; i < dist.length; i++) if (dist[i] >= 0) fl.push(dist[i]);
  fl.sort((a, b) => a - b);
  const median = Math.max(fl[fl.length >> 1] || 0, Math.min(20, fl[fl.length - 1] || 0));
  const noProp = new Uint8Array(G.W * G.Hh);
  for (const wl of G.wells) for (let z = wl.z0 - 3; z <= wl.z0 + wl.h + 2; z++) for (let x = wl.x0 - 3; x <= wl.x0 + wl.w + 2; x++) if (inb(G, x, z)) noProp[z * G.W + x] = 1;
  for (const g of G.gates) for (let a = g.lo - 2; a < g.hi + 2; a++) for (let b = -3; b <= 3; b++) {
    const x = Math.floor(g.axis === 'x' ? g.pos + b : a), z = Math.floor(g.axis === 'x' ? a : g.pos + b); if (inb(G, x, z)) noProp[z * G.W + x] = 1;
  }
  // 接続口の前の壁には仕掛けを彫らない(あとで閉じた扉や出口が置かれ、重なるため)
  for (const o of G.openPorts) {
    const cx = Math.floor(o.x - o.dir[0] * 0.5), cz = Math.floor(o.z - o.dir[1] * 0.5), r = Math.ceil(o.width / 2) + 2;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (inb(G, cx + dx, cz + dz)) noProp[(cz + dz) * G.W + cx + dx] = 1;
  }
  const runs = () => wallRuns(G, noProp).filter((r) => r.cells.length >= 4 && r.zone !== Z.PLATFORM && r.zone !== Z.OLD
    && dist[r.cells[r.cells.length >> 1][1] * G.W + r.cells[r.cells.length >> 1][0]] >= median);
  const reserve = (cells) => cells.forEach(([x, z]) => {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (inb(G, x + dx, z + dz)) { noProp[(z + dz) * G.W + x + dx] = 1; plan.reserved.add((z + dz) * G.W + x + dx); }
  });

  const wallWell = (kind) => {
    const wid = kind === 'shutter' ? 2 : 1;
    for (const run of shuffle(runs())) {
      const [sx, sz] = run.side;
      for (let tries = 0; tries < 6; tries++) {
        const i = randi(1, run.cells.length - 1 - wid);
        const cells = run.cells.slice(i, i + wid);
        if (cells.length < wid) continue;
        const xs = cells.map((c) => c[0] + sx), zs = cells.map((c) => c[1] + sz);
        let x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0 + 1, h = Math.max(...zs) - z0 + 1;
        const len = 9;
        if (sx === 1) w = len; if (sx === -1) { x0 = x0 - len + 1; w = len; }
        if (sz === 1) h = len; if (sz === -1) { z0 = z0 - len + 1; h = len; }
        let ok = true;
        for (let z = z0 - 1; z < z0 + h + 1 && ok; z++) for (let x = x0 - 1; x < x0 + w + 1 && ok; x++) {
          const back = (sx === 1 && x < x0) || (sx === -1 && x >= x0 + w) || (sz === 1 && z < z0) || (sz === -1 && z >= z0 + h);
          if (back) continue;
          if (x < 1 || z < 1 || x >= G.W - 1 || z >= G.Hh - 1 || tAt(G, x, z) !== WALL) ok = false;
          for (const r of G.occupied) if (x >= r.x0 && x < r.x0 + r.w && z >= r.z0 && z < r.z0 + r.h) ok = false;
        }
        if (!ok) continue;
        const wl = addWell(G, 'down', x0, z0, w, h, [sx, sz], { style: 'narrow', dress: kind });
        G.occupied.push({ x0, z0, w, h });
        reserve(cells);
        return { kind, well: wl, cells, side: [sx, sz], alongZ: run.alongZ };
      }
    }
    return null;
  };
  const wallSpot = (kind) => {
    const need = kind === 'elevator' ? 3 : 2;
    for (const run of shuffle(runs())) {
      if (run.cells.length < need + 2) continue;
      const i = randi(1, run.cells.length - 1 - need);
      const cells = run.cells.slice(i, i + need);
      const [sx, sz] = run.side;
      const mx = cells.reduce((s, c) => s + c[0] + 0.5, 0) / need, mz = cells.reduce((s, c) => s + c[1] + 0.5, 0) / need;
      reserve(cells);
      return { kind, x: mx + sx * 0.5, z: mz + sz * 0.5, side: [sx, sz], cells };
    }
    return null;
  };

  // 壁の奥に部屋を彫る(エレベーターのかご・店)。well を渡すと部屋の奥に下り階段を続ける
  const behind = (cells, sx, sz, start, len) => {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const [cx, cz] of cells) for (const k of [1 + start, start + len]) {
      const x = cx + sx * k, z = cz + sz * k;
      x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z);
    }
    return [x0, z0, x1 - x0 + 1, z1 - z0 + 1];
  };
  const wallFree = ([x0, z0, w, h], sx, sz) => {
    for (let z = z0 - 1; z < z0 + h + 1; z++) for (let x = x0 - 1; x < x0 + w + 1; x++) {
      const back = (sx === 1 && x < x0) || (sx === -1 && x >= x0 + w) || (sz === 1 && z < z0) || (sz === -1 && z >= z0 + h);
      if (back) continue;
      if (x < 1 || z < 1 || x >= G.W - 1 || z >= G.Hh - 1 || tAt(G, x, z) !== WALL) return false;
      for (const r of G.occupied) if (x >= r.x0 && x < r.x0 + r.w && z >= r.z0 && z < r.z0 + r.h) return false;
    }
    return true;
  };
  const wallRoom = (kind, wid, depth, zone, well) => {
    const pool = runs().filter((r) => (kind === 'shop' ? r.zone === Z.SHOP : r.zone !== Z.SHOP));
    for (const run of shuffle(pool)) {
      if (run.cells.length < wid + 2) continue;
      const [sx, sz] = run.side;
      for (let tries = 0; tries < 6; tries++) {
        const i = randi(1, run.cells.length - 1 - wid);
        const cells = run.cells.slice(i, i + wid);
        if (cells.length < wid) continue;
        const all = behind(cells, sx, sz, 0, depth + (well ? well.len : 0));
        if (!wallFree(all, sx, sz)) continue;
        const room = behind(cells, sx, sz, 0, depth);
        carve(G, room[0], room[1], room[2], room[3], FLOOR, zone);
        G.rects[G.rects.length - 1].room = true;
        G.occupied.push({ x0: all[0], z0: all[1], w: all[2], h: all[3] });
        let wl = null;
        if (well) {
          const off = (wid - well.wid) >> 1;
          const wr = behind(cells.slice(off, off + well.wid), sx, sz, depth, well.len);
          wl = addWell(G, 'down', wr[0], wr[1], wr[2], wr[3], [sx, sz], { style: 'narrow', dress: kind });
        }
        reserve(cells);
        for (let z = room[1]; z < room[1] + room[3]; z++) for (let x = room[0]; x < room[0] + room[2]; x++) { noProp[z * G.W + x] = 1; plan.reserved.add(z * G.W + x); }
        const mx = cells.reduce((a, c) => a + c[0] + 0.5, 0) / wid, mz = cells.reduce((a, c) => a + c[1] + 0.5, 0) / wid;
        return { kind, well: wl, room, depth, cells, side: [sx, sz], alongZ: run.alongZ, x: mx + sx * 0.5, z: mz + sz * 0.5 };
      }
    }
    return null;
  };
  // ブロックが用意した候補地(バックヤードの職務室の奥など)
  const slotWell = (kind) => {
    const cands = shuffle(G.slots.filter((sl) => sl.kind === kind && !sl.used));
    for (const sl of cands) {
      const { x0, z0, w, h } = sl;
      let ok = true;
      for (let z = z0; z < z0 + h && ok; z++) for (let x = x0; x < x0 + w && ok; x++) if (tAt(G, x, z) !== WALL) ok = false;
      if (!ok) continue;
      sl.used = true;
      const wl = addWell(G, 'down', x0, z0, w, h, sl.dir, { style: 'narrow', dress: kind });
      return { kind, well: wl, side: sl.dir, alongZ: sl.dir[0] !== 0 };
    }
    return null;
  };

  // 重み付きで順番を決める。店・バックヤードは、その階に地下街・バックヤードがあるときだけ優先して選ぶ
  const kindW = {
    shop: G.placed.includes('mall') || G.placed.includes('shoprow') ? 7 : 0,
    backyard: G.slots.some((sl) => sl.kind === 'backyard') ? 3.5 : 0,
    ramp: 1.7, locker: 1.3, vendgoal: 1.2,   // 場所の条件が厳しく、選ばれても置けないことが多い
  };
  const kinds = ['ramp', 'gap', 'locker', 'shutter', 'toilet', 'elevator', 'hatch', 'stare', 'loop3', 'staffdoor', 'backyard', 'shop', 'vendgoal']
    .map((k) => ({ k, w: kindW[k] ?? 1 })).filter((o) => o.w > 0)
    .map((o) => ({ k: o.k, key: Math.pow(Math.random(), 1 / o.w) })).sort((a, b) => b.key - a.key).map((o) => o.k);
  const odd = [];
  for (const kind of kinds) {
    if (odd.length >= oddN) break;
    let it = null;
    if (kind === 'ramp') { for (const o of farPorts()) { const wl = portWell(o, kind, 'down', 22, { style: 'ramp' }); if (wl) { it = { kind, well: wl }; break; } } }
    else if (kind === 'gap' || kind === 'locker' || kind === 'shutter' || kind === 'vendgoal') it = wallWell(kind);
    else if (kind === 'staffdoor') {
      // 使っていない接続口の「関係者以外立入禁止」の扉が半開きで、奥に階段
      for (const o of farPorts()) {
        const wl = portWell(o, kind, 'down', 9, { style: 'narrow', dress: kind }, 2);
        if (wl) { it = { kind, well: wl, side: wl.dir, alongZ: wl.dir[0] !== 0 }; break; }
      }
    } else if (kind === 'backyard') it = slotWell('backyard');
    else if (kind === 'shop') it = wallRoom('shop', 4, 4, Z.SHOP, { wid: 2, len: 6 });
    else if (kind === 'elevator') it = wallRoom('elevator', 2, 2, Z.OFFICE, null);
    else it = wallSpot(kind);
    if (it) odd.push(it);
  }
  odd.forEach((it, i) => { it.real = stage === 'late' ? i === 0 : true; if (it.well) it.well.real = it.real; if (it.well) it.well.fake = !it.real; });
  if (stage === 'late') shuffle(odd);
  plan.items.push(...odd);
  // 保険: 本物が1つもない
  if (stage !== 'final' && !plan.items.some((it) => it.real)) {
    for (const o of ports) { const wl = portWell(o, 'normal', 'down', 9, { real: true }); if (wl) { plan.items.push({ kind: 'normal', well: wl, real: true }); break; } }
    if (normal && normal.sealed && !plan.items.some((it) => it.real)) { normal.sealed = false; normal.real = true; plan.items[0].real = true; }
  }
  if (stage === 'final') for (const o of ports) { const wl = portWell(o, 'b11', 'down', 9, { sealed: true, sealText: '立入禁止', b11: true }); if (wl) break; }

  // ---- 残りの接続口: 出口 or 閉じた扉 ----
  let en = 1;
  for (const o of ports.slice()) {
    let wl = null;
    if (o.p.width >= 4 && Math.random() < 0.65) wl = portWell(o, 'exit', 'up', 8, { role: 'exit', label: `A${en}` });
    if (wl) en++;
    else G.doors.push(o.p);
  }
  return plan;
}

// ===== 小物と仕掛け(メッシュ構築後)=====
export function buildDescents(L, G, plan) {
  const g = L.group;

  const dark = PR.bas(0x050506);
  for (const it of plan.items) {
    const real = it.real;
    if (it.well) {
      const wl = it.well;
      const front = { x: wl.ox - wl.dir[0] * 0.8, z: wl.oz - wl.dir[1] * 0.8 };
      if (real || L.A > 0.6) L.chimeSpots.push(front);
      if (real) L.realPos = front;
      if (!wl.sealed) L.goalMarks.push({ x: front.x, z: front.z, real, well: wl });
      if (wl.style === 'narrow') dressNarrow(L, G, it);
      if (L.A > 0.3 && it.kind !== 'normal') L.portals.push({ x: wl.ox + wl.dir[0] * (wl.len - 0.7), z: wl.oz + wl.dir[1] * (wl.len - 0.7), active: () => true, odd: true });
      continue;
    }
    // 壁の仕掛け
    const [sx, sz] = it.side;
    const obj = new THREE.Group();
    obj.position.set(it.x, 0, it.z); obj.rotation.y = Math.atan2(-sx, -sz); g.add(obj);
    const trig = { kind: it.kind, x: it.x - sx * 0.55, z: it.z - sz * 0.55, r: 0.55, real, msg: MSG[it.kind], active: () => true, side: [sx, sz] };
    if (it.kind === 'toilet') {
      obj.add(PR.toiletSign());
      if (L.A > 0.2) trig.r = 0.5;
    } else if (it.kind === 'elevator') {
      buildElevator(L, obj, it, trig);
    } else if (it.kind === 'hatch') {
      // 壁ぎわの床の非常口。ふたが開いていて、はしごが下へ続いている
      const hz = 0.55, yel = PR.lam(0xd8b020);
      const hole = PR.plane(obj, 0.8, 0.8, PR.texMat(128, 128, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1a1a1a'); gr.addColorStop(1, '#020202'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
        // 奥へ消えていくはしごの段(だまし絵で深さを出す)
        for (let k = 0; k < 7; k++) { const t = k / 7, y = 6 + t * t * 70, a = 0.9 * (1 - t); c.fillStyle = `rgba(216,176,32,${a})`; c.fillRect(w * 0.3, y, w * 0.4, 4 - t * 2.5); }
        c.fillStyle = 'rgba(216,176,32,.7)'; c.fillRect(w * 0.28, 0, 4, 60); c.fillRect(w * 0.72 - 4, 0, 4, 60);
      }), 0, 0.012, hz);
      hole.rotation.order = 'YXZ'; hole.rotation.x = -Math.PI / 2;
      for (const s2 of [-1, 1]) {
        PR.box(obj, 0.9, 0.025, 0.05, PR.lam(0x222222), 0, 0.012, hz + s2 * 0.425);
        PR.box(obj, 0.05, 0.025, 0.9, PR.lam(0x222222), s2 * 0.425, 0.012, hz);
        PR.box(obj, 0.05, 0.95, 0.05, yel, s2 * 0.3, 0.475, hz - 0.33);   // はしごの手すり
      }
      PR.box(obj, 0.65, 0.05, 0.05, yel, 0, 0.95, hz - 0.33);
      const lid = PR.box(obj, 0.8, 0.8, 0.04, PR.lam(0x8d9296), 0, 0.42, 0.06); lid.rotation.x = -0.08;
      PR.plane(obj, 0.6, 0.16, plate('非常口 開放厳禁', '#fff', '#c00', 200), 0, 0.55, 0.085);
      PR.plane(obj, 0.7, 0.24, plate('非常口 ↓', '#1a8a3e', '#fff', 200), 0, 1.7, 0.02);
      trig.r = 0.42;
    } else if (it.kind === 'stare') {
      // 「見ないで」のポスター。見つめ続けると、扉の輪郭が浮かび上がる(だまし絵)。気づくと本物の扉になる
      const fr = PR.adFrame({ bg: ['#f4f4f4', '#e8e8e8'], t: 'こちらを見ないでください', s: '', a: '#111', shape: 'sun', dark: true }, false);
      obj.add(fr);
      const reveal = PR.plane(obj, 1.1, 1.55, PR.texMat(256, 360, drawDoorLines, false, { transparent: true, opacity: 0, depthWrite: false }), 0, 1.55, 0.09);
      const door = steelDoor(0.4, dark); door.visible = false; obj.add(door);
      trig.active = () => trig.open;
      trig.open = false; trig.stareT = 0; trig.reveal = reveal.material; trig.adPos = { x: it.x, z: it.z, y: 1.55 };
      trig.openMsg = MSG.stareOpen;
      trig.onOpen = () => { fr.visible = false; reveal.visible = false; door.visible = true; };
    } else if (it.kind === 'loop3') {
      const door = new THREE.Group(); obj.add(door);
      PR.box(door, 1.1, 2.1, 0.06, PR.lam(0x6b6e6a), 0, 1.05, 0.03);
      PR.box(door, 0.06, 0.2, 0.06, PR.lam(0x222222), 0.42, 1.0, 0.08);
      door.visible = false;
      trig.active = () => door.visible;
      trig.passes = 0; trig.lastPass = -99; trig.door = door;
    }
    L.triggers.push(trig);
    if (real || L.A > 0.6) L.chimeSpots.push({ x: trig.x, z: trig.z });
    if (real) L.realPos = { x: trig.x, z: trig.z };
    L.goalMarks.push({ x: trig.x, z: trig.z, real, trig });
    if (L.A > 0.3) L.portals.push({ x: trig.x - sx * 0.3, z: trig.z - sz * 0.3, active: trig.active, odd: true });
  }
}

function dressNarrow(L, G, it) {
  if (it.kind === 'staffdoor') return dressStaffDoor(L, it);
  if (it.kind === 'vendgoal') return dressVendGoal(L, it);
  if (it.kind === 'backyard') return dressBackyard(L, it);
  if (it.kind === 'shop') return dressShop(L, G, it);
  const g = L.group, wl = it.well, [sx, sz] = it.side;
  const along = it.alongZ ? [0, 1] : [1, 0];
  const wx = wl.ox, wz = wl.oz;    // 入口(壁の面)中心
  const mount = (obj, off) => { obj.position.set(wx + along[0] * off, 0, wz + along[1] * off); obj.rotation.y = Math.atan2(-sx, -sz); g.add(obj); };
  const aabb = (off, w, d) => { const cx = wx + along[0] * off - sx * d / 2, cz = wz + along[1] * off - sz * d / 2; L.obstacles.push({ x: cx, z: cz, hx: sx ? d / 2 : w / 2, hz: sx ? w / 2 : d / 2 }); };
  const half = wl.wid / 2;
  if (it.kind === 'gap') {
    for (const s of [-1, 1]) {
      const v = PR.vending([{ name: '　', price: 0, col: '#333', stock: 0, fx: () => '' }, { name: '　', price: 0, col: '#333', stock: 0, fx: () => '' }, { name: '　', price: 0, col: '#333', stock: 0, fx: () => '' }], 0x777777);
      mount(v.group, s * (half + 0.62)); aabb(s * (half + 0.62), 1.1, 0.8);
    }
  } else if (it.kind === 'locker') {
    for (const s of [-1, 1]) {
      const lk = PR.lockers(); lk.scale.x = 0.5;
      mount(lk, s * (half + 0.7)); aabb(s * (half + 0.7), 1.35, 0.56);
    }
    const top = new THREE.Group(); PR.box(top, wl.wid, 0.5, 0.55, PR.lam(0x6f8fa8), 0, 1.65, 0.275); mount(top, 0);
  } else if (it.kind === 'shutter') {
    const sh = new THREE.Group();
    PR.plane(sh, wl.wid + 0.2, 1.3, PR.texMat(128, 80, (c, w, h) => { c.fillStyle = '#9aa0a4'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7c8286'; c.lineWidth = 2; for (let y = 3; y < h; y += 6) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } }), 0, 1.95, 0.03);
    PR.box(sh, wl.wid + 0.4, 0.5, 0.3, PR.lam(0x555a5e), 0, 2.85, 0.15);
    mount(sh, 0);
  }
}

// ローカル座標(x: 壁に沿って / z: 通路側が +)→ワールドの当たり判定
function placer(L, cx, cz, sx, sz) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = Math.atan2(-sx, -sz); L.group.add(g);
  const w = (lx, lz) => [cx - sz * lx - sx * lz, cz + sx * lx - sz * lz];
  const block = (lx, lz, w2, d2) => { const [x, z] = w(lx, lz); L.obstacles.push(sx ? { x, z, hx: d2, hz: w2 } : { x, z, hx: w2, hz: d2 }); };
  return { g, w, block };
}

// 鉄の扉(open: 開き具合 rad。正で通路側に開く)
function steelDoor(open, darkMat) {
  const grp = new THREE.Group();
  PR.box(grp, 0.08, 2.18, 0.1, PR.lam(0x9a9fa4), -0.52, 1.09, 0.02); PR.box(grp, 0.08, 2.18, 0.1, PR.lam(0x9a9fa4), 0.52, 1.09, 0.02);
  PR.box(grp, 1.12, 0.08, 0.1, PR.lam(0x9a9fa4), 0, 2.18, 0.02);
  PR.plane(grp, 0.96, 2.12, darkMat, 0, 1.06, 0.004);
  const hinge = new THREE.Group(); hinge.position.set(0.48, 0, 0.03); hinge.rotation.y = open; grp.add(hinge);
  PR.box(hinge, 0.96, 2.1, 0.05, PR.lam(0x6b6e6a), -0.48, 1.05, 0);
  PR.box(hinge, 0.05, 0.2, 0.07, PR.lam(0x222222), -0.86, 1.0, 0.03);
  return grp;
}
function drawDoorLines(c, w, h) {
  c.clearRect(0, 0, w, h);
  c.strokeStyle = 'rgba(40,42,44,.85)'; c.lineWidth = 5;
  c.strokeRect(w * 0.12, h * 0.06, w * 0.76, h * 0.94);
  c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 2; c.strokeRect(w * 0.16, h * 0.1, w * 0.68, h * 0.9);
  c.fillStyle = 'rgba(30,30,30,.9)'; c.fillRect(w * 0.72, h * 0.6, 10, 30);
  const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(0,0,0,.18)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.25)');
  c.fillStyle = g; c.fillRect(w * 0.12, h * 0.06, w * 0.76, h * 0.94);
}
const plate = (text, bg = '#fff', fg = '#c00', wpx = 256) => PR.texMat(wpx, 64, (c, w, h) => {
  c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = `bold 24px ${PR.FONT}`; c.textAlign = 'center'; c.fillText(text, w / 2, 42);
});

// 「B?」のボタンがある自販機。買うと自販機が扉のように開き、奥に細い階段
function dressVendGoal(L, it) {
  const wl = it.well, [sx, sz] = it.side;
  const lx = -sz, lz = sx;                 // 自販機のローカル +x のワールド方向
  const cx = wl.ox, cz = wl.oz;            // 入口(壁の面)の中心
  const items = shuffle([...L.vendItems]).slice(0, 2).map((x) => ({ ...x, stock: 1 + randi(0, 2) }));
  const hinge = new THREE.Group();
  hinge.position.set(cx - lx * 0.55, 0, cz - lz * 0.55); hinge.rotation.y = Math.atan2(-sx, -sz); L.group.add(hinge);
  let v = null;
  const obst = { x: cx - sx * 0.4, z: cz - sz * 0.4, hx: sx ? 0.4 : 0.55, hz: sx ? 0.55 : 0.4 };
  const swing = { obj: hinge, to: hinge.rotation.y - 1.25, open: false };
  const bq = { name: 'B?', price: 130, col: '#151515', stock: 1, fx: () => {
    if (swing.open) return '…';
    swing.open = true;
    L.obstacles.splice(L.obstacles.indexOf(obst), 1);
    L.vendings.splice(L.vendings.indexOf(v), 1);
    return '…ガコン。自販機が、扉のように開いた。';
  } };
  v = PR.vending([...items, bq], 0x9a9fa4);
  v.group.position.set(0.55, 0, 0); hinge.add(v.group);
  v.x = cx - sx * 0.4; v.z = cz - sz * 0.4; v.fx = -sx; v.fz = -sz;
  L.vendings.push(v); L.obstacles.push(obst); L.swings.push(swing);
}
// 関係者以外立入禁止の両開き扉。片方だけ半開きで、奥に階段
function dressStaffDoor(L, it) {
  const wl = it.well, [sx, sz] = wl.dir, ch = wl.CH;
  const { g, block } = placer(L, wl.ox, wl.oz, sx, sz);
  const frame = PR.lam(0x9a9fa4), leaf = PR.lam(0x7d8286);
  PR.box(g, 0.08, 2.24, 0.14, frame, -1.0, 1.12, 0); PR.box(g, 0.08, 2.24, 0.14, frame, 1.0, 1.12, 0);
  PR.box(g, 2.08, ch - 2.2, 0.14, PR.lam(0xb8bab4), 0, (ch + 2.2) / 2, 0);
  PR.box(g, 0.96, 2.18, 0.05, leaf, -0.5, 1.09, 0.01);
  PR.plane(g, 0.8, 0.2, plate('関係者以外立入禁止'), -0.5, 1.6, 0.04);
  block(-0.5, 0.01, 0.5, 0.06);
  const hinge = new THREE.Group(); hinge.position.set(0.98, 0, 0.01); hinge.rotation.y = 0.85; g.add(hinge);
  PR.box(hinge, 0.96, 2.18, 0.05, leaf, -0.48, 1.09, 0);
  PR.plane(hinge, 0.8, 0.2, plate('関係者以外立入禁止'), -0.48, 1.6, 0.03);
  PR.box(hinge, 0.05, 0.2, 0.07, PR.lam(0x222222), -0.86, 1.0, 0.04);
}
// バックヤードの職務室の奥の階段
function dressBackyard(L, it) {
  const wl = it.well, [sx, sz] = wl.dir;
  const { g } = placer(L, wl.ox, wl.oz, sx, sz);
  PR.plane(g, 1.4, 0.3, plate('職員用階段 足元注意', '#ffcc00', '#111'), 0, wl.CH - 0.35, 0.01);
  PR.plane(g, 2, 0.12, PR.texMat(128, 16, (c, w, h) => { c.fillStyle = '#ffcc00'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; for (let i = -h; i < w; i += 16) { c.beginPath(); c.moveTo(i, h); c.lineTo(i + 8, h); c.lineTo(i + 8 + h, 0); c.lineTo(i + h, 0); c.fill(); } }), 0, 0.006, 0.08).rotation.x = -Math.PI / 2;
}
// 地下街の店。中に入れて、奥ののれんの先に従業員用の階段
function dressShop(L, G, it) {
  const [sx, sz] = it.side, D = it.depth, ch = L.chAt(it.x - sx * 0.5, it.z - sz * 0.5);
  const { g, block } = placer(L, it.x, it.z, sx, sz);
  // 店先: 看板と、上の壁
  const sign = PR.shopSign(randi(0, 5), 4.0); sign.position.set(0, 2.75, 0); g.add(sign);
  PR.box(g, 4.0, ch - 2.45, 0.1, PR.lam(0xb8bab4), 0, (ch + 2.45) / 2, 0.05);
  // 棚(両側の壁ぞい)
  const shelfMat = PR.lam(0xd8d4c8), cols = [0xd04040, 0x3a7bd5, 0xe8c040, 0x40a060, 0xf0f0f0, 0xe07a30];
  for (const s of [-1, 1]) {
    const lx = s * 1.68, len = D - 1.4, lz = -0.7 - len / 2;
    const shelf = new THREE.Group(); shelf.position.set(lx, 0, lz); g.add(shelf);
    PR.box(shelf, 0.6, 1.7, len, shelfMat, 0, 0.85, 0);
    for (const y of [0.45, 0.9, 1.35]) for (let k = 0; k < len / 0.35 - 1; k++) PR.box(shelf, 0.22, 0.25, 0.22, PR.lam(pick(cols)), -s * 0.2, y + 0.14, -len / 2 + 0.35 + k * 0.35);
    block(lx, lz, 0.32, len / 2);
  }
  // レジ台
  PR.box(g, 0.9, 1.0, 0.5, PR.lam(0x8a6a4a), 0.9, 0.5, -D + 0.7); block(0.9, -D + 0.7, 0.45, 0.25);
  // 奥ののれん「従業員専用」
  const noren = PR.texMat(256, 96, (c, w, h) => {
    c.fillStyle = '#1d2a4a'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(w / 2 - 2, 20, 4, h);
    c.fillStyle = '#fff'; c.font = `bold 30px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('従業員専用', w / 2, 52);
  }, false, { side: THREE.DoubleSide });
  PR.plane(g, 1.9, 0.75, noren, 0, ch - 0.55, -D + 0.02);
}
// 乗れるエレベーター。近づくと扉が開き、かごに入ると閉まって下へ
function buildElevator(L, obj, it, trig) {
  const [sx, sz] = it.side, ch = L.chAt(it.x - sx * 0.5, it.z - sz * 0.5);
  const steel = PR.lam(0x9aa0a6), light = PR.lam(0xc8ccd0);
  // 正面の枠(両脇と上)
  for (const s of [-1, 1]) PR.box(obj, 0.36, ch, 0.14, steel, s * 0.82, ch / 2, 0.04);
  PR.box(obj, 1.3, ch - 2.15, 0.14, steel, 0, (ch + 2.15) / 2, 0.04);
  PR.plane(obj, 0.5, 0.22, PR.texMat(128, 56, (c, w, h) => { c.fillStyle = '#111'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff7a2a'; c.font = `bold 40px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('B?', w / 2, 44); }), 0, 2.4, 0.115);
  PR.box(obj, 0.12, 0.25, 0.04, light, 0.82, 1.2, 0.13);
  PR.plane(obj, 0.06, 0.06, PR.bas(0xffb030), 0.82, 1.24, 0.151);
  // かごの中
  const cabH = 2.4;
  PR.plane(obj, 2.0, cabH, steel, 0, cabH / 2, -1.97);
  PR.plane(obj, 2.0, cabH, steel, -0.97, cabH / 2, -1.0, Math.PI / 2);
  PR.plane(obj, 2.0, cabH, steel, 0.97, cabH / 2, -1.0, -Math.PI / 2);
  const fl = PR.plane(obj, 1.94, 1.94, PR.lam(0x3d3f42), 0, 0.006, -1.0); fl.rotation.x = -Math.PI / 2;
  const ce = PR.plane(obj, 1.94, 1.94, PR.lam(0xd8dad4), 0, cabH, -1.0); ce.rotation.x = Math.PI / 2;
  const lp = PR.plane(obj, 1.0, 0.5, PR.bas(0xfff6e0), 0, cabH - 0.01, -1.0); lp.rotation.x = Math.PI / 2;
  PR.box(obj, 0.04, 0.6, 0.22, PR.lam(0x222222), 0.95, 1.2, -0.45);
  PR.plane(obj, 0.12, 0.08, PR.texMat(64, 40, (c, w, h) => { c.fillStyle = '#222'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff7a2a'; c.font = `bold 26px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('B?', w / 2, 30); }), 0.928, 1.25, -0.45, -Math.PI / 2);
  // 扉(左右に開く)
  const dl = PR.box(obj, 0.66, 2.15, 0.04, light, -0.33, 1.075, -0.02);
  const dr = PR.box(obj, 0.66, 2.15, 0.04, light, 0.33, 1.075, -0.02);
  // 枠の当たり判定
  const w = (lx, lz) => [it.x - sz * lx - sx * lz, it.z + sx * lx - sz * lz];
  for (const s of [-1, 1]) { const [x, z] = w(s * 0.82, 0.04); L.obstacles.push(sx ? { x, z, hx: 0.08, hz: 0.18 } : { x, z, hx: 0.18, hz: 0.08 }); }
  const [rx0, rz0, rw, rh] = it.room;
  trig.r = 0; trig.doorL = dl; trig.doorR = dr; trig.openAmt = 0; trig.ride = 0;
  trig.cab = { x0: rx0 + 0.2, z0: rz0 + 0.2, x1: rx0 + rw - 0.2, z1: rz0 + rh - 0.2 };
  trig.active = () => !trig.sealed;
}

// ===== 一度通ったハズレを封鎖する =====
export function sealFake(L, src) {
  let x, z, nx, nz, w;
  if (src.well) {
    const wl = src.well;
    wl.sealed = true; wl.fake = false;
    nx = -wl.dir[0]; nz = -wl.dir[1]; w = Math.max(1.2, wl.wid);
    x = wl.ox + nx * 0.35; z = wl.oz + nz * 0.35;
  } else if (src.trig) {
    const tg = src.trig;
    tg.sealed = true; tg.active = () => false;
    const [sx, sz] = tg.side || [0, 1];
    nx = -sx; nz = -sz; w = tg.kind === 'elevator' ? 1.8 : 1.4;
    x = tg.x + nx * 0.1; z = tg.z + nz * 0.1;
    L.obstacles.push({ x, z, hx: nx ? 0.15 : w / 2, hz: nx ? w / 2 : 0.15 });
  } else return;
  // 盲導鈴と、人が吸い込まれていく出入り口を止める
  L.chimeSpots = L.chimeSpots.filter((c) => Math.hypot(c.x - x, c.z - z) > 3);
  L.portals = L.portals.filter((p) => !p.odd || (Math.hypot(p.x - x, p.z - z) > 3
    && !(src.well && L.well[Math.floor(p.z) * L.W + Math.floor(p.x)] === src.well.id)));
  if (L.realPos && Math.hypot(L.realPos.x - x, L.realPos.z - z) < 3) L.realPos = null;
  hideGoalMark(L, src);
  barrier(L, x, z, nx, nz, w);
}
// 封鎖したハズレの緑丸を、構内図(壁の地図と書き写した地図)から消す
export function hideGoalMark(L, src) {
  for (const m of L.goalMarks) {
    if ((src.well && m.well === src.well) || (src.trig && (m.trig === src.trig || (src.trig.well && m.well === src.trig.well)))) m.hidden = true;
  }
  L.mapDirty = true;
  for (const fn of L.boardRedraws) fn();
}
function barrier(L, x, z, nx, nz, w) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z); grp.rotation.y = Math.atan2(nx, nz); L.group.add(grp);
  const stripe = PR.texMat(256, 32, (c, cw, ch) => {
    c.fillStyle = '#ffcc00'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#111';
    for (let i = -ch; i < cw; i += 32) { c.beginPath(); c.moveTo(i, ch); c.lineTo(i + 16, ch); c.lineTo(i + 16 + ch, 0); c.lineTo(i + ch, 0); c.fill(); }
  }, true);
  for (const y of [0.55, 0.95]) PR.box(grp, w, 0.12, 0.04, stripe, 0, y, 0);
  for (const s of [-1, 1]) { PR.box(grp, 0.05, 1.05, 0.05, PR.lam(0xffcc00), s * (w / 2 - 0.05), 0.52, 0); PR.box(grp, 0.3, 0.04, 0.3, PR.lam(0x222222), s * (w / 2 - 0.05), 0.02, 0); }
  PR.plane(grp, 0.9, 0.32, PR.texMat(256, 90, (c, cw, ch) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, cw, ch); c.strokeStyle = '#c00'; c.lineWidth = 6; c.strokeRect(3, 3, cw - 6, ch - 6);
    c.fillStyle = '#c00'; c.font = `bold 46px ${PR.FONT}`; c.textAlign = 'center'; c.fillText('通行止め', cw / 2, 62);
  }), 0, 1.3, 0.03);
  PR.box(grp, 0.9, 0.34, 0.02, PR.lam(0xdddddd), 0, 1.3, 0.005);
}
