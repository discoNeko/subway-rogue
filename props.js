// 小物・テクスチャ生成
import * as THREE from 'three';

export const FONT = '"Hiragino Sans","Noto Sans JP",sans-serif';
export const keep = (o) => { o.userData.keep = true; return o; };
export const pick = (a) => a[Math.random() * a.length | 0];
export const rand = (a, b) => a + Math.random() * (b - a);

const mats = new Map(), geos = new Map();
export function lam(color) {
  const k = 'l' + color;
  if (!mats.has(k)) mats.set(k, keep(new THREE.MeshLambertMaterial({ color })));
  return mats.get(k);
}
export function bas(color) {
  const k = 'b' + color;
  if (!mats.has(k)) mats.set(k, keep(new THREE.MeshBasicMaterial({ color })));
  return mats.get(k);
}
export const glass = keep(new THREE.MeshLambertMaterial({ color: 0xbfd8e0, transparent: true, opacity: 0.28, depthWrite: false }));
export function boxGeo(w, h, d) {
  const k = `${w},${h},${d}`;
  if (!geos.has(k)) geos.set(k, keep(new THREE.BoxGeometry(w, h, d)));
  return geos.get(k);
}
export function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.canvas = c;
  return t;
}
export function texMat(w, h, draw, lit = false, opts = {}) {
  const map = canvasTex(w, h, draw);
  return lit ? new THREE.MeshLambertMaterial({ map, ...opts }) : new THREE.MeshBasicMaterial({ map, ...opts });
}
export function plane(parent, w, h, mat, x = 0, y = 0, z = 0, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m;
}
function noise(g, w, h, n, a, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * a})` : `rgba(255,255,255,${Math.random() * a})`;
    g.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
}
function fitText(g, text, x, y, maxW) { g.fillText(text, x, y, maxW); }

// ===== 面テクスチャ =====
export function wallTex(lineColor, H) {
  const ppm = 128;
  const t = canvasTex(128, Math.round(H * ppm), (g, w, h) => {
    const yOf = (m) => h - m * ppm;
    g.fillStyle = '#dfe1da'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4c7c1'; g.fillRect(0, 0, w, yOf(2.75));
    g.fillStyle = '#9a9e97'; g.fillRect(0, yOf(0.95), w, h - yOf(0.95));
    noise(g, w, h, 500, 0.06);
    g.strokeStyle = 'rgba(80,85,80,.32)'; g.lineWidth = 1.5;
    for (let x = 0; x <= w; x += ppm / 4) { g.beginPath(); g.moveTo(x, yOf(2.75)); g.lineTo(x, h); g.stroke(); }
    for (let m = 0; m <= 2.75; m += 0.25) { g.beginPath(); g.moveTo(0, yOf(m)); g.lineTo(w, yOf(m)); g.stroke(); }
    g.fillStyle = lineColor; g.fillRect(0, yOf(1.45), w, 0.28 * ppm);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, yOf(1.17), w, 3);
    g.fillStyle = '#4f5354'; g.fillRect(0, yOf(0.1), w, 0.1 * ppm);
    const grd = g.createLinearGradient(0, 0, 0, yOf(2.75)); grd.addColorStop(0, 'rgba(0,0,0,.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, yOf(2.75));
    const grd2 = g.createLinearGradient(0, yOf(0.6), 0, h); grd2.addColorStop(0, 'rgba(30,25,15,0)'); grd2.addColorStop(1, 'rgba(30,25,15,.3)');
    g.fillStyle = grd2; g.fillRect(0, yOf(0.6), w, h);
  });
  return t;
}
export function tallTex(base = '#a9ada6', repeatY = 1) {
  const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); noise(g, w, h, 300, 0.07);
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, repeatY);
  return t;
}
export function floorTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b4b1a8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1200; i++) { const v = Math.random() * 90 + 110 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 10},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(70,68,62,.5)'; g.lineWidth = 2;
    g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  });
}
export function ceilTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#cfd1d0'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.12)';
    for (let y = 6; y < h; y += 8) for (let x = 6; x < w; x += 8) g.fillRect(x, y, 2, 2);
    g.strokeStyle = 'rgba(60,60,60,.45)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  });
}
export function trackTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#3c3a37'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 1500, 0.25, 3);
  });
}
export function tactileTex(dots) {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#e9b800'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd52a';
    if (dots) { for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); } }
    else for (let x = 8; x < w; x += 16) g.fillRect(x - 3, 4, 6, h - 8);
    g.strokeStyle = 'rgba(0,0,0,.2)'; g.strokeRect(0, 0, w, h);
  });
}
export function escalatorTex() {
  const t = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#555a5e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7d8388'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 2);
    g.fillStyle = '#e8c200'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h);
    g.fillStyle = '#2a2d30'; g.fillRect(0, h - 3, w, 3);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ===== 広告 =====
export const ADS = [
  { bg: ['#0e3b5c', '#1d7fa8'], t: '湯けむり、終点まで。', s: '地下鉄で行く 冬の温泉旅', a: '#ffd27a', shape: 'sun' },
  { bg: ['#eef6e8', '#b8dca8'], t: 'しずく緑茶', s: '新発売 ─ すっきり、ふかく。', a: '#2f7a3a', shape: 'bottle', dark: true },
  { bg: ['#1a0f33', '#5b2d8a'], t: '特別展「深海」', s: '夜間開館 毎週金曜21時まで', a: '#7fe0ff', shape: 'fish' },
  { bg: ['#fff6dc', '#ffd98a'], t: 'ゆずって、ゆっくり。', s: '地下鉄マナーキャンペーン', a: '#e0601a', shape: 'sun', dark: true },
  { bg: ['#111', '#3a3a3a'], t: 'ミュージカル「回送列車」', s: 'ロングラン上演中', a: '#ff3b3b', shape: 'bars' },
  { bg: ['#eaf0ff', '#b9cbff'], t: '英会話は、今夜から。', s: '駅前留学 ことばの森', a: '#2b4fbf', shape: 'bubble', dark: true },
  { bg: ['#262626', '#4d4d4d'], t: 'のど飴 ハッカ強', s: '眠気に、ひと粒。', a: '#7fffd4', shape: 'sun' },
  { bg: ['#ffe9ef', '#ffc2d1'], t: '傘の忘れ物が増えています', s: 'お降りの際はお手回り品にご注意ください', a: '#d33a6a', shape: 'umbrella', dark: true },
  { bg: ['#06281f', '#0f6b4f'], t: '地底湖クルーズ', s: '冬季限定 夜の遊覧船', a: '#bfffe6', shape: 'fish' },
  { bg: ['#f3f3f3', '#dcdcdc'], t: '転職は、地下から。', s: 'ちかてん ─ 終電後も相談受付中', a: '#e60012', shape: 'bars', dark: true },
];
export function drawAd(g, w, h, ad) {
  const grd = g.createLinearGradient(0, 0, w * 0.3, h); grd.addColorStop(0, ad.bg[0]); grd.addColorStop(1, ad.bg[1]);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.fillStyle = ad.a; g.globalAlpha = 0.85;
  const cx = w * 0.62, cy = h * 0.36, r = Math.min(w, h) * 0.2;
  if (ad.shape === 'sun') { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); }
  if (ad.shape === 'bottle') { g.fillRect(cx - r * 0.35, cy - r, r * 0.7, r * 2); g.fillRect(cx - r * 0.15, cy - r * 1.4, r * 0.3, r * 0.5); }
  if (ad.shape === 'fish') { g.beginPath(); g.ellipse(cx, cy, r, r * 0.5, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx + r * 0.8, cy); g.lineTo(cx + r * 1.4, cy - r * 0.5); g.lineTo(cx + r * 1.4, cy + r * 0.5); g.fill(); }
  if (ad.shape === 'bars') for (let i = 0; i < 5; i++) g.fillRect(w * 0.12 + i * w * 0.16, h * 0.15, w * 0.08, h * 0.35 * (0.4 + Math.random() * 0.6));
  if (ad.shape === 'bubble') { g.beginPath(); g.ellipse(cx, cy, r * 1.2, r * 0.8, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx - r * 0.5, cy + r * 0.5); g.lineTo(cx - r * 0.9, cy + r * 1.1); g.lineTo(cx - r * 0.1, cy + r * 0.6); g.fill(); }
  if (ad.shape === 'umbrella') { g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.fill(); g.fillRect(cx - 2, cy, 4, r * 1.2); }
  g.globalAlpha = 1;
  g.fillStyle = ad.dark ? '#1b1b1b' : '#fff';
  g.font = `bold ${Math.round(w * 0.085)}px ${FONT}`; g.textAlign = 'left';
  fitText(g, ad.t, w * 0.08, h * 0.72, w * 0.86);
  g.font = `${Math.round(w * 0.042)}px ${FONT}`; g.globalAlpha = 0.85;
  fitText(g, ad.s, w * 0.08, h * 0.82, w * 0.86);
  g.globalAlpha = 0.5; g.font = `${Math.round(w * 0.03)}px ${FONT}`; fitText(g, '地下鉄広告', w * 0.08, h * 0.94, w);
  g.globalAlpha = 1;
}

// ===== 壁付け小物(ローカル座標: 原点=壁の根元, +z=手前, x=壁沿い)=====
export function adFrame(ad, wide = false) {
  const grp = new THREE.Group();
  const w = wide ? 3.0 : 1.1, h = wide ? 1.5 : 1.55;
  box(grp, w + 0.12, h + 0.12, 0.08, lam(0x9a9fa4), 0, 1.55, 0.04);
  const m = texMat(wide ? 512 : 256, wide ? 256 : 360, (g, cw, ch) => drawAd(g, cw, ch, ad));
  plane(grp, w, h, m, 0, 1.55, 0.085);
  return grp;
}
export function extinguisher() {
  const grp = new THREE.Group();
  box(grp, 0.45, 0.75, 0.18, lam(0xc81e1e), 0, 0.55, 0.09);
  plane(grp, 0.36, 0.2, texMat(128, 64, (g, w, h) => { g.fillStyle = '#c81e1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `bold 34px ${FONT}`; g.textAlign = 'center'; g.fillText('消火器', w / 2, 46); }), 0, 0.75, 0.181);
  box(grp, 0.12, 0.12, 0.06, bas(0xff3030), 0, 1.25, 0.03);
  box(grp, 0.3, 0.4, 0.12, lam(0xd8d8d8), 0.45, 1.3, 0.06);  // 非常ボタン
  plane(grp, 0.18, 0.18, bas(0xe02020), 0.45, 1.33, 0.121);
  return grp;
}
export function aed() {
  const grp = new THREE.Group();
  box(grp, 0.55, 0.6, 0.22, lam(0xf2f2f2), 0, 1.15, 0.11);
  plane(grp, 0.5, 0.22, texMat(128, 56, (g, w, h) => { g.fillStyle = '#1a8a3e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `bold 36px ${FONT}`; g.textAlign = 'center'; g.fillText('AED', w / 2, 42); }), 0, 1.35, 0.221);
  return grp;
}
export function lockers() {
  const grp = new THREE.Group();
  box(grp, 2.7, 1.9, 0.55, lam(0x6f8fa8), 0, 0.95, 0.275);
  const m = texMat(512, 360, (g, w, h) => {
    g.fillStyle = '#7fa2bd'; g.fillRect(0, 0, w, h);
    const cols = 6, rows = 4;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * w / cols, y = r * h / rows;
      g.strokeStyle = '#3f5568'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, w / cols - 6, h / rows - 6);
      g.fillStyle = Math.random() < 0.3 ? '#d33' : '#2a9d4a'; g.fillRect(x + w / cols - 22, y + 14, 8, 8);
      g.fillStyle = '#233'; g.font = `16px ${FONT}`; g.fillText(String(r * cols + c + 101), x + 10, y + 26);
    }
  });
  plane(grp, 2.66, 1.86, m, 0, 0.95, 0.552);
  plane(grp, 2.0, 0.3, texMat(256, 40, (g, w, h) => { g.fillStyle = '#123a5a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `bold 24px ${FONT}`; g.textAlign = 'center'; g.fillText('コインロッカー', w / 2, 29); }), 0, 2.1, 0.3);
  return grp;
}
export function trashBins() {
  const grp = new THREE.Group();
  const labels = [['缶・びん', '#2a6fc9'], ['ペットボトル', '#2aa05a'], ['新聞・雑誌', '#d08a1a']];
  labels.forEach(([t, c], i) => {
    const x = (i - 1) * 0.42;
    box(grp, 0.4, 0.95, 0.42, lam(0xa6abb0), x, 0.475, 0.21);
    plane(grp, 0.34, 0.22, texMat(128, 80, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `bold 20px ${FONT}`; g.textAlign = 'center'; g.fillText(t, w / 2, 32, w - 6); g.fillStyle = '#111'; g.fillRect(24, 46, w - 48, 18); }), x, 0.78, 0.421);
  });
  return grp;
}
export function bench(len = 1.8) {
  const grp = new THREE.Group();
  const wood = lam(0x8a5a32), metal = lam(0x6b7075);
  for (let i = 0; i < 3; i++) box(grp, len, 0.04, 0.12, wood, 0, 0.44, -0.15 + i * 0.15);
  for (let i = 0; i < 2; i++) box(grp, len, 0.12, 0.03, wood, 0, 0.62 + i * 0.15, -0.24);
  for (const x of [-len / 2 + 0.15, len / 2 - 0.15]) { box(grp, 0.05, 0.44, 0.45, metal, x, 0.22, 0); box(grp, 0.05, 0.45, 0.04, metal, x, 0.65, -0.25); }
  return grp;
}
export function mapBoard(draw) {
  const grp = new THREE.Group();
  box(grp, 1.7, 1.25, 0.06, lam(0x30343a), 0, 1.45, 0.03);
  const mat = texMat(400, 288, draw);
  plane(grp, 1.6, 1.15, mat, 0, 1.45, 0.061);
  // 描き直し(封鎖で緑の丸が消えたときなど)
  grp.userData.redraw = () => { const c = mat.map.userData.canvas; draw(c.getContext('2d'), c.width, c.height); mat.map.needsUpdate = true; };
  return grp;
}
export function toiletSign() {
  const grp = new THREE.Group();
  plane(grp, 1.4, 2.3, bas(0x1d1f22), 0, 1.15, 0.01);
  box(grp, 1.6, 0.1, 0.12, lam(0x8a8f94), 0, 2.33, 0.06);
  plane(grp, 1.3, 0.42, texMat(320, 100, (g, w, h) => {
    g.fillStyle = '#20324a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4aa0ff'; g.beginPath(); g.arc(70, 30, 12, 0, 7); g.fill(); g.fillRect(58, 46, 24, 40);
    g.fillStyle = '#ff5a6e'; g.beginPath(); g.arc(130, 30, 12, 0, 7); g.fill(); g.beginPath(); g.moveTo(130, 44); g.lineTo(146, 86); g.lineTo(114, 86); g.fill();
    g.fillStyle = '#fff'; g.font = `bold 34px ${FONT}`; g.fillText('トイレ', 172, 62);
  }), 0, 2.6, 0.02);
  return grp;
}

// ===== 自販機 =====
export function vending(lineup, bodyColor) {
  const grp = new THREE.Group();
  box(grp, 1.1, 1.95, 0.8, lam(bodyColor), 0, 0.975, 0.4);
  const tex = canvasTex(256, 300, () => {});
  plane(grp, 0.96, 1.12, new THREE.MeshBasicMaterial({ map: tex }), 0, 1.3, 0.801);
  box(grp, 0.7, 0.2, 0.05, lam(0x111111), 0, 0.35, 0.81);
  box(grp, 1.1, 0.12, 0.82, bas(0xf8f8f0), 0, 1.98, 0.4);
  const v = { group: grp, lineup, tex };
  drawPanel(v);
  return v;
}
export function drawPanel(v) {
  const c = v.tex.userData.canvas, g = c.getContext('2d'), w = c.width, h = c.height;
  g.fillStyle = '#e9f3ff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#123'; g.font = `bold 22px ${FONT}`; g.textAlign = 'center';
  g.fillText('つめた〜い', w / 2, 30);
  v.lineup.forEach((it, k) => {
    const x = 12 + k * 80;
    g.fillStyle = it.stock > 0 ? it.col : '#999'; g.fillRect(x + 12, 50, 52, 120);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 16, 54, 10, 112);
    g.fillStyle = '#222'; g.font = `bold 14px ${FONT}`; g.fillText(it.name, x + 38, 196, 76);
    g.fillStyle = it.stock > 0 ? '#0a0' : '#c00'; g.fillRect(x + 8, 210, 60, 30);
    g.fillStyle = '#fff'; g.font = `bold 18px ${FONT}`; g.fillText(it.stock > 0 ? `¥${it.price}` : '売切', x + 38, 232);
    g.fillStyle = '#333'; g.font = `bold 16px ${FONT}`; g.fillText(`[${k + 1}]`, x + 38, 266);
  });
  v.tex.needsUpdate = true;
}

// ===== 券売機 =====
export function ticketMachines(n, stations, lineColor) {
  const grp = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.95;
    box(grp, 0.88, 1.55, 0.6, lam(0xd9dcdf), x, 0.775, 0.3);
    box(grp, 0.88, 0.3, 0.68, lam(0x2b5f9e), x, 1.7, 0.34);
    plane(grp, 0.6, 0.42, texMat(160, 112, (g, w, h) => {
      g.fillStyle = '#0d2b52'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `bold 16px ${FONT}`; g.fillText('きっぷ', 10, 22);
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#3d8cff' : '#5fb0ff'; g.fillRect(10 + (k % 3) * 48, 34 + (k / 3 | 0) * 36, 42, 30); }
    }), x, 1.15, 0.601).rotation.x = -0.35;
    box(grp, 0.2, 0.06, 0.02, bas(0x111111), x + 0.25, 0.85, 0.61);
  }
  // 運賃表
  const w = n * 0.95 + 0.4;
  plane(grp, w, 1.3, texMat(1024, Math.round(1024 * 1.3 / w), (g, cw, ch) => {
    g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, cw, ch);
    g.fillStyle = '#222'; g.font = `bold 34px ${FONT}`; g.fillText('運賃表  Fares', 24, 48);
    const ys = [ch * 0.35, ch * 0.55, ch * 0.75];
    const cols = ['#e60012', '#00a7db', lineColor, '#009944'];
    ys.forEach((y, li) => {
      g.strokeStyle = cols[li]; g.lineWidth = 12; g.beginPath(); g.moveTo(40, y); g.lineTo(cw - 40, y + (li - 1) * 20); g.stroke();
      for (let k = 0; k < 8; k++) {
        const x = 60 + k * (cw - 120) / 7, yy = y + (li - 1) * 20 * k / 7;
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x, yy, 11, 0, 7); g.fill(); g.lineWidth = 4; g.stroke();
        g.fillStyle = '#333'; g.font = `18px ${FONT}`; g.textAlign = 'center';
        g.fillText(stations[(k + li * 3) % stations.length].k, x, yy - 20);
        g.fillText(String(170 + ((k + li) % 5) * 40), x, yy + 34);
        g.textAlign = 'left';
      }
    });
  }), 0, 2.55, 0.02);
  return grp;
}

// ===== 店舗 =====
const SHOPS = [
  { name: 'デイリーマート', sign: ['#0a7a3e', '#fff'], lit: true, draw: (g, w, h) => {
      g.fillStyle = '#f6fbff'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 4; r++) { g.fillStyle = '#cfd8dc'; g.fillRect(20, 40 + r * 55, w - 40, 6);
        for (let i = 0; i < 26; i++) { g.fillStyle = `hsl(${Math.random() * 360},70%,${50 + Math.random() * 20}%)`; g.fillRect(24 + i * 18, 14 + r * 55, 12, 26); } }
      g.fillStyle = 'rgba(160,210,255,.25)'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#0a7a3e'; g.fillRect(0, h - 26, w, 26);
    } },
  { name: '立ちそば 鉛庵', sign: ['#1c2a4a', '#fff'], lit: true, draw: (g, w, h) => {
      g.fillStyle = '#e8c690'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7a4a20'; g.fillRect(0, h * 0.62, w, h * 0.38);
      g.fillStyle = '#1c2a4a'; for (let i = 0; i < 5; i++) g.fillRect(14 + i * (w - 28) / 5, 0, (w - 28) / 5 - 6, h * 0.42);
      g.fillStyle = '#fff'; g.font = `bold 46px ${FONT}`; g.textAlign = 'center';
      ['そ', 'ば', 'う', 'ど', 'ん'].forEach((c, i) => g.fillText(c, 14 + (i + 0.5) * (w - 28) / 5, h * 0.27));
      g.fillStyle = '#fff6'; g.font = `20px ${FONT}`; g.fillText('かけ 380円 / きつね 450円 / 天ぷら 500円', w / 2, h * 0.55);
    } },
  { name: 'ベーカリー 地底', sign: ['#6b3b1a', '#ffe9c4'], lit: true, draw: (g, w, h) => {
      g.fillStyle = '#f3dcb5'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 3; r++) { g.fillStyle = '#9a6a3a'; g.fillRect(20, 70 + r * 70, w - 40, 8);
        for (let i = 0; i < 11; i++) { g.fillStyle = pick(['#c8843a', '#a8642a', '#e0a860']); g.beginPath(); g.ellipse(46 + i * 42, 56 + r * 70, 17, 11, 0, 0, 7); g.fill(); } }
    } },
  { name: '花 ミナモ', sign: ['#2d6a3a', '#fff'], lit: true, draw: (g, w, h) => {
      g.fillStyle = '#20402a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { g.fillStyle = pick(['#ff6b8a', '#ffd23a', '#fff', '#b07aff', '#ff8a3a']); g.beginPath(); g.arc(Math.random() * w, 60 + Math.random() * (h - 80), 5 + Math.random() * 6, 0, 7); g.fill(); }
    } },
  { name: '靴修理・合鍵', sign: ['#444', '#fff'], lit: false, draw: (g, w, h) => {
      g.fillStyle = '#9aa0a4'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#7c8286'; g.lineWidth = 3; for (let y = 6; y < h; y += 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#fff'; g.fillRect(w / 2 - 70, h / 2 - 40, 140, 80);
      g.fillStyle = '#222'; g.font = `18px ${FONT}`; g.textAlign = 'center'; g.fillText('本日の営業は', w / 2, h / 2 - 6); g.fillText('終了しました', w / 2, h / 2 + 20);
    } },
  { name: '売店', sign: ['#c8202a', '#fff'], lit: true, draw: (g, w, h) => {
      g.fillStyle = '#efe6d2'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { g.fillStyle = pick(['#fff', '#f4f0e0', '#e8e8ff']); g.fillRect(20 + i * 54, 40, 46, 70); g.fillStyle = '#c00'; g.fillRect(24 + i * 54, 46, 38, 10); }
      g.fillStyle = '#8a5a32'; g.fillRect(0, h * 0.6, w, h * 0.4);
      for (let i = 0; i < 14; i++) { g.fillStyle = `hsl(${Math.random() * 360},70%,55%)`; g.fillRect(14 + i * 35, h * 0.5, 26, 34); }
    } },
];
export function shopfront(k) {
  const s = SHOPS[k % SHOPS.length];
  const grp = new THREE.Group();
  plane(grp, 3.7, 2.35, texMat(512, 326, s.draw), 0, 1.18, 0.03);
  box(grp, 3.9, 0.12, 0.2, lam(0x777c80), 0, 2.4, 0.1);
  const sign = box(grp, 3.9, 0.5, 0.3, lam(0x555a5e), 0, 2.72, 0.15);
  plane(grp, 3.86, 0.46, texMat(512, 60, (g, w, h) => {
    g.fillStyle = s.sign[0]; g.fillRect(0, 0, w, h); g.fillStyle = s.sign[1]; g.font = `bold 38px ${FONT}`; g.textAlign = 'center'; g.fillText(s.name, w / 2, 44);
  }), 0, 2.72, 0.302);
  if (s.lit) {
    const glow = plane(grp, 3.7, 1.6, new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => {
      const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,240,200,.35)'); r.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.012, 0.8);
    glow.rotation.x = -Math.PI / 2;
  }
  return grp;
}

export function shopSign(k, w = 3.9) {
  const s = SHOPS[k % SHOPS.length];
  const grp = new THREE.Group();
  box(grp, w, 0.5, 0.3, lam(0x555a5e), 0, 0, 0.15);
  plane(grp, w - 0.04, 0.46, texMat(512, 60, (g, cw, ch) => {
    g.fillStyle = s.sign[0]; g.fillRect(0, 0, cw, ch); g.fillStyle = s.sign[1]; g.font = `bold 38px ${FONT}`; g.textAlign = 'center'; g.fillText(s.name, cw / 2, 44);
  }), 0, 0, 0.302);
  return grp;
}

// ===== 吊り下げ案内サイン =====
export function drawSign(g, w, h, items, bg = '#1e2733') {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const n = items.length, cw = w / n;
  items.forEach((it, i) => {
    const x0 = i * cw;
    if (i) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x0, 14, 2, h - 28); }
    const arrowLeft = it.arrow === '←';
    const ax = arrowLeft ? x0 + 52 : x0 + cw - 52;
    g.fillStyle = '#fff'; g.font = `bold ${h * 0.6}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(it.arrow, ax, h / 2 + 4);
    const bx = arrowLeft ? x0 + 110 : x0 + 26;
    g.fillStyle = it.badge.bg;
    if (it.badge.round) { g.beginPath(); g.arc(bx + 34, h / 2, 34, 0, 7); g.fill(); }
    else g.fillRect(bx, h / 2 - 34, 68, 68);
    g.fillStyle = it.badge.fg; g.font = `bold ${it.badge.text.length > 2 ? 24 : 32}px ${FONT}`;
    g.fillText(it.badge.text, bx + 34, h / 2 + 2, 64);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `bold ${h * 0.25}px ${FONT}`;
    const tx = bx + 84, maxW = (arrowLeft ? x0 + cw - 16 : ax - 46) - tx;
    g.fillText(it.text, tx, h / 2 - h * 0.14, maxW);
    g.font = `${h * 0.15}px ${FONT}`; g.globalAlpha = 0.75;
    g.fillText(it.sub || '', tx, h / 2 + h * 0.2, maxW);
    g.globalAlpha = 1; g.textBaseline = 'alphabetic';
  });
}

