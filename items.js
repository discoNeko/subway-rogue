// 未鑑定アイテム: 拾った缶や瓶は、飲むまで中身がわからない。
// 見た目(ラベル)と中身の対応は1回のプレイごとにシャッフルされる。ラベルの文字は信用できない。
import * as THREE from 'three';
import { pick, FONT } from './props.js';
import { randi, shuffle } from './grid.js';
import { addPickup } from './troubles.js';

export const MAX_INV = 4;

// 見た目
const LOOKS = [
  { id: 'blueCold', label: '青い缶「つめた〜い」', col: 0x3a7ad8, cold: true },
  { id: 'whiteCold', label: '白い缶「つめた〜い 微炭酸」', col: 0xe8e8e8, cold: true },
  { id: 'redHot', label: '赤い缶「あったか〜い」', col: 0xc83a2a },
  { id: 'silver', label: 'ラベルの剥がれた銀の缶', col: 0xb8bcc0 },
  { id: 'green', label: '緑の小瓶', col: 0x3a8a4a },
  { id: 'black', label: '黒い缶「濃厚」', col: 0x1a1a1a },
  { id: 'yellow', label: '黄色い缶「ビタミン」', col: 0xe8c82a },
  { id: 'pink', label: 'ピンクの缶「恋の味」', col: 0xe87aa8 },
  { id: 'purple', label: '紫の缶(読めない文字)', col: 0x7a3a9a },
  { id: 'clear', label: '透明なペットボトル', col: 0xcfe8f0 },
];
// 中身(trap: ハズレ)
const KINDS = [
  { id: 'water', name: '天然水', fx: (c) => { c.S.water += 35; return '…ただの水だった。おいしい。(水分 +35)'; } },
  { id: 'gale', name: '疾風ソーダ', fx: (c) => { c.P.mom = 1; c.S.gale = 30; c.sfx.boost(); return '体が勝手に前へ出る!(30秒 超加速)'; } },
  { id: 'energy', name: 'エナドリ', fx: (c) => { c.S.water += 15; c.S.boost = Math.max(c.S.boost, 40); return '足が軽い。(40秒 早歩き)'; } },
  { id: 'map', name: '地図ラムネ', fx: (c) => { c.L.explored.fill(1); c.L.mapDirty = true; return 'ビー玉の中に、この階の構内図が見えた。'; } },
  { id: 'stealth', name: '気配消しコーヒー', fx: (c) => { c.S.wanted = Math.max(0, c.S.wanted - 2); return '自分の影が薄くなった気がする。(手配度 ↓↓)'; } },
  { id: 'money', name: '金運コーラ', fx: (c) => { const y = randi(2, 8) * 100; c.S.yen += y; c.sfx.coin(); return `缶の底に硬貨が貼りついていた。(¥${y})`; } },
  { id: 'appraise', name: '鑑定サイダー', fx: (c) => { for (const lid of c.S.items.inv) c.S.items.known.add(c.S.items.map[lid]); return '頭が冴えわたる。持っている缶の中身が全部わかった。'; } },
  { id: 'hotsoda', name: 'あったか炭酸', trap: true, fx: (c) => { c.S.water = Math.max(0, c.S.water - 15); c.S.stun = 2.5; c.sfx.hurt(); return 'プシュッ…あったかい炭酸が噴き出した。殺意がわいた。(水分 -15)'; } },
  { id: 'alarm', name: '防犯ブザー缶', trap: true, fx: (c) => { c.S.wanted = Math.min(5, c.S.wanted + 1.5); c.sfx.alarm(); return 'ビーーーッ!! 開けた瞬間、防犯ブザーが鳴り響いた。(手配度 ↑)'; } },
  { id: 'sleepy', name: 'ねむけ麦茶', trap: true, fx: (c) => { c.S.water += 10; c.S.slow = 12; return '体が重い…まぶたも重い。(12秒 足が遅くなる)'; } },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.id, k]));
const LOOK = Object.fromEntries(LOOKS.map((l) => [l.id, l]));

// プレイ開始時: 見た目と中身の対応を決める
export function newItemRun(S) {
  const kinds = shuffle(KINDS.map((k) => k.id));
  const map = {};
  LOOKS.forEach((l, i) => { map[l.id] = kinds[i]; });
  // 「つめた〜い」と書いてある缶のどれかは、必ずあったか炭酸
  const cold = pick(LOOKS.filter((l) => l.cold)).id, was = Object.keys(map).find((k) => map[k] === 'hotsoda');
  [map[cold], map[was]] = [map[was], map[cold]];
  S.items = { map, known: new Set(), inv: [], sel: 0 };
}
export const itemName = (S, lid) => {
  const k = S.items.map[lid];
  return S.items.known.has(k) ? `${KIND[k].name}` : LOOK[lid].label;
};
export const itemLabel = (lid) => LOOK[lid].label;
export const isKnown = (S, lid) => S.items.known.has(S.items.map[lid]);

function canMesh(col) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 12), new THREE.MeshLambertMaterial({ color: col, emissive: 0x111111 }));
  body.position.y = 0.065; g.add(body);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.012, 12), new THREE.MeshLambertMaterial({ color: 0xc8ccd0 }));
  top.position.y = 0.136; g.add(top);
  return g;
}
// 床に缶を置く(拾うと持ち物へ)
export function dropCan(L, S, x, z, lid = pick(LOOKS).id) {
  return addPickup(L, 'can', x, z, (api) => {
    if (S.items.inv.length >= MAX_INV) return false;
    S.items.inv.push(lid);
    api.log(`${itemName(S, lid)} を拾った。${isKnown(S, lid) ? '' : '(中身は飲むまでわからない)'}`); api.sfx.coin();
    return true;
  }, canMesh(LOOK[lid].col));
}
export function giveCan(S, lid = pick(LOOKS).id) {
  if (S.items.inv.length >= MAX_INV) return null;
  S.items.inv.push(lid); return lid;
}
export function placeCans(L, S) {
  const n = randi(2, 4);
  for (let k = 0, tries = 0; k < n && tries < 60; tries++) {
    const [x, z] = pick(L.floorCells);
    if (L.block[z * L.W + x] || L.navBlock[z * L.W + x] || Math.hypot(x - L.spawn.x, z - L.spawn.z) < 6) continue;
    dropCan(L, S, x + 0.5, z + 0.5); k++;
  }
}
// 選んでいる缶を飲む
export function drinkSelected(c) {
  const it = c.S.items;
  if (!it.inv.length) { c.log('持っている缶がない。'); return; }
  it.sel = Math.min(it.sel, it.inv.length - 1);
  const lid = it.inv.splice(it.sel, 1)[0], kid = it.map[lid], kd = KIND[kid];
  const wasKnown = it.known.has(kid);
  it.known.add(kid);
  if (it.sel >= it.inv.length) it.sel = Math.max(0, it.inv.length - 1);
  c.sfx.vend();
  const msg = kd.fx(c);
  c.S.water = Math.min(100, Math.max(0, c.S.water));
  c.log(`${LOOK[lid].label}${wasKnown ? '' : ` は【${kd.name}】だった`}:${msg}`, kd.trap ? 'odd' : undefined);
}
