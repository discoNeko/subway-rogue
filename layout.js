// ブロックを接続口でつないで1つの階を組み立てる
import { makeGrid, carve, rectFree, tAt, WALL, FLOOR, Z, GOAL, randi, pick, shuffle, clamp } from './grid.js';
import { BLOCKS, SIDE, makeB, sidePort } from './blocks.js';

// 深い階ほど配置に使う領域を広げる
const gridSize = (f) => [170 + f * 14, 140 + f * 11];
const rotDir = (d, r) => (r === 0 ? d : r === 1 ? [-d[1], d[0]] : r === 2 ? [-d[0], -d[1]] : [d[1], -d[0]]);
const rotPt = (px, pz, sz, r) => (r === 0 ? [px, pz] : r === 1 ? [sz.h - pz, px] : r === 2 ? [sz.w - px, sz.h - pz] : [pz, sz.w - px]);

function chooseBlocks(f, A) {
  // B1: 4〜5 個 → B10: 12〜13 個
  const count = clamp(4 + Math.round((f - 1) * 0.9) + randi(0, 1), 4, 14);
  const list = [];
  const used = {};
  const add = (id) => { list.push(id); used[id] = (used[id] || 0) + 1; if (BLOCKS[id].group) used[BLOCKS[id].group] = 1; };
  if ([1, 5, 9].includes(f)) add('concourse');
  if ([3, 6, 10].includes(f)) add('island');
  while (list.length < count - 1) {
    const pool = Object.entries(BLOCKS).filter(([id, b]) => b.weight > 0
      && (b.minD || 1) <= f && (b.maxD || 99) >= f
      && (!b.max || (used[id] || 0) < b.max) && !(b.group && used[b.group]));
    const tot = pool.reduce((s, [id, b]) => s + b.weight * (id === 'backyard' || id === 'works' ? 1 + A : 1), 0);
    let r = Math.random() * tot, pickId = pool[0][0];
    for (const [id, b] of pool) { r -= b.weight * (id === 'backyard' || id === 'works' ? 1 + A : 1); if (r <= 0) { pickId = id; break; } }
    add(pickId);
  }
  return list;
}

function placeBlock(G, id, sz, ox, oz, r) {
  const def = BLOCKS[id];
  const B = makeB(G, sz, ox, oz, r);
  def.build(B, sz);
  const ww = r % 2 ? sz.h : sz.w, hh = r % 2 ? sz.w : sz.h;
  const rec = { x0: ox, z0: oz, w: ww, h: hh, id };
  G.occupied.push(rec);
  const ports = def.ports(sz).map((p) => {
    const [lx, lz] = sidePort(sz, p);
    const [px, pz] = rotPt(lx, lz, sz, r);
    return { x: ox + px, z: oz + pz, dir: rotDir(SIDE[p.side], r), width: p.width, owner: rec };
  });
  return { rec, ports };
}

function connectorRect(p, len, width) {
  const [dx, dz] = p.dir, hw = width / 2;
  if (dx === 1) return [p.x, p.z - hw, len, width];
  if (dx === -1) return [p.x - len, p.z - hw, len, width];
  if (dz === 1) return [p.x - hw, p.z, width, len];
  return [p.x - hw, p.z - len, width, len];
}

export function layoutFloor(f, A) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const G = tryLayout(f, A);
    if (G) return G;
  }
  return tryLayout(f, A, true);
}

