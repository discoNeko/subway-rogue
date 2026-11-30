// 駅ブロック(部品)の定義
// 各ブロックはローカル座標(原点=左上, x右, z下, 1m グリッド)で書く。回転は makeB が吸収する。
import { FLOOR, TRACK, VOID, Z, randi, pick, carve, setT, addWell, inb } from './grid.js';

export const SIDE = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };

// ローカル→ワールド変換付きの作業用オブジェクト
export function makeB(G, sz, ox, oz, r) {
  const w = sz.w, h = sz.h;
  const pt = (px, pz) => (r === 0 ? [ox + px, oz + pz] : r === 1 ? [ox + h - pz, oz + px] : r === 2 ? [ox + w - px, oz + h - pz] : [ox + pz, oz + w - px]);
  const dir = ([dx, dz]) => (r === 0 ? [dx, dz] : r === 1 ? [-dz, dx] : r === 2 ? [-dx, -dz] : [dz, -dx]);
  const rect = (lx, lz, rw, rh) => {
    const a = pt(lx, lz), b = pt(lx + rw, lz + rh);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
  };
  const yaw = (ly = 0) => ly - r * Math.PI / 2;
  const B = {
    r, pt, dir, rect, yaw,
    carve: (lx, lz, rw, rh, type = FLOOR, zone = 0, light = true) => { const [x, z, ww, hh] = rect(lx, lz, rw, rh); carve(G, x, z, ww, hh, type, zone, light); },
    pillar: (lx, lz) => { const [x, z] = pt(lx + 0.5, lz + 0.5); setT(G, Math.floor(x), Math.floor(z), 0); },
    block: (lx, lz) => { const [x, z] = pt(lx + 0.5, lz + 0.5); if (inb(G, Math.floor(x), Math.floor(z))) G.block[Math.floor(z) * G.W + Math.floor(x)] = 1; },
    well: (kind, lx, lz, rw, rh, d, info) => { const [x, z, ww, hh] = rect(lx, lz, rw, rh); return addWell(G, kind, x, z, ww, hh, dir(d), info); },
    sign: (px, pz) => { const [x, z] = pt(px, pz); G.signSpots.push({ x, z }); },
    clock: (px, pz) => { const [x, z] = pt(px, pz); G.clocks.push({ x, z }); },
    staff: (px, pz, ly) => { const [x, z] = pt(px, pz); G.staff.push({ x, z, yaw: yaw(ly) }); },
    spawn: (px, pz, d) => { const [x, z] = pt(px, pz); const [fx, fz] = dir(d); G.spawn = { x, z, yaw: Math.atan2(-fx, -fz) }; },
    gate: (lx, lo, hi) => {
      const a = pt(lx + 0.5, lo), b = pt(lx + 0.5, hi);
      const g = Math.abs(a[0] - b[0]) < 0.01 ? { axis: 'x', pos: a[0], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) }
        : { axis: 'z', pos: a[1], lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) };
      G.gates.push(g); return g;
    },
    walkway: (lx, lz, rw, rh, d, speed) => { const [x, z, ww, hh] = rect(lx, lz, rw, rh); G.walkways.push({ x0: x, z0: z, w: ww, h: hh, dir: dir(d), speed }); },
    // 壁ぎわの小物(広告など)を置かない範囲
    keepClear: (lx, lz, rw, rh) => { const [x, z, ww, hh] = rect(lx, lz, rw, rh); G.clear.push({ x0: x, z0: z, w: ww, h: hh }); },
    // 下り口の候補地(使われなければ壁のまま)
    slot: (kind, lx, lz, rw, rh, d) => { const [x, z, ww, hh] = rect(lx, lz, rw, rh); G.slots.push({ kind, x0: x, z0: z, w: ww, h: hh, dir: dir(d) }); },
    void: (lx, lz, rw, rh) => { const [x, z, ww, hh] = rect(lx, lz, rw, rh); carve(G, x, z, ww, hh, VOID); G.voids.push({ x0: x, z0: z, w: ww, h: hh }); },
    platform: (spec) => {
      // ホームは r=0/2 のみ(線路は常に x 方向)
      const xa = pt(spec.px0, 0)[0], xb = pt(spec.px1, 0)[0];
      const ta = pt(spec.tx0 ?? 0, 0)[0], tb = pt(spec.tx1 ?? w, 0)[0];   // 線路の範囲(省略時はブロック幅いっぱい)
      G.platforms.push({
        abandoned: !!spec.abandoned, px0: Math.min(xa, xb), px1: Math.max(xa, xb),
        tx0: Math.min(ta, tb), tx1: Math.max(ta, tb),
        tracks: spec.tracks.map((t) => ({ num: t.num, zc: pt(0, t.zc)[1], edge: pt(0, t.edge)[1], side: r === 2 ? -t.side : t.side })),
        boards: spec.boards ? spec.boards.map((bz) => pt(0, bz)[1]) : [],
      });
    },
    deco: (fn) => G.decos.push((L, T) => fn(L, T, B)),
  };
  return B;
}