// ===== 電車 =====
export const CAR_LEN = 18, DOOR_OFFS = [-6.6, -2.2, 2.2, 6.6];
export function makeTrain(lineColor, dest, cars = 3, density = 0.45) {
  const grp = new THREE.Group();
  const sideTex = canvasTex(1024, 188, (g, w, h) => {
    const ppm = w / CAR_LEN, yOf = (m) => h - m * (h / 3.3);
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#dfe3e6'); grd.addColorStop(1, '#a9afb4');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = lineColor; g.fillRect(0, yOf(1.55), w, 0.22 * h / 3.3 * 1.0 + 6);
    // 窓
    const doorsX = DOOR_OFFS.map((d) => (d + CAR_LEN / 2) * ppm);
    const segs = [[0.6, doorsX[0] / ppm - 0.9], [doorsX[0] / ppm + 0.9, doorsX[1] / ppm - 0.9], [doorsX[1] / ppm + 0.9, doorsX[2] / ppm - 0.9], [doorsX[2] / ppm + 0.9, doorsX[3] / ppm - 0.9], [doorsX[3] / ppm + 0.9, CAR_LEN - 0.6]];
    for (const [a, b] of segs) {
      g.fillStyle = '#f1e9c8'; g.fillRect(a * ppm, yOf(2.75), (b - a) * ppm, yOf(1.75) - yOf(2.75));
      for (let i = 0; i < (b - a) * 0.8; i++) if (Math.random() < density) {
        const px = (a + 0.3 + Math.random() * (b - a - 0.6)) * ppm;
        g.fillStyle = 'rgba(40,40,50,.55)'; g.beginPath(); g.arc(px, yOf(2.25), 7, 0, 7); g.fill(); g.fillRect(px - 10, yOf(2.15), 20, 30);
      }
      g.strokeStyle = '#777'; g.lineWidth = 3; g.strokeRect(a * ppm, yOf(2.75), (b - a) * ppm, yOf(1.75) - yOf(2.75));
    }
    for (const dx of doorsX) {
      g.fillStyle = '#c3c8cc'; g.fillRect(dx - 0.65 * ppm, yOf(2.75), 1.3 * ppm, yOf(0.8) - yOf(2.75));
      g.strokeStyle = '#666'; g.lineWidth = 2; g.strokeRect(dx - 0.65 * ppm, yOf(2.75), 1.3 * ppm, yOf(0.8) - yOf(2.75));
      g.beginPath(); g.moveTo(dx, yOf(2.75)); g.lineTo(dx, yOf(0.8)); g.stroke();
      g.fillStyle = '#e8e2c4'; g.fillRect(dx - 0.5 * ppm, yOf(2.6), 0.38 * ppm, 0.7 * h / 3.3); g.fillRect(dx + 0.12 * ppm, yOf(2.6), 0.38 * ppm, 0.7 * h / 3.3);
    }
    g.fillStyle = '#555'; g.fillRect(0, yOf(0.12), w, h);
  });
  const frontTex = canvasTex(172, 188, (g, w, h) => {
    g.fillStyle = '#cfd4d8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1a1e22'; g.fillRect(14, 24, w - 28, 72);
    g.fillStyle = '#111'; g.fillRect(30, 8, w - 60, 16);
    g.fillStyle = '#ff9a2a'; g.font = `bold 13px ${FONT}`; g.textAlign = 'center'; g.fillText(dest, w / 2, 21);
    g.fillStyle = lineColor; g.fillRect(0, 110, w, 14);
    g.fillStyle = '#fffbe0'; g.fillRect(16, 134, 22, 10); g.fillRect(w - 38, 134, 22, 10);
  });
  const sideMat = new THREE.MeshLambertMaterial({ map: sideTex });
  const frontMat = new THREE.MeshLambertMaterial({ map: frontTex });
  const roofMat = lam(0x8d9296);
  const geo = new THREE.BoxGeometry(CAR_LEN, 3.3, 3.0);
  const doorMat = lam(0xc3c8cc), interiorMat = bas(0xf3ecd0);
  const doors = [];
  const total = cars * CAR_LEN + (cars - 1) * 0.6;
  for (let c = 0; c < cars; c++) {
    const cx = -total / 2 + CAR_LEN / 2 + c * (CAR_LEN + 0.6);
    const car = new THREE.Mesh(geo, [frontMat, frontMat, roofMat, roofMat, sideMat, sideMat]);
    car.position.set(cx, 0.9, 0); grp.add(car);
    box(grp, CAR_LEN - 2, 0.45, 2.6, lam(0x2a2c2e), cx, -0.95, 0);
    for (const d of DOOR_OFFS) {
      for (const side of [1, -1]) {
        const inner = plane(grp, 1.28, 1.92, interiorMat, cx + d, 0.95, side * 1.505, side > 0 ? 0 : Math.PI);
        inner.visible = false;
        const l = box(grp, 0.65, 1.92, 0.04, doorMat, cx + d - 0.325, 0.95, side * 1.52);
        const r = box(grp, 0.65, 1.92, 0.04, doorMat, cx + d + 0.325, 0.95, side * 1.52);
        doors.push({ inner, l, r, x: cx + d, side });
      }
    }
  }
  return { group: grp, doors, total };
}

// ===== 駅名標 =====
export function stationBoard(st, prev, next, lineColor) {
  return texMat(768, 256, (g, w, h) => {
    g.fillStyle = '#fafafa'; g.fillRect(0, 0, w, h);
    g.fillStyle = lineColor; g.fillRect(0, h * 0.62, w, 26);
    g.fillStyle = '#111'; g.textAlign = 'center';
    g.font = `bold 84px ${FONT}`; g.fillText(st.k, w / 2, 102);
    g.font = `22px ${FONT}`; g.fillText(st.r, w / 2, 134);
    g.font = `bold 26px sans-serif`; g.fillText(st.e, w / 2, 190);
    g.font = `22px ${FONT}`; g.textAlign = 'left'; g.fillText(`← ${prev.k}`, 22, 232);
    g.textAlign = 'right'; g.fillText(`${next.k} →`, w - 22, 232);
    g.fillStyle = lineColor; g.beginPath(); g.arc(60, 70, 34, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `bold 30px sans-serif`; g.fillText(st.code, 60, 81);
  });
}
