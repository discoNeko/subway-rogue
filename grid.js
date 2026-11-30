// グリッドと共通定数(循環 import を避けるため独立させている)
export const WALL = 0, FLOOR = 1, TRACK = 2, DOWN = 3, UP = 4, VOID = 5;
export const DEPTH = 4.2;
export const GOAL = 10;
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => a + (Math.random() * (b - a + 1) | 0);
export const pick = (a) => a[Math.random() * a.length | 0];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ゾーン: 床の性格。装飾や天井高に使う
export const Z = { NONE: 0, SHOP: 1, HALL: 2, CORRIDOR: 3, PLATFORM: 4, BACKYARD: 5, WORKS: 6, REST: 7, OLD: 8, LOCKER: 9, OFFICE: 10, ENDLESS: 11, FLOOD: 12, GALLERY: 13 };
export const CH_OF = (zone) => (zone === Z.PLATFORM || zone === Z.OLD ? 4.8 : zone === Z.HALL ? 3.8 : zone === Z.BACKYARD ? 2.7 : 3.2);

export const LINES = [
  { name: '緋線', color: '#e60012' }, { name: '橙線', color: '#f39700' }, { name: '空線', color: '#00a7db' },
  { name: '翠線', color: '#009944' }, { name: '金線', color: '#c9b52f' }, { name: '藤線', color: '#9b7cb6' },
  { name: '鈍線', color: '#8f9aa3' }, { name: '紅線', color: '#d4466c' },
];
export const STATIONS = [
  { k: '忘却坂', r: 'ぼうきゃくざか', e: 'Bokyakuzaka' }, { k: '深泥ヶ丘', r: 'みどろがおか', e: 'Midorogaoka' },
  { k: '無人台', r: 'むじんだい', e: 'Mujindai' }, { k: '逆さ見附', r: 'さかさみつけ', e: 'Sakasa-mitsuke' },
  { k: '鉛町', r: 'なまりちょう', e: 'Namaricho' }, { k: '底ノ宮', r: 'そこのみや', e: 'Sokonomiya' },
  { k: '灯籠橋', r: 'とうろうばし', e: 'Torobashi' }, { k: '冥加', r: 'みょうが', e: 'Myoga' },
  { k: '終点前', r: 'しゅうてんまえ', e: 'Shuten-mae' }, { k: '奈落', r: 'ならく', e: 'Naraku' },
];
export const EXIT_DEST = ['市役所前', '中央公園', '北口商店街', '市立美術館', '県庁通り', '旧市場', 'バスターミナル', '大学病院', '運河通り', '時計塔広場'];
export const anomalyOf = (f) => clamp((f - 2) / 8, 0, 1);   // B2=0 … B10=1
export const stageOf = (f) => (f >= GOAL ? 'final' : f <= 3 ? 'early' : f <= 6 ? 'mid' : 'late');

export function glitch(s, A) {
  if (!s || Math.random() > A * 0.7) return s;
  const r = Math.random();
  if (r < 0.3) { const i = Math.random() * s.length | 0; return s.slice(0, i + 1) + s[i] + s.slice(i + 1); }
  if (r < 0.5) return s.replace(/[一-龠]/g, (c) => (Math.random() < 0.4 ? '＿' : c));
  if (r < 0.62) return [...s].reverse().join('');
  if (r < 0.8) return s.replace(/[一-龠ぁ-んァ-ヶ]+/, 'ここ');
  return s + '…';
}