function tryLayout(f, A, force = false) {
  const [GW, GH] = gridSize(f);
  const G = makeGrid(GW, GH);
  G.depth = f;
  const want = chooseBlocks(f, A);
  // 到着階段
  const sh = BLOCKS.stairhall, ssz = sh.size(f), sr = randi(0, 3);
  const start = placeBlock(G, 'stairhall', ssz, (GW >> 1) - 6 + randi(-20, 20), (GH >> 1) - 6 + randi(-15, 15), sr);
  let open = start.ports.slice();
  const placed = ['stairhall'];
  for (const id of want) {
    const def = BLOCKS[id];
    // 置ける候補をいくつか集め、全体がまとまる(外接矩形が広がりにくい・中心に近い)ものを選ぶ
    const box = occBox(G);
    const found = [];
    for (let t = 0; t < 120 && found.length < 16; t++) {
      if (!open.length) break;
      const p = pick(open);
      const sz = def.size(f);
      const ports = def.ports(sz);
      const cands = [];
      ports.forEach((q, qi) => def.rots.forEach((r) => {
        const d = rotDir(SIDE[q.side], r);
        if (d[0] === -p.dir[0] && d[1] === -p.dir[1]) cands.push({ q, qi, r });
      }));
      if (!cands.length) continue;
      const { q, qi, r } = pick(cands);
      const len = randi(2, 5 + Math.floor(f * 0.6));
      const [lx, lz] = sidePort(sz, q), [qx, qz] = rotPt(lx, lz, sz, r);
      const ox = p.x + p.dir[0] * len - qx, oz = p.z + p.dir[1] * len - qz;
      const ww = r % 2 ? sz.h : sz.w, hh = r % 2 ? sz.w : sz.h;
      const width = Math.min(p.width, q.width);
      const cr = connectorRect(p, len, width);
      if (!rectFree(G, ox, oz, ww, hh, 1)) continue;
      // 接続通路の部分(両端は既存ブロックに接するので余白0で確認)
      if (!rectFree(G, cr[0], cr[1], cr[2], cr[3], 0)) continue;
      found.push({ p, sz, qi, r, ox, oz, cr, score: compactScore(box, ox, oz, ww, hh) });
    }
    if (!found.length) continue;
    found.sort((a, b) => a.score - b.score);
    const c = pick(found.slice(0, Math.min(3, found.length)));
    const res = placeBlock(G, id, c.sz, c.ox, c.oz, c.r);
    carve(G, c.cr[0], c.cr[1], c.cr[2], c.cr[3], FLOOR, Z.CORRIDOR);
    G.occupied.push({ x0: c.cr[0], z0: c.cr[1], w: c.cr[2], h: c.cr[3] });
    open = open.filter((o) => o !== c.p);
    res.ports.forEach((o, i) => { if (i !== c.qi) open.push(o); });
    placed.push(id);
  }
  const need = want.filter((id) => BLOCKS[id].group === 'platform' || id === 'concourse');
  if (!force && need.some((id) => !placed.includes(id))) return null;
  if (!force && placed.length < Math.min(want.length + 1, 4)) return null;
  // 出口・下り口・閉じた扉のために残しておく接続口の数
  const keep = 5 + Math.ceil(f / 3);
  // 回り道: 近い組から試す
  let loops = 0;
  const maxLoops = 2 + Math.ceil(f / 2);
  const pairs = [];
  for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) {
    if (open[i].owner === open[j].owner) continue;
    pairs.push({ p: open[i], q: open[j], d: Math.abs(open[i].x - open[j].x) + Math.abs(open[i].z - open[j].z) + Math.random() * 12 });
  }
  pairs.sort((a, b) => a.d - b.d);
  for (const { p, q } of pairs) {
    if (loops >= maxLoops || open.length - 2 < keep) break;
    if (!open.includes(p) || !open.includes(q)) continue;
    if (tryLoop(G, p, q)) { open = open.filter((o) => o !== p && o !== q); loops++; }
  }
  // 隙間埋め: 余った口のうち、内側(すでに部屋がある範囲)を向いたものから小部屋を付ける
  const fillers = [];
  const box = occBox(G);
  const inward = (p) => {
    const tx = p.x + p.dir[0] * 8, tz = p.z + p.dir[1] * 8;
    return tx > box.x0 && tx < box.x1 && tz > box.z0 && tz < box.z1 ? 0 : 1;
  };
  const queue = shuffle(open.slice()).sort((a, b) => inward(a) - inward(b));
  const maxFill = 2 + Math.ceil(f / 2);
  while (queue.length && fillers.length < maxFill) {
    const p = queue.shift();
    if (!open.includes(p) || p.owner?.id === 'stairhall') continue;
    // 口を減らす(行き止まり)のは余裕があるときだけ。足りなければ通り抜けられる部屋に限る
    const res = tryFiller(G, f, p, open.length - 1 >= keep);
    if (!res) continue;
    open = open.filter((o) => o !== p);
    open.push(...res.ports); queue.push(...res.ports.filter((o) => inward(o) === 0));
    fillers.push(res.id);
  }
  G.openPorts = open;
  G.placed = placed;
  G.fillers = fillers;
  return G;
}