// ===== ブロック定義 =====
// size(): {w,h,...}  ports(sz): [{side, at, width}]  build(B, sz)
export const BLOCKS = {
  stairhall: {
    name: '到着階段', rots: [0, 1, 2, 3], weight: 0,
    size: () => ({ w: 10, h: 12 }),
    ports: () => [{ side: 'S', at: 2, width: 6 }, { side: 'E', at: 8, width: 4 }, { side: 'W', at: 8, width: 4 }],
    build(B) {
      B.carve(0, 8, 10, 4, FLOOR, Z.CORRIDOR);
      B.well('up', 3, 0, 4, 8, [0, -1], { role: 'arrive' });
      B.spawn(5, 8.8, [0, 1]);
    },
  },

  concourse: {
    name: '改札コンコース', rots: [0, 1, 2, 3], weight: 0.4, max: 1, group: 'gate',
    size: () => ({ w: 40, h: 26 }),
    ports: () => [{ side: 'W', at: 10, width: 6 }, { side: 'E', at: 10, width: 6 }, { side: 'N', at: 6, width: 4 }, { side: 'N', at: 30, width: 4 }, { side: 'S', at: 6, width: 4 }, { side: 'S', at: 30, width: 4 }],
    build(B) {
      B.carve(0, 0, 40, 26, FLOOR, Z.HALL);
      for (const x of [6, 12, 27, 33]) for (const z of [6, 19]) B.pillar(x, z);
      for (let z = 0; z < 26; z++) if (z < 8 || z >= 18) B.block(20, z);
      B.gate(20, 8, 18);
      B.keepClear(0, 1, 2, 7);   // 券売機の前
      B.sign(20.5, 13); B.sign(10, 13); B.sign(30, 13);
      B.clock(20.5, 3);
      B.staff(22.6, 6.5, Math.PI / 2); B.staff(22.6, 19.5, Math.PI / 2);
      B.deco((L, T) => T.concourse(B));
    },
  },

  passage: {
    name: '連絡通路', rots: [0, 1, 2, 3], weight: 3,
    size: (f = 1) => ({ w: 6, h: randi(22 + f * 2, 40 + f * 4) }),
    ports: (s) => {
      const m = (s.h >> 1) - 2;
      return [{ side: 'N', at: 0, width: 6 }, { side: 'S', at: 0, width: 6 }, { side: 'E', at: m, width: 4 }, { side: 'W', at: m + 2, width: 4 }];
    },
    build(B, s) { B.carve(0, 0, 6, s.h, FLOOR, Z.CORRIDOR); B.sign(3, s.h >> 1); },
  },

  turn: {
    name: '曲がり角', rots: [0, 1, 2, 3], weight: 2.5,
    size: () => ({ w: 14, h: 14, v: Math.random() < 0.5 ? 'T' : 'L' }),
    ports: (s) => (s.v === 'T'
      ? [{ side: 'W', at: 0, width: 6 }, { side: 'E', at: 0, width: 6 }, { side: 'S', at: 4, width: 6 }]
      : [{ side: 'N', at: 0, width: 6 }, { side: 'E', at: 8, width: 6 }]),
    build(B, s) {
      if (s.v === 'T') { B.carve(0, 0, 14, 6, FLOOR, Z.CORRIDOR); B.carve(4, 6, 6, 8, FLOOR, Z.CORRIDOR); B.sign(7, 3); }
      else { B.carve(0, 0, 6, 14, FLOOR, Z.CORRIDOR); B.carve(6, 8, 8, 6, FLOOR, Z.CORRIDOR); B.sign(3, 11); }
      B.deco((L, T) => (s.v === 'T' ? T.mirror(B, [7, 0.4], [7, 10]) : T.mirror(B, [0.4, 13.6], [6, 8])));
    },
  },

  plaza: {
    name: '交差広場', rots: [0], weight: 2,
    size: () => ({ w: 16, h: 16 }),
    ports: () => ['N', 'S', 'E', 'W'].map((side) => ({ side, at: 5, width: 6 })),
    build(B) {
      B.carve(0, 0, 16, 16, FLOOR, Z.HALL);
      for (const [x, z] of [[4, 4], [11, 4], [4, 11], [11, 11]]) B.pillar(x, z);
      B.sign(8, 8); B.clock(8, 12.5);
    },
  },

  mall: {
    name: '地下街', rots: [0, 1, 2, 3], weight: 2, max: 1, maxD: 9,
    size: (f = 1) => ({ w: 8, h: randi(28 + f, 36 + f * 2) }),
    ports: (s) => [{ side: 'N', at: 1, width: 6 }, { side: 'S', at: 1, width: 6 }, { side: 'E', at: (s.h >> 1) - 2, width: 4 }],
    build(B, s) { B.carve(0, 0, 8, s.h, FLOOR, Z.SHOP); B.sign(4, s.h >> 1); },
  },

  island: {
    name: '島式ホーム', rots: [0, 2], weight: 0.5, max: 1, group: 'platform',
    size: () => ({ w: 70, h: 22 }),
    ports: () => [{ side: 'W', at: 8, width: 6 }, { side: 'E', at: 8, width: 6 }],
    build(B) {
      B.carve(0, 2, 70, 5, TRACK, Z.PLATFORM); B.carve(0, 15, 70, 5, TRACK, Z.PLATFORM);
      B.carve(6, 7, 58, 8, FLOOR, Z.PLATFORM);
      B.carve(0, 8, 6, 6, FLOOR, Z.CORRIDOR); B.carve(64, 8, 6, 6, FLOOR, Z.CORRIDOR);
      for (let x = 10; x <= 60; x += 6) B.pillar(x, 10);
      B.platform({ px0: 6, px1: 64, tracks: [{ num: 1, zc: 5.3, edge: 7, side: 1 }, { num: 2, zc: 16.7, edge: 15, side: -1 }], boards: [2, 20] });
      B.sign(19, 11.5); B.sign(51, 11.5); B.clock(36, 11.5);
      B.staff(40, 8.6, 0);
    },
  },

  sideplat: {
    name: '相対式ホーム', rots: [0, 2], weight: 0.6, max: 1, minD: 4, group: 'platform',
    size: () => ({ w: 64, h: 24 }),
    ports: () => [{ side: 'W', at: 2, width: 4 }, { side: 'E', at: 2, width: 4 }, { side: 'W', at: 18, width: 4 }, { side: 'E', at: 18, width: 4 }],
    build(B) {
      B.carve(0, 2, 64, 5, FLOOR, Z.PLATFORM); B.carve(0, 17, 64, 5, FLOOR, Z.PLATFORM);
      // 線路の西端を壁(x=4)で止め、その外側を上下のホームをつなぐ連絡通路にする(片側の口が閉じても両面に行ける)
      B.carve(5, 7, 59, 5, TRACK, Z.PLATFORM); B.carve(5, 12, 59, 5, TRACK, Z.PLATFORM);
      B.carve(0, 7, 4, 10, FLOOR, Z.PLATFORM);
      B.sign(2, 12);
      B.platform({ px0: 5, px1: 64, tx0: 5, tx1: 64, tracks: [{ num: 1, zc: 8.7, edge: 7, side: -1 }, { num: 2, zc: 15.3, edge: 17, side: 1 }], boards: [] });
      B.sign(20, 4.5); B.sign(44, 19.5); B.clock(32, 4.5);
    },
  },

  walkway: {
    name: '動く歩道', rots: [0, 1, 2, 3], weight: 1.2, max: 1, minD: 3,
    size: () => ({ w: 6, h: 40 }),
    ports: () => [{ side: 'N', at: 0, width: 6 }, { side: 'S', at: 0, width: 6 }],
    build(B) {
      B.carve(0, 0, 6, 40, FLOOR, Z.CORRIDOR);
      B.walkway(0.5, 4, 2, 32, [0, 1], 0.9); B.walkway(3.5, 4, 2, 32, [0, -1], 0.9);
      B.sign(3, 2); B.sign(3, 38);
    },
  },

  atrium: {
    name: '吹き抜けホール', rots: [0], weight: 0.8, max: 1, minD: 3, maxD: 8,
    size: () => ({ w: 20, h: 20 }),
    ports: () => ['N', 'S', 'E', 'W'].map((side) => ({ side, at: 7, width: 6 })),
    build(B) { B.carve(0, 0, 20, 20, FLOOR, Z.HALL); B.void(6, 6, 8, 8); B.sign(10, 3); },
  },

  backyard: {
    name: '駅務バックヤード', rots: [0, 1, 2, 3], weight: 1, minD: 4, max: 3,
    size: () => ({ w: 12, h: 20 }),
    ports: () => [{ side: 'N', at: 0, width: 2 }, { side: 'N', at: 10, width: 2 }, { side: 'S', at: 4, width: 2 }],
    build(B) {
      B.carve(0, 0, 2, 20, FLOOR, Z.BACKYARD); B.carve(0, 18, 12, 2, FLOOR, Z.BACKYARD); B.carve(10, 0, 2, 20, FLOOR, Z.BACKYARD);
      B.carve(3, 4, 5, 6, FLOOR, Z.BACKYARD); B.carve(2, 6, 1, 2, FLOOR, Z.BACKYARD, false);
      B.slot('backyard', 4, 10, 2, 7, [0, 1]);   // 職務室の奥から下る階段
    },
  },

  works: {
    name: '工事中の迂回路', rots: [0, 1, 2, 3], weight: 1, minD: 3,
    size: (f = 1) => (Math.random() < 0.5 ? { w: 4, h: 18 + f * 2, v: 'I' } : { w: 14, h: 14, v: 'L' }),
    ports: (s) => (s.v === 'I' ? [{ side: 'N', at: 0, width: 4 }, { side: 'S', at: 0, width: 4 }] : [{ side: 'N', at: 0, width: 4 }, { side: 'E', at: 10, width: 4 }]),
    build(B, s) {
      if (s.v === 'I') B.carve(0, 0, 4, s.h, FLOOR, Z.WORKS);   // 長さは階で変わるので s.h まで彫る
      else { B.carve(0, 0, 4, 14, FLOOR, Z.WORKS); B.carve(4, 10, 10, 4, FLOOR, Z.WORKS); }
    },
  },

  rest: {
    name: '休憩所', rots: [0, 1, 2, 3], weight: 1.2,
    size: () => ({ w: 10, h: 8 }),
    ports: () => [{ side: 'W', at: 2, width: 4 }, { side: 'E', at: 2, width: 4 }, { side: 'N', at: 3, width: 4 }],
    build(B) { B.carve(0, 0, 10, 8, FLOOR, Z.REST); },
  },

  // ===== 口の多い中型ブロック(つながり方を増やす) =====
  cross: {
    name: '十字路', rots: [0], weight: 1.5,
    size: () => ({ w: 18, h: 18 }),
    ports: () => ['N', 'S', 'E', 'W'].map((side) => ({ side, at: 6, width: 6 })),
    build(B) {
      B.carve(6, 0, 6, 18, FLOOR, Z.CORRIDOR); B.carve(0, 6, 18, 6, FLOOR, Z.CORRIDOR);
      B.sign(9, 9);
      B.deco((L, T) => { T.mirror(B, [6.4, 6.4], [12, 12]); T.mirror(B, [11.6, 11.6], [6, 6]); });
    },
  },

  transfer: {
    name: '乗換通路', rots: [0, 1, 2, 3], weight: 1.5, max: 2,
    size: (f = 1) => ({ w: 6, h: randi(40, 46 + f) }),
    ports: (s) => [{ side: 'N', at: 0, width: 6 }, { side: 'S', at: 0, width: 6 },
      { side: 'E', at: 6, width: 4 }, { side: 'W', at: (s.h >> 1) - 2, width: 4 }, { side: 'E', at: s.h - 10, width: 4 }],
    build(B, s) { B.carve(0, 0, 6, s.h, FLOOR, Z.CORRIDOR); B.sign(3, 4); B.sign(3, s.h >> 1); B.sign(3, s.h - 4); },
  },

  split: {
    name: '中島通路', rots: [0, 1, 2, 3], weight: 1.2,
    size: () => ({ w: 12, h: 26 }),
    ports: () => [{ side: 'N', at: 3, width: 6 }, { side: 'S', at: 3, width: 6 }, { side: 'E', at: 11, width: 4 }, { side: 'W', at: 11, width: 4 }],
    build(B) {
      // 真ん中の壁の島を左右に分かれて通る
      B.carve(0, 0, 12, 26, FLOOR, Z.CORRIDOR);
      B.carve(4, 6, 4, 14, 0);
      B.sign(6, 3); B.sign(6, 23);
    },
  },

  ladder: {
    name: '梯子通路', rots: [0, 1, 2, 3], weight: 1, max: 1, minD: 2,
    size: () => ({ w: 20, h: 18 }),
    ports: () => [{ side: 'N', at: 0, width: 4 }, { side: 'N', at: 16, width: 4 }, { side: 'S', at: 0, width: 4 }, { side: 'S', at: 16, width: 4 }, { side: 'E', at: 7, width: 4 }],
    build(B) {
      // 2本の平行な通路を3本の横道でつなぐ(中で小さく回れる)
      B.carve(0, 0, 4, 18, FLOOR, Z.CORRIDOR); B.carve(16, 0, 4, 18, FLOOR, Z.CORRIDOR);
      for (const z of [0, 7, 14]) B.carve(4, z, 12, 4, FLOOR, Z.CORRIDOR);
      B.sign(10, 9); B.sign(2, 9); B.sign(18, 9);
    },
  },

  ushape: {
    name: 'コの字通路', rots: [0, 1, 2, 3], weight: 1,
    size: () => ({ w: 18, h: 16 }),
    ports: () => [{ side: 'E', at: 0, width: 4 }, { side: 'E', at: 11, width: 4 }, { side: 'W', at: 6, width: 4 }, { side: 'N', at: 0, width: 4 }],
    build(B) {
      B.carve(0, 0, 5, 16, FLOOR, Z.CORRIDOR); B.carve(5, 0, 13, 5, FLOOR, Z.CORRIDOR); B.carve(5, 11, 13, 5, FLOOR, Z.CORRIDOR);
      B.sign(2.5, 8);
      B.deco((L, T) => { T.mirror(B, [0.4, 0.4], [5, 5]); T.mirror(B, [0.4, 15.6], [5, 11]); });
    },
  },

  pillarhall: {
    name: '柱の間', rots: [0, 1, 2, 3], weight: 1, max: 1,
    size: () => ({ w: 24, h: 18 }),
    ports: () => [{ side: 'N', at: 3, width: 4 }, { side: 'N', at: 17, width: 4 }, { side: 'S', at: 9, width: 6 }, { side: 'E', at: 7, width: 4 }, { side: 'W', at: 7, width: 4 }],
    build(B) {
      B.carve(0, 0, 24, 18, FLOOR, Z.HALL);
      for (const x of [5, 11, 12, 18]) for (const z of [5, 12]) B.pillar(x, z);
      B.sign(8, 9); B.sign(16, 9); B.clock(12, 2.5);
    },
  },

  shoprow: {
    name: '地下街の辻', rots: [0, 1, 2, 3], weight: 1, max: 1, maxD: 9,
    size: () => ({ w: 26, h: 18 }),
    ports: () => [{ side: 'W', at: 1, width: 6 }, { side: 'E', at: 1, width: 6 }, { side: 'S', at: 9, width: 6 }, { side: 'N', at: 11, width: 4 }],
    build(B) {
      B.carve(0, 0, 26, 8, FLOOR, Z.SHOP); B.carve(9, 8, 8, 10, FLOOR, Z.SHOP);
      B.sign(13, 4); B.clock(13, 14);
    },
  },

  // ===== 隙間埋めの小部屋(filler) =====
  // 配置の最後に、余った接続口の先へ付ける小部屋。ports[0] が入口、2つ目があれば通り抜けられる。chooseBlocks では選ばれない(weight 0)。
  kiosk: {
    name: '売店跡', rots: [0, 1, 2, 3], weight: 0, filler: true,
    size: () => ({ w: 10, h: 7 }),
    ports: () => [{ side: 'S', at: 3, width: 4 }, { side: 'N', at: 3, width: 4 }],
    build(B) { B.carve(0, 0, 10, 7, FLOOR, Z.SHOP); },
  },
  storeroom: {
    name: '倉庫', rots: [0, 1, 2, 3], weight: 0, filler: true, minD: 2,
    size: () => ({ w: 8, h: 9 }),
    ports: () => [{ side: 'S', at: 3, width: 2 }],
    build(B) { B.carve(0, 0, 8, 9, FLOOR, Z.BACKYARD); },
  },
  nook: {
    name: '待合スペース', rots: [0, 1, 2, 3], weight: 0, filler: true,
    size: () => ({ w: 12, h: 6 }),
    ports: () => [{ side: 'S', at: 4, width: 4 }, { side: 'E', at: 1, width: 4 }],
    build(B) { B.carve(0, 0, 12, 6, FLOOR, Z.REST); },
  },
  stub: {
    name: '行き止まり通路', rots: [0, 1, 2, 3], weight: 0, filler: true,
    size: () => ({ w: 4, h: randi(8, 14) }),
    ports: () => [{ side: 'S', at: 0, width: 4 }],
    build(B, s) { B.carve(0, 0, 4, s.h, FLOOR, Z.CORRIDOR); B.sign(2, 2); },
  },

  oldplat: {
    name: '廃ホーム', rots: [0, 2], weight: 0.8, max: 1, minD: 6,
    size: () => ({ w: 48, h: 14 }),
    ports: () => [{ side: 'W', at: 3, width: 4 }, { side: 'E', at: 3, width: 4 }],
    build(B) {
      B.carve(0, 2, 48, 7, FLOOR, Z.OLD); B.carve(0, 9, 48, 5, TRACK, Z.OLD);
      for (let x = 6; x < 44; x += 8) B.pillar(x, 4);
      B.platform({ abandoned: true, px0: 0, px1: 48, tracks: [{ num: 1, zc: 10.7, edge: 9, side: -1 }], boards: [14] });
      B.clock(24, 6);
    },
  },

  // ===== 追加ブロック =====
  crank: {
    name: 'クランク通路', rots: [0, 1, 2, 3], weight: 2,
    size: () => ({ w: 14, h: 22 }),
    ports: () => [{ side: 'N', at: 0, width: 6 }, { side: 'S', at: 8, width: 6 }],
    build(B) {
      B.carve(0, 0, 6, 10, FLOOR, Z.CORRIDOR); B.carve(0, 8, 14, 6, FLOOR, Z.CORRIDOR); B.carve(8, 12, 6, 10, FLOOR, Z.CORRIDOR);
      B.sign(7, 11);
      B.deco((L, T) => { T.mirror(B, [0.4, 13.6], [6, 8]); T.mirror(B, [13.6, 8.4], [8, 14]); });
    },
  },

  colonnade: {
    name: '柱廊', rots: [0, 1, 2, 3], weight: 1.2, max: 1,
    size: () => ({ w: 12, h: 40 }),
    ports: () => [{ side: 'N', at: 3, width: 6 }, { side: 'S', at: 3, width: 6 }, { side: 'E', at: 18, width: 4 }, { side: 'W', at: 18, width: 4 }],
    build(B) {
      B.carve(0, 0, 12, 40, FLOOR, Z.HALL);
      for (let z = 4; z <= 36; z += 5) { B.pillar(3, z); B.pillar(8, z); }
      B.sign(6, 10); B.sign(6, 30); B.clock(6, 20);
    },
  },

  ring: {
    name: 'ロータリー回廊', rots: [0], weight: 1, max: 1, minD: 3,
    size: () => ({ w: 18, h: 18 }),
    ports: () => ['N', 'S', 'E', 'W'].map((side) => ({ side, at: 6, width: 6 })),
    build(B) {
      B.carve(0, 0, 18, 18, FLOOR, Z.CORRIDOR);
      for (let z = 5; z < 13; z++) for (let x = 5; x < 13; x++) B.pillar(x, z);
      B.sign(9, 2.5); B.sign(9, 15.5);
    },
  },

  lockerroom: {
    name: 'コインロッカー室', rots: [0, 1, 2, 3], weight: 0.8, max: 1,
    size: () => ({ w: 10, h: 12 }),
    ports: () => [{ side: 'S', at: 3, width: 4 }],
    build(B) {
      B.carve(0, 0, 10, 12, FLOOR, Z.LOCKER);
      B.deco((L, T) => T.lockerRow(B, 5, 5.5));
    },
  },

  smallgate: {
    // 一度に2〜3人しか通れない小さな改札。片側は柵、もう片側は駅員室(両側に窓口)
    name: '小さな改札', rots: [0, 1, 2, 3], weight: 0.9, max: 1, group: 'gate',
    size: () => ({ w: 18, h: 12 }),
    ports: () => [{ side: 'W', at: 3, width: 4 }, { side: 'E', at: 3, width: 4 }, { side: 'S', at: 1, width: 4 }, { side: 'N', at: 13, width: 4 }],
    build(B) {
      B.carve(0, 0, 18, 12, FLOOR, Z.HALL);
      B.carve(7, 6, 3, 6, 0);                 // 駅員室(壁で囲う)
      for (let z = 0; z < 3; z++) B.block(8, z);
      B.gate(8, 3, 6);
      B.keepClear(1, 0, 6, 2); B.keepClear(5, 6, 7, 6);   // 券売機と駅員室の窓口の前
      B.sign(4, 7.5); B.sign(13.5, 7.5);
      B.clock(13, 10);
      B.staff(10.8, 4.5, -Math.PI / 2);
      B.deco((L, T) => T.smallgate(B));
    },
  },
  exithall: {
    name: '出口ホール', rots: [0, 1, 2, 3], weight: 1, max: 1,
    size: () => ({ w: 16, h: 16 }),
    ports: () => [{ side: 'S', at: 5, width: 6 }, { side: 'E', at: 10, width: 4 }, { side: 'W', at: 10, width: 4 }],
    build(B) {
      B.carve(0, 8, 16, 8, FLOOR, Z.HALL);
      B.well('up', 2, 0, 4, 8, [0, -1], { role: 'exit' });
      B.well('up', 10, 0, 4, 8, [0, -1], { role: 'exit' });
      B.sign(8, 12);
    },
  },

  office: {
    name: '精算所', rots: [0, 1, 2, 3], weight: 0.8, max: 1, maxD: 7,
    size: () => ({ w: 12, h: 10 }),
    ports: () => [{ side: 'S', at: 3, width: 6 }, { side: 'E', at: 4, width: 4 }],
    build(B) {
      B.carve(0, 0, 12, 10, FLOOR, Z.OFFICE);
      B.staff(3, 1.4, 0);
      B.deco((L, T) => { T.officeWindow(B, 3, 'のりこし精算'); T.officeWindow(B, 8.5, 'お忘れ物取扱所'); });
    },
  },

  gallery: {
    name: '行き止まり回廊', rots: [0, 1, 2, 3], weight: 0.8, max: 1, minD: 3,
    size: () => ({ w: 6, h: 24 }),
    ports: () => [{ side: 'N', at: 1, width: 4 }],
    build(B) {
      B.carve(0, 0, 6, 24, FLOOR, Z.GALLERY);
      B.clock(3, 20);
      B.deco((L, T) => T.endBench(B, 3, 23.4));
    },
  },

  flooded: {
    name: '浸水通路', rots: [0, 1, 2, 3], weight: 0.8, max: 1, minD: 5,
    size: () => ({ w: 6, h: 26 }),
    ports: () => [{ side: 'N', at: 0, width: 6 }, { side: 'S', at: 0, width: 6 }],
    build(B, s) {
      B.carve(0, 0, 6, s.h, FLOOR, Z.FLOOD);
      B.deco((L, T) => T.puddles(B, s));
    },
  },

  servicetrack: {
    name: '保守通路', rots: [0, 2], weight: 0.6, max: 1, minD: 5,
    size: () => ({ w: 60, h: 8 }),
    ports: () => [{ side: 'W', at: 0, width: 2 }, { side: 'E', at: 0, width: 2 }],
    build(B) {
      B.carve(0, 0, 60, 2, FLOOR, Z.BACKYARD); B.carve(0, 2, 60, 5, TRACK, Z.BACKYARD);
      B.platform({ abandoned: true, px0: 0, px1: 60, tracks: [{ num: 1, zc: 3.7, edge: 2, side: -1 }], boards: [] });
    },
  },

  endless: {
    name: '無限回廊', rots: [0, 1, 2, 3], weight: 0.7, max: 1, minD: 6,
    size: () => ({ w: 4, h: 60 }),
    ports: () => [{ side: 'N', at: 0, width: 4 }, { side: 'S', at: 0, width: 4 }],
    build(B) { B.carve(0, 0, 4, 60, FLOOR, Z.ENDLESS); },
  },
};

export const sidePort = (sz, p) => {
  const c = p.at + p.width / 2;
  return p.side === 'E' ? [sz.w, c] : p.side === 'W' ? [0, c] : p.side === 'S' ? [c, sz.h] : [c, 0];
};