export function makeGrid(W, Hh) {
  return {
    W, Hh, t: new Uint8Array(W * Hh), well: new Int16Array(W * Hh).fill(-1), zone: new Uint8Array(W * Hh),
    block: new Uint8Array(W * Hh), rects: [], wells: [], spawn: null, signSpots: [], staff: [], clocks: [],
    gates: [], platforms: [], walkways: [], voids: [], decos: [], occupied: [], openPorts: [], doors: [], slots: [], clear: [],
  };
}
export const inb = (G, x, z) => x >= 0 && z >= 0 && x < G.W && z < G.Hh;
export const tAt = (G, x, z) => (inb(G, x, z) ? G.t[z * G.W + x] : WALL);
export function setT(G, x, z, v, zone) {
  if (!inb(G, x, z)) return;
  G.t[z * G.W + x] = v; if (zone !== undefined) G.zone[z * G.W + x] = zone;
}
export function carve(G, x0, z0, w, h, type = FLOOR, zone = 0, light = true) {
  for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) {
    if (!inb(G, x, z)) continue;
    G.t[z * G.W + x] = type; if (zone) G.zone[z * G.W + x] = zone;
  }
  if (type === FLOOR && light) G.rects.push({ x0, z0, w, h, zone });
}
export function addWell(G, kind, x0, z0, w, h, dir, info = {}) {
  const id = G.wells.length, len = dir[0] ? w : h, wid = dir[0] ? h : w;
  const wl = { id, kind, x0, z0, w, h, dir, len, wid, style: 'normal', ...info };
  const [dx, dz] = dir;
  if (dx === 1) { wl.ox = x0; wl.oz = z0 + h / 2; } else if (dx === -1) { wl.ox = x0 + w; wl.oz = z0 + h / 2; }
  else if (dz === 1) { wl.ox = x0 + w / 2; wl.oz = z0; } else { wl.ox = x0 + w / 2; wl.oz = z0 + h; }
  wl.r = Math.atan2(-dz, dx); wl.lx = Math.sin(wl.r); wl.lz = Math.cos(wl.r);
  // 入口の床セルから天井高を決める
  const ex = Math.floor(wl.ox - dx * 0.5 + (dz ? 0 : 0)), ez = Math.floor(wl.oz - dz * 0.5);
  wl.CH = CH_OF(G.zone[clamp(ez, 0, G.Hh - 1) * G.W + clamp(ex, 0, G.W - 1)] || Z.CORRIDOR);
  if (wl.CH > 3.8) wl.CH = 3.8;
  for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) {
    if (!inb(G, x, z)) continue;
    G.t[z * G.W + x] = kind === 'down' ? DOWN : UP; G.well[z * G.W + x] = id;
  }
  G.wells.push(wl); return wl;
}
export function wellLocal(wl, px, pz) {
  const ux = px - wl.ox, uz = pz - wl.oz;
  const u = ux * wl.dir[0] + uz * wl.dir[1];
  return { u, v: ux * wl.lx + uz * wl.lz, t: u / wl.len };
}
// 吹き抜けセル(wx,wz)から(sx,sz)方向へ出る辺が入口か
export function isEntry(wl, wx, wz, sx, sz) {
  return sx === -wl.dir[0] && sz === -wl.dir[1] && wellLocal(wl, wx + 0.5, wz + 0.5).u < 1;
}
// 矩形がすべて壁で、既存の区画と(余白付きで)重ならないか
export function rectFree(G, x0, z0, w, h, margin = 1) {
  if (x0 - margin < 1 || z0 - margin < 1 || x0 + w + margin > G.W - 1 || z0 + h + margin > G.Hh - 1) return false;
  for (const r of G.occupied) {
    if (x0 - margin < r.x0 + r.w && x0 + w + margin > r.x0 && z0 - margin < r.z0 + r.h && z0 + h + margin > r.z0) return false;
  }
  for (let z = z0 - margin; z < z0 + h + margin; z++) for (let x = x0 - margin; x < x0 + w + margin; x++) if (tAt(G, x, z) !== WALL) return false;
  return true;
}
// 床からの距離(BFS)
export function floorDist(G, sx, sz) {
  const d = new Int32Array(G.W * G.Hh).fill(-1);
  const s = Math.floor(sz) * G.W + Math.floor(sx); d[s] = 0;
  const q = [s]; let qi = 0;
  while (qi < q.length) {
    const c = q[qi++], x = c % G.W, z = (c / G.W) | 0;
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz;
      if (!inb(G, nx, nz)) continue;
      const n = nz * G.W + nx;
      if (d[n] >= 0 || G.t[n] !== FLOOR || G.block[n]) continue;
      d[n] = d[c] + 1; q.push(n);
    }
  }
  return d;
}
// 壁沿いの床セルの連なり
export function wallish(G, x, z, sx, sz) {
  const nx = x + sx, nz = z + sz, nt = tAt(G, nx, nz);
  if (nt === WALL) return inb(G, nx, nz);
  if (nt === UP) return !isEntry(G.wells[G.well[nz * G.W + nx]], nx, nz, -sx, -sz);
  return false;
}
export function wallRuns(G, noProp) {
  const runs = [];
  for (const [sx, sz] of DIRS) {
    const alongZ = sx !== 0;
    const outer = alongZ ? G.W : G.Hh, inner = alongZ ? G.Hh : G.W;
    for (let a = 0; a < outer; a++) {
      let cur = null;
      for (let b = 0; b < inner; b++) {
        const x = alongZ ? a : b, z = alongZ ? b : a;
        const ok = tAt(G, x, z) === FLOOR && !noProp[z * G.W + x] && !G.block[z * G.W + x] && wallish(G, x, z, sx, sz);
        if (ok) {
          const zone = G.zone[z * G.W + x];
          if (!cur || cur.zone !== zone) { cur = { side: [sx, sz], alongZ, cells: [], zone }; runs.push(cur); }
          cur.cells.push([x, z]);
        } else cur = null;
      }
    }
  }
  return runs;
}