// 床のある範囲(外接矩形)
function occBox(G) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const r of G.occupied) { x0 = Math.min(x0, r.x0); z0 = Math.min(z0, r.z0); x1 = Math.max(x1, r.x0 + r.w); z1 = Math.max(z1, r.z0 + r.h); }
  return { x0, z0, x1, z1 };
}

// 小さいほど「まとまる」置き方: 外接矩形の広がり + 細長さ + 中心からの距離
function compactScore(box, ox, oz, ww, hh) {
  const x0 = Math.min(box.x0, ox), z0 = Math.min(box.z0, oz), x1 = Math.max(box.x1, ox + ww), z1 = Math.max(box.z1, oz + hh);
  const w0 = box.x1 - box.x0, h0 = box.z1 - box.z0, w1 = x1 - x0, h1 = z1 - z0;
  const grow = Math.sqrt(w1 * h1) - Math.sqrt(w0 * h0);
  const longS = Math.max(w1, h1), shortS = Math.min(w1, h1);
  const thin = Math.max(0, longS - 1.4 * shortS) - Math.max(0, Math.max(w0, h0) - 1.4 * Math.min(w0, h0));
  const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
  const dist = Math.hypot(ox + ww / 2 - cx, oz + hh / 2 - cz);
  return grow + 0.5 * Math.max(0, thin) + 0.25 * dist;
}

// 接続口の先に小部屋を付ける。付けられたら { id, ports(新しくできた口) } を返す
function tryFiller(G, f, p, deadEndOk) {
  const ids = shuffle(Object.keys(BLOCKS).filter((id) => BLOCKS[id].filler && (BLOCKS[id].minD || 1) <= f));
  for (const id of ids) {
    const def = BLOCKS[id];
    for (let t = 0; t < 4; t++) {
      const sz = def.size(f);
      const qs = def.ports(sz), q = qs[0];
      if (q.width > p.width || (qs.length < 2 && !deadEndOk)) continue;
      const rs = def.rots.filter((r) => { const d = rotDir(SIDE[q.side], r); return d[0] === -p.dir[0] && d[1] === -p.dir[1]; });
      if (!rs.length) continue;
      const r = pick(rs), len = randi(1, 3);
      const [lx, lz] = sidePort(sz, q), [qx, qz] = rotPt(lx, lz, sz, r);
      const ox = p.x + p.dir[0] * len - qx, oz = p.z + p.dir[1] * len - qz;
      const ww = r % 2 ? sz.h : sz.w, hh = r % 2 ? sz.w : sz.h;
      const cr = connectorRect(p, len, q.width);
      if (!rectFree(G, ox, oz, ww, hh, 1) || !rectFree(G, cr[0], cr[1], cr[2], cr[3], 0)) continue;
      const res = placeBlock(G, id, sz, ox, oz, r);
      carve(G, cr[0], cr[1], cr[2], cr[3], FLOOR, Z.CORRIDOR);
      G.occupied.push({ x0: cr[0], z0: cr[1], w: cr[2], h: cr[3] });
      return { id, ports: res.ports.slice(1) };
    }
  }
  return null;
}

// 2つの接続口を通路でつなぐ(まっすぐ / L字 / Z字 / コの字)
function tryLoop(G, p, q) {
  const w = Math.min(p.width, q.width, 4), hw = w / 2;
  const fwd = (o, x, z) => (x - o.x) * o.dir[0] + (z - o.z) * o.dir[1];   // o の向きに沿って何マス先か
  const routes = [];
  const opp = p.dir[0] === -q.dir[0] && p.dir[1] === -q.dir[1];
  const same = p.dir[0] === q.dir[0] && p.dir[1] === q.dir[1];
  const horiz = p.dir[0] !== 0;
  if (opp) {
    const gap = fwd(p, q.x, q.z);
    if (gap >= 4) {
      const lat = horiz ? q.z - p.z : q.x - p.x;
      if (lat === 0) routes.push([[p.x, p.z], [q.x, q.z]]);
      else if (gap >= w + 6) {
        // Z字: 途中で横にずれる
        const k = randi(hw + 3, gap - hw - 3);
        const m = horiz ? p.x + p.dir[0] * k : p.z + p.dir[1] * k;
        routes.push(horiz ? [[p.x, p.z], [m, p.z], [m, q.z], [q.x, q.z]] : [[p.x, p.z], [p.x, m], [q.x, m], [q.x, q.z]]);
      }
    }
  } else if (same) {
    // コの字: 両方の口から同じ向きに出て、横につないで戻る
    const lat = horiz ? Math.abs(q.z - p.z) : Math.abs(q.x - p.x);
    if (lat >= w + 2) {
      const out = Math.max(0, fwd(p, q.x, q.z)) + randi(hw + 3, hw + 7);
      const m = horiz ? p.x + p.dir[0] * out : p.z + p.dir[1] * out;
      routes.push(horiz ? [[p.x, p.z], [m, p.z], [m, q.z], [q.x, q.z]] : [[p.x, p.z], [p.x, m], [q.x, m], [q.x, q.z]]);
      // q の方が前に出ている場合
      const out2 = Math.max(0, fwd(q, p.x, p.z)) + randi(hw + 3, hw + 7);
      const m2 = horiz ? q.x + q.dir[0] * out2 : q.z + q.dir[1] * out2;
      routes.push(horiz ? [[p.x, p.z], [m2, p.z], [m2, q.z], [q.x, q.z]] : [[p.x, p.z], [p.x, m2], [q.x, m2], [q.x, q.z]]);
    }
  } else {
    // L字: p を水平、q を垂直にそろえる
    let a = p, b = q;
    if (a.dir[0] === 0) { a = q; b = p; }
    const cx = b.x, cz = a.z;
    if ((cx - a.x) * a.dir[0] >= hw + 2 && (cz - b.z) * b.dir[1] >= hw + 2) routes.push([[a.x, a.z], [cx, cz], [b.x, b.z]]);
  }
  for (const pts of routes) {
    const rects = routeRects(pts, hw);
    if (!rects) continue;
    const total = rects.reduce((s, r) => s + Math.max(r[2], r[3]), 0);
    if (total > 80) continue;
    if (!routeFree(G, rects, [p, q], hw)) continue;
    for (const r of rects) { carve(G, r[0], r[1], r[2], r[3], FLOOR, Z.CORRIDOR); G.occupied.push({ x0: r[0], z0: r[1], w: r[2], h: r[3] }); }
    return true;
  }
  return false;
}

// 折れ線(中心線)を幅 2*hw の矩形列にする。端点は接続口の境界、角は hw だけ延ばして埋める
function routeRects(pts, hw) {
  const rects = [];
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    if (ax === bx && az === bz) continue;
    if (ax !== bx && az !== bz) return null;
    const ea = i > 0 ? hw : 0, eb = i < n - 1 ? hw : 0;
    if (az === bz) {
      const s = Math.sign(bx - ax), x0 = Math.min(ax - s * ea, bx + s * eb), x1 = Math.max(ax - s * ea, bx + s * eb);
      rects.push([x0, az - hw, x1 - x0, 2 * hw]);
    } else {
      const s = Math.sign(bz - az), z0 = Math.min(az - s * ea, bz + s * eb), z1 = Math.max(az - s * ea, bz + s * eb);
      rects.push([ax - hw, z0, 2 * hw, z1 - z0]);
    }
  }
  return rects.length ? rects : null;
}

// 通路が壁の中だけを通り、両端の口以外で既存の床と接しない(1マス余白)か
function routeFree(G, rects, ends, hw) {
  const inPath = (x, z) => rects.some((r) => x >= r[0] && x < r[0] + r[2] && z >= r[1] && z < r[1] + r[3]);
  const nearEnd = (x, z) => ends.some((o) => {
    const dep = (x + 0.5 - o.x) * o.dir[0] + (z + 0.5 - o.z) * o.dir[1];
    const lat = o.dir[0] ? Math.abs(z + 0.5 - o.z) : Math.abs(x + 0.5 - o.x);
    return dep < 1.5 && dep > -1.5 && lat <= hw + 1;
  });
  for (const r of rects) {
    for (let z = r[1] - 1; z < r[1] + r[3] + 1; z++) for (let x = r[0] - 1; x < r[0] + r[2] + 1; x++) {
      if (x < 1 || z < 1 || x >= G.W - 1 || z >= G.Hh - 1) return false;
      const inside = x >= r[0] && x < r[0] + r[2] && z >= r[1] && z < r[1] + r[3];
      if (inside) {
        if (tAt(G, x, z) !== WALL) return false;
        for (const o of G.occupied) if (x >= o.x0 && x < o.x0 + o.w && z >= o.z0 && z < o.z0 + o.h) return false;
      } else if (!inPath(x, z) && !nearEnd(x, z) && tAt(G, x, z) !== WALL) return false;
    }
  }
  return true;
}

// 接続口の先に階段などを伸ばす(出口・下り口)
export function stubAtPort(G, p, opts) {
  const { kind, len, wid, conn = 2, info = {} } = opts;
  const width = Math.min(p.width, wid);
  if (width < wid && !opts.allowNarrow) return null;
  const cr = connectorRect(p, conn, p.width >= 4 ? Math.min(p.width, 4) : p.width);
  const tip = { x: p.x + p.dir[0] * conn, z: p.z + p.dir[1] * conn, dir: p.dir, width };
  const wr = connectorRect(tip, len, width);
  if (!rectFree(G, cr[0], cr[1], cr[2], cr[3], 0) && conn > 0) return null;
  // 余白: 接続通路側を除いて1マス
  const [x0, z0, w, h] = wr;
  for (let z = z0 - 1; z < z0 + h + 1; z++) for (let x = x0 - 1; x < x0 + w + 1; x++) {
    if (x < 1 || z < 1 || x >= G.W - 1 || z >= G.Hh - 1) return null;
    const inside = x >= x0 && x < x0 + w && z >= z0 && z < z0 + h;
    const back = (p.dir[0] === 1 && x < x0) || (p.dir[0] === -1 && x >= x0 + w) || (p.dir[1] === 1 && z < z0) || (p.dir[1] === -1 && z >= z0 + h);
    if (back && !inside) continue;
    if (tAt(G, x, z) !== WALL) return null;
    for (const r of G.occupied) if (x >= r.x0 && x < r.x0 + r.w && z >= r.z0 && z < r.z0 + r.h) return null;
  }
  if (conn > 0) { carve(G, cr[0], cr[1], cr[2], cr[3], FLOOR, Z.CORRIDOR); G.occupied.push({ x0: cr[0], z0: cr[1], w: cr[2], h: cr[3] }); }
  G.occupied.push({ x0, z0, w, h });
  return { rect: wr, dir: p.dir, kind, info };
}
