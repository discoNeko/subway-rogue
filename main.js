import * as THREE from 'three';
import { buildLevel, updateLevel, heightAt, wellLocal, drawMap, glitch, FLOOR, DOWN, UP, WALL, GOAL } from './level.js';
import { initNPCs, updateNPCs, hitNPC } from './npc.js';
import { initTroubles, updateTroubles, troubleInteract, troublePrompt, extortTarget, extort, clearGuards } from './troubles.js';
import { newItemRun, placeCans, dropCan, giveCan, drinkSelected, itemName, isKnown, MAX_INV } from './items.js';
import { sealFake } from './descents.js';
import { drawPanel } from './props.js';

const EYE = 1.6, PR = 0.25, GRAV = 15, SLIDE_T = 0.7;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.random() * a.length | 0];

// ===== レンダラ =====
// タッチ端末(スマホ・タブレット)は操作と画質を切り替える
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (IS_TOUCH) document.body.classList.add('is-touch');
const renderer = new THREE.WebGLRenderer({ antialias: !IS_TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, IS_TOUCH ? 1.25 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.localClippingEnabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 140);
camera.rotation.order = 'YXZ';
scene.add(camera);
// 一人称のこぶし
const fist = new THREE.Group();
{ const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.42), new THREE.MeshLambertMaterial({ color: 0x2a3550 })); arm.position.z = 0.22; fist.add(arm);
  fist.add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.11), new THREE.MeshLambertMaterial({ color: 0xf1c8a6 }))); }
fist.visible = false; camera.add(fist);
const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.7);
scene.add(hemi);
scene.fog = new THREE.Fog(0x15181c, 18, 75);
scene.background = new THREE.Color(0x15181c);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ===== 状態 =====
let L = null;
const S = { floor: 1, water: 100, yen: 400, boost: 0, t: 0, wanted: 0, pass: 0, gale: 0, slow: 0, stun: 0 };
newItemRun(S);
const P = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, bob: 0, descY: 0 };
// 縦の動き・スライディング・助走・被弾など
function resetBody() {
  Object.assign(P, { jy: 0, vy: 0, air: false, dashJ: false, slideT: 0, slideCD: 0, slideV: 0, sdx: 0, sdz: 0, crouched: false, crouchV: 0,
    mom: 0, avx: 0, avz: 0, kbx: 0, kbz: 0, invT: 0, hurtT: 0, atkT: 0, atkCD: 0, lastVx: 0, lastVz: 0, speed: 0, sinceLand: 9, prevDash: false, hops: 0, roll: 0 });
  P.jumpId = P.jumpId || 0; P.slideId = P.slideId || 0;
}
resetBody();
let state = 'title'; // title | play | descend | card | clear
let stTimer = 0, descWell = null, warpMode = false;
const ctx = { clockMin: 24 };

function applyAtmosphere() {
  const A = L.A;
  const fogCol = new THREE.Color(0x15181c).lerp(new THREE.Color(0x0b120d), A);
  scene.fog.color.copy(fogCol); scene.background.copy(fogCol);
  scene.fog.near = 18 - A * 12; scene.fog.far = (75 - A * 42) * (IS_TOUCH ? 0.7 : 1);
  camera.far = scene.fog.far + 5; camera.updateProjectionMatrix();
  hemi.color.set(0xffffff).lerp(new THREE.Color(0xdcecc4), A);
  hemi.baseIntensity = 1.7 - A * 0.75;
  hemi.intensity = hemi.baseIntensity;
}

function enterFloor(f) {
  L = buildLevel(f, scene, L);
  P.x = L.spawn.x; P.z = L.spawn.z; P.yaw = L.spawn.yaw; P.pitch = 0; P.descY = 0; P.y = 0; P.lastX = undefined;
  resetBody();
  L.lowSpec = IS_TOUCH;
  initNPCs(L, P);
  initTroubles(L, P, S);
  placeCans(L, S);
  applyAtmosphere();
  oddT = rand(30, 60);
  document.documentElement.style.setProperty('--line', L.line.color);
}

// ===== 入力 =====
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (state !== 'play') return;
  if (e.code === 'KeyM') $('map').classList.toggle('big');
  if (/^Digit[123]$/.test(e.code)) buy(+e.code.slice(5) - 1);
  if (e.code === 'KeyF') copyBoard();
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) jump(); }
  if (e.code === 'KeyC' && !e.repeat) slide();
  if (e.code === 'KeyE' && !e.repeat) interact();
  if (e.code === 'KeyJ' && !e.repeat) attack();
  if (e.code === 'KeyQ' && !e.repeat) drink();
  if (e.code === 'Tab') { e.preventDefault(); if (S.items.inv.length) S.items.sel = (S.items.sel + 1) % S.items.inv.length; }
});
addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === renderer.domElement && state === 'play') attack(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function lockPointer() { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { /* 埋め込み環境では無視 */ } }
renderer.domElement.addEventListener('click', () => { if (!IS_TOUCH && state === 'play' && !document.pointerLockElement) lockPointer(); });

// ===== タッチ操作 =====
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };   // x:右, y:前 (-1..1)
const look = { id: null, lx: 0, ly: 0 };
const STICK_R = 55;
function stickVisual() {
  const base = $('stickBase'), knob = $('stickKnob');
  if (stick.id !== null) { base.style.left = `${stick.ox}px`; base.style.top = `${stick.oy}px`; }
  else { base.style.left = ''; base.style.top = ''; }
  knob.style.transform = `translate(${stick.x * STICK_R}px, ${-stick.y * STICK_R}px)`;
  base.classList.toggle('on', stick.id !== null);
  base.classList.toggle('dash', Math.hypot(stick.x, stick.y) > 0.7);
}
$('stickZone').addEventListener('pointerdown', (e) => {
  if (stick.id !== null) return;
  e.preventDefault(); stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
  try { $('stickZone').setPointerCapture(e.pointerId); } catch (_) { /* 合成イベント等 */ } stickVisual();
});
$('lookZone').addEventListener('pointerdown', (e) => {
  if (look.id !== null) return;
  e.preventDefault(); look.id = e.pointerId; look.lx = e.clientX; look.ly = e.clientY;
  try { $('lookZone').setPointerCapture(e.pointerId); } catch (_) { /* 合成イベント等 */ }
});
addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) {
    let dx = (e.clientX - stick.ox) / STICK_R, dy = -(e.clientY - stick.oy) / STICK_R;
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    stick.x = dx; stick.y = dy; stickVisual();
  } else if (e.pointerId === look.id) {
    if (state === 'play') {
      P.yaw -= (e.clientX - look.lx) * 0.0055;
      P.pitch = clamp(P.pitch - (e.clientY - look.ly) * 0.0045, -1.2, 1.2);
    }
    look.lx = e.clientX; look.ly = e.clientY;
  }
}, { passive: false });
const endPointer = (e) => {
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; stickVisual(); }
  if (e.pointerId === look.id) look.id = null;
};
addEventListener('pointerup', endPointer); addEventListener('pointercancel', endPointer);
$('btnMap').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (state === 'play') $('map').classList.toggle('big'); });
$('inv').addEventListener('pointerdown', (e) => {
  const sl = e.target.closest('[data-i]'); if (!sl || state !== 'play') return;
  e.preventDefault(); e.stopPropagation();
  const i = +sl.dataset.i;
  if (S.items.sel === i) drink(); else S.items.sel = i;
});
for (const [id, fn] of [['btnAtk', () => attack()], ['btnJump', () => jump()], ['btnSlide', () => slide()]]) {
  $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (state === 'play') fn(); });
}
$('prompt').addEventListener('pointerdown', (e) => {
  if (state !== 'play') return;
  if (e.target.closest('[data-act="board"]')) { e.preventDefault(); copyBoard(); return; }
  if (e.target.closest('[data-act="talk"]')) { e.preventDefault(); interact(); return; }
  const item = e.target.closest('[data-k]'); if (!item) return;
  e.preventDefault(); buy(+item.dataset.k);
});
document.addEventListener('gesturestart', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement || state !== 'play') return;
  P.yaw -= e.movementX * 0.0022;
  P.pitch = clamp(P.pitch - e.movementY * 0.0022, -1.2, 1.2);
});

// ===== サウンド =====
let ac = null, master, humOscs = [], rumbleGain;
function audioInit() {
  if (ac) return;
  ac = new AudioContext();
  master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
  const humGain = ac.createGain(); humGain.gain.value = 0.03;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 200;
  for (const f of [50, 50.6, 100.2]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); humOscs.push(o); }
  lp.connect(humGain).connect(master);
  // 走行音(ノイズ)
  const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
  let last = 0; for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const rl = ac.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 320;
  rumbleGain = ac.createGain(); rumbleGain.gain.value = 0;
  src.connect(rl).connect(rumbleGain).connect(master); src.start();
}
function tone(freq, dur = 0.1, type = 'sine', vol = 0.06, when = 0) {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const detune = () => (L && L.A > 0.55 ? 1 - Math.random() * 0.06 * L.A : 1);
const sfx = {
  coin: () => { tone(1320, 0.06, 'square', 0.04); tone(1760, 0.14, 'square', 0.04, 0.06); },
  vend: () => { tone(90, 0.2, 'triangle', 0.15); tone(70, 0.22, 'triangle', 0.12, 0.13); },
  gate: (v = 0.05) => tone(2300 * detune(), 0.07, 'square', v),
  chime: () => { const k = detune(); tone(784 * k, 0.6, 'sine', 0.06); tone(1047 * k, 0.9, 'sine', 0.06, 0.35); },
  guide: (v) => { const k = detune(); tone(1318 * k, 0.35, 'sine', v); tone(1046 * k, 0.5, 'sine', v, 0.4); },
  melody: () => { const k = detune(); [784, 988, 1175, 988, 784, 880, 988, 784].forEach((f, i) => tone(f * k, 0.22, 'triangle', 0.04, i * 0.24)); },
  step: () => tone(rand(140, 180), 0.04, 'triangle', 0.012),
  deny: () => tone(150, 0.15, 'square', 0.04),
  swing: () => tone(rand(260, 320), 0.07, 'triangle', 0.03),
  hit: (big) => { tone(big ? 70 : 110, 0.14, 'square', 0.09); tone(big ? 50 : 80, 0.2, 'triangle', 0.08, 0.02); },
  jump: (dash) => { tone(dash ? 520 : 400, 0.08, 'sine', 0.035); if (dash) tone(780, 0.1, 'sine', 0.03, 0.05); },
  land: () => tone(120, 0.06, 'triangle', 0.05),
  slide: () => { tone(180, 0.3, 'sawtooth', 0.018); tone(140, 0.35, 'triangle', 0.03); },
  hurt: () => { tone(110, 0.22, 'sawtooth', 0.08); tone(80, 0.3, 'square', 0.05, 0.05); },
  boost: () => { tone(660, 0.07, 'square', 0.03); tone(990, 0.12, 'square', 0.03, 0.06); },
  alarm: () => { [0, 0.35, 0.7].forEach((w) => { tone(880, 0.2, 'square', 0.04, w); tone(660, 0.15, 'square', 0.04, w + 0.18); }); },
  heart: (v) => { tone(55, 0.12, 'sine', v); tone(50, 0.14, 'sine', v * 0.8, 0.18); },
};

// ===== UI =====
function log(msg, cls) {
  const d = document.createElement('div'); d.textContent = msg; if (cls) d.className = cls;
  $('log').appendChild(d);
  while ($('log').children.length > 4) $('log').firstChild.remove();
  setTimeout(() => { d.style.opacity = 0; }, 4500); setTimeout(() => d.remove(), 5600);
}
function nearestVending() {
  let best = null, bd = 1.9;
  for (const v of L.vendings) {
    const d = Math.hypot(P.x - (v.x + v.fx * 0.8), P.z - (v.z + v.fz * 0.8));
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}
// 構内図: 前に立って F(タッチはタップ)でマップに書き写す
function nearestBoard() {
  let best = null, bd = 2.8;
  for (const b of L.mapBoards) {
    const vx = b.x - P.x, vz = b.z - P.z, d = Math.hypot(vx, vz);
    if (d >= bd || vx * b.sx + vz * b.sz <= 0.2) continue;   // 構内図の正面側にいること
    if ((vx * -Math.sin(P.yaw) + vz * -Math.cos(P.yaw)) / (d || 1) < 0.3) continue;   // だいたいそちらを向いている
    bd = d; best = b;
  }
  return best;
}
function copyBoard() {
  if (state !== 'play') return;
  const b = nearestBoard(); if (!b) return;
  if (L.mapCopied) { log('もう書き写してある。'); return; }
  L.mapCopied = true; L.explored.fill(1); L.mapDirty = true;
  log('構内図を地図に書き写した。'); sfx.chime();
}
function buy(k) {
  const v = nearestVending(); if (!v) return;
  const it = v.lineup[k]; if (!it) return;
  if (it.stock <= 0) { log('売り切れ。'); sfx.deny(); return; }
  if (S.yen < it.price) { log(`お金が足りない(¥${it.price})`); sfx.deny(); return; }
  S.yen -= it.price; it.stock--;
  sfx.vend();
  log(`${it.name.trim() || '名前のない缶'}:${it.fx(S, L)}`);
  if (Math.random() < 0.1) {
    [880, 988, 1175, 1568].forEach((f, n) => tone(f, 0.09, 'square', 0.04, 0.3 + n * 0.1));
    setTimeout(() => { log(`ピピピピ…当たり!もう1本 → ${it.fx(S, L)}`); S.water = clamp(S.water, 0, 100); }, 700);
  }
  S.water = clamp(S.water, 0, 100);
  drawPanel(v);
}

const mapC = $('map'), mapG = mapC.getContext('2d');
const mapLayer = document.createElement('canvas'); mapLayer.width = mapLayer.height = 440;
let mapT = 0, mapGeo = null;
function drawMinimap(dt) {
  mapT -= dt;
  if (L.mapDirty || mapT <= 0 || !mapGeo) {
    mapT = 0.25; L.mapDirty = false;
    mapGeo = drawMap(L, mapLayer.getContext('2d'), mapLayer.width, mapLayer.height, null, false);
  }
  const { s, ox, oy } = mapGeo;
  mapG.clearRect(0, 0, mapC.width, mapC.height);
  mapG.drawImage(mapLayer, 0, 0);
  mapG.fillStyle = 'rgba(230,230,230,.75)';
  for (const n of L.npcs) {
    if (n.mode === 'gone' || !L.explored[Math.floor(n.z) * L.W + Math.floor(n.x)]) continue;
    if (Math.hypot(n.x - P.x, n.z - P.z) > 14) continue;
    mapG.fillRect(ox + n.x * s - 1.5, oy + n.z * s - 1.5, 3, 3);
  }
  for (const v of L.vendings) if (L.explored[Math.floor(v.z) * L.W + Math.floor(v.x)]) { mapG.fillStyle = '#4ab4ff'; mapG.fillRect(ox + v.x * s - 3, oy + v.z * s - 3, 6, 6); }
  // 構内図サイダーを飲んだら、構内図の場所に印(まだ見ていないものだけ)
  if (L.showBoards && !L.mapCopied) for (const b of L.mapBoards) {
    const bx = ox + b.x * s, by = oy + b.z * s;
    mapG.fillStyle = '#fff'; mapG.fillRect(bx - 5, by - 4, 10, 8); mapG.fillStyle = '#1e2733'; mapG.fillRect(bx - 3, by - 2, 6, 4);
  }
  const ex = (x, z) => L.explored[Math.floor(z) * L.W + Math.floor(x)];
  mapG.strokeStyle = '#ffb030'; mapG.lineWidth = 2;
  for (const b of L.lowBars) if (ex(b.x, b.z)) { mapG.beginPath(); mapG.moveTo(ox + (b.x - b.hx) * s, oy + (b.z - b.hz) * s); mapG.lineTo(ox + (b.x + b.hx) * s, oy + (b.z + b.hz) * s); mapG.stroke(); }
  mapG.fillStyle = 'rgba(140,210,255,.35)';
  for (const w of L.wetZones) if (ex(w.x, w.z)) mapG.fillRect(ox + w.x0 * s, oy + w.z0 * s, (w.x1 - w.x0) * s, (w.z1 - w.z0) * s);
  for (const n of L.npcs) if (n.marker && n.mode !== 'gone' && ex(n.x, n.z)) { mapG.fillStyle = n.markerCol; mapG.beginPath(); mapG.arc(ox + n.x * s, oy + n.z * s, 4, 0, 7); mapG.fill(); }
  for (const pk of L.pickups) if (ex(pk.x, pk.z) && Math.hypot(pk.x - P.x, pk.z - P.z) < 10) { mapG.fillStyle = '#fff3b0'; mapG.fillRect(ox + pk.x * s - 2, oy + pk.z * s - 2, 4, 4); }
  if (L.hintPos) {
    const r = 6 + Math.sin(S.t * 4) * 2;
    mapG.strokeStyle = '#3dff8a'; mapG.lineWidth = 2.5; mapG.beginPath(); mapG.arc(ox + L.hintPos.x * s, oy + L.hintPos.z * s, r, 0, 7); mapG.stroke();
  }
  // 警備員はいつでも見える(赤)
  for (const g of L.guards) if (g.mode !== 'gone') { mapG.fillStyle = '#ff3030'; mapG.beginPath(); mapG.arc(ox + g.x * s, oy + g.z * s, 4.5, 0, 7); mapG.fill(); }
  mapG.save(); mapG.translate(ox + P.x * s, oy + P.z * s); mapG.rotate(-P.yaw);
  mapG.fillStyle = '#ff4d4d'; mapG.beginPath(); mapG.moveTo(0, -8); mapG.lineTo(5, 6); mapG.lineTo(-5, 6); mapG.fill();
  mapG.restore();
}
// 画面上部に常に出す目的
function missionText() {
  const stage = L.plan.stage, next = `B${S.floor + 1}F`;
  if (stage === 'final') {
    const T = L.trains.find((t) => t.final);
    if (T && T.phase === 'stop' && T.doorOpen > 0.9) return ['1番線の始発電車に乗り込む', 'ドアが開いている。ホームドアの開いた所から乗る'];
    if (T && (T.phase === 'arrive' || T.phase === 'stop')) return ['1番線の始発電車に乗る', '始発電車が到着する'];
    return ['ホームへ行き、1番線の始発電車に乗る', '最下層。ここから始発が出るらしい'];
  }
  if (stage === 'early') return [`下りエスカレーターを探して ${next} へ`, '案内板の矢印と、盲導鈴の音を頼りに'];
  if (stage === 'mid') return [`${next} へ降りる道を探す`, '正規の階段は点検中かもしれない。人の流れと盲導鈴を頼りに'];
  const sealed = L.wells.filter((w) => w.sealed && !w.b11 && w.sealText !== '点検中').length + L.triggers.filter((t) => t.sealed).length;
  return [`本物の下り口を探して ${next} へ`, `ハズレに入ると同じ階に戻される${sealed ? `(封鎖済み ${sealed} か所)` : ''}`];
}
function updateHUD() {
  const [mt, ms] = missionText();
  const mh = `<b>目的</b>${mt}<small>${ms}</small>`;
  if ($('mission').dataset.html !== mh) { $('mission').innerHTML = mh; $('mission').dataset.html = mh; }
  // 狭い画面では HUD のすぐ下に置く
  $('mission').style.top = innerWidth <= 620 ? `${Math.round($('hud').getBoundingClientRect().bottom + 6)}px` : '';
  const st = L.A > 0.6 ? glitch(L.station.k, 0.4) : L.station.k;
  $('floor').innerHTML = `B${S.floor}F<small>/ B${GOAL}F</small>`;
  if (!L.hudStation || Math.random() < 0.01) L.hudStation = `${L.line.name} ${st}駅`;
  $('station').textContent = L.hudStation;
  $('wtb').style.width = `${S.water}%`;
  $('yen').innerHTML = `¥${S.yen}${S.pass ? `<small> 回数券×${S.pass}</small>` : ''}`;
  const it = S.items;
  const ih = it.inv.length ? it.inv.map((lid, i) => `<div data-i="${i}" class="${i === it.sel ? 'sel' : ''}${isKnown(S, lid) ? ' known' : ''}">${itemName(S, lid)}</div>`).join('') + `<small>${IS_TOUCH ? '選んだ缶をもう一度タップで飲む' : '[Q] 飲む / [Tab] 選ぶ'}</small>` : '';
  if ($('inv').dataset.html !== ih) { $('inv').innerHTML = ih; $('inv').dataset.html = ih; }
  const wl = Math.floor(S.wanted);
  $('wanted').innerHTML = S.wanted > 0.05 ? `手配度 <b>${'★'.repeat(wl)}</b>${'☆'.repeat(5 - wl)}` : '';
  $('wanted').classList.toggle('hot', wl >= 3);
  $('mmb').style.width = `${Math.round(Math.max(P.mom, clamp((P.speed - 6) / 7, 0, 1)) * 100)}%`;
  $('combo').textContent = P.hops >= 2 ? `ホップ ×${P.hops}` : P.slideT > 0 ? 'スライディング' : P.crouched ? 'かがみ歩き' : P.mom > 0.95 ? '最高速!' : '';
  const hh = Math.floor(ctx.clockMin / 60) % 24, mm = Math.floor(ctx.clockMin % 60);
  const clock = `${hh}:${String(mm).padStart(2, '0')}`;
  $('boost').textContent = S.stun > 0 ? 'ゲホッ…熱い…' : S.slow > 0 ? `ねむい… ${Math.ceil(S.slow)}s` : S.gale > 0 ? `超加速 ${Math.ceil(S.gale)}s` : S.boost > 0 ? `早歩き ${Math.ceil(S.boost)}s` : S.water <= 0 ? '喉がからからだ…足が重い' : clock;
  $('boost').style.color = S.stun > 0 || S.slow > 0 ? '#ff9a7a' : S.gale > 0 || S.boost > 0 ? '#7dffb0' : S.water <= 0 ? '#ff9a7a' : '#aab';
  const v = nearestVending();
  if (v) {
    $('prompt').classList.remove('hidden');
    const html = (IS_TOUCH ? '<b>自販機</b>(タップで購入)' : '<b>自販機</b> ') + v.lineup.map((it, k) =>
      `<div data-k="${k}" class="${it.stock > 0 ? '' : 'so'}">[${k + 1}] ${it.name.trim() || '　　　'} ¥${it.price}${it.stock > 0 ? ` (残${it.stock})` : ' 売切'}</div>`).join('');
    if ($('prompt').dataset.html !== html) { $('prompt').innerHTML = html; $('prompt').dataset.html = html; }
  } else if (nearestBoard()) {
    $('prompt').classList.remove('hidden');
    const html = `<b>構内図</b><div data-act="board" class="${L.mapCopied ? 'so' : ''}">${IS_TOUCH ? 'タップで' : '[F] '}地図に書き写す</div>`;
    if ($('prompt').dataset.html !== html) { $('prompt').innerHTML = html; $('prompt').dataset.html = html; }
  } else {
    const tp = troublePrompt(L, P, IS_TOUCH);
    const ex = tp ? null : extortTarget(L, P, { fx: -Math.sin(P.yaw), fz: -Math.cos(P.yaw) });
    const html = tp || (ex ? `<b>${ex.mode === 'down' ? '倒れている人' : 'カツアゲ'}</b><div data-act="talk">${IS_TOUCH ? 'タップで' : '[E] '}${ex.mode === 'down' ? '財布を探る' : 'お金を出させる'} <span style="color:#ff9a7a">(手配度↑)</span></div>` : null);
    if (html) {
      $('prompt').classList.remove('hidden');
      if ($('prompt').dataset.html !== html) { $('prompt').innerHTML = html; $('prompt').dataset.html = html; }
    } else $('prompt').classList.add('hidden');
  }
}

// ===== 移動・当たり判定 =====
// 着いた地点から、プレイヤーの当たり判定込みで歩いて行ける床のマス(中心のまわりに余裕があるもの)
function reachableCells() {
  const S8 = 8, W = L.W * S8, H = L.Hh * S8, R = PR;
  const seen = new Uint8Array(W * H), free = new Int8Array(W * H).fill(-1);
  const ok = (x, z) => !hits(x, z, R);
  const s = Math.floor(L.spawn.z * S8) * W + Math.floor(L.spawn.x * S8);
  seen[s] = 1; const q = [s]; let i = 0;
  while (i < q.length) {
    const c = q[i++], x = c % W, z = (c / W) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const n = nz * W + nx; if (seen[n]) continue;
      if (free[n] < 0) free[n] = ok((nx + 0.5) / S8, (nz + 0.5) / S8) ? 1 : 0;
      if (!free[n]) continue; seen[n] = 1; q.push(n);
    }
  }
  const at = (x, z) => seen[Math.floor(z * S8) * W + Math.floor(x * S8)] === 1;
  return L.floorCells.filter(([x, z]) => !L.block[z * L.W + x] && at(x + 0.5, z + 0.5) && at(x + 0.2, z + 0.5) && at(x + 0.8, z + 0.5) && at(x + 0.5, z + 0.2) && at(x + 0.5, z + 0.8));
}
function cellT(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  if (i < 0 || j < 0 || i >= L.W || j >= L.Hh) return WALL;
  return L.t[j * L.W + i];
}
function walkable(x, z) {
  const tt = cellT(x, z);
  if (tt === FLOOR) return true;
  if (tt === DOWN) return !L.wells[L.well[Math.floor(z) * L.W + Math.floor(x)]].sealed;
  return false;
}
// pl=true: プレイヤー本人(高さのある障害物は跳べば越えられる、低いシャッターはかがめば通れる)
function hits(x, z, r, pl = false) {
  if (!walkable(x - r, z - r) || !walkable(x + r, z - r) || !walkable(x - r, z + r) || !walkable(x + r, z + r)) return true;
  for (const o of L.obstacles) {
    if (pl && o.h !== undefined && P.jy >= o.h - 0.04) continue;
    if (Math.abs(x - o.x) < o.hx + r && Math.abs(z - o.z) < o.hz + r) return true;
  }
  if (pl && !P.crouched) for (const b of L.lowBars) if (Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r) return true;
  return false;
}
const inLowBar = (x, z) => L.lowBars.some((b) => Math.abs(x - b.x) < b.hx + PR && Math.abs(z - b.z) < b.hz + PR);
const inWet = (x, z) => L.wetZones.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1);
// 足元の高さ(改札機の上などに乗れる)。ref より上にある物は足場にならない
function groundAt(x, z, ref) {
  let g = 0; const r = PR * 0.7;
  for (const o of L.obstacles) if (o.h !== undefined && o.h <= ref + 0.05 && Math.abs(x - o.x) < o.hx + r && Math.abs(z - o.z) < o.hz + r) g = Math.max(g, o.h);
  return g;
}
let upMsgT = 0;
// 速いときにすり抜けないよう、細かく区切って動かす
function move(dx, dz) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.18));
  for (let i = 0; i < n; i++) move1(dx / n, dz / n);
}
function move1(dx, dz) {
  const blocked = [];
  if (!hits(P.x + dx, P.z, PR, true)) P.x += dx; else if (dx) blocked.push([P.x + dx + Math.sign(dx) * PR, P.z]);
  if (!hits(P.x, P.z + dz, PR, true)) P.z += dz; else if (dz) blocked.push([P.x, P.z + dz + Math.sign(dz) * PR]);
  for (const [bx, bz] of blocked) {
    if (cellT(bx, bz) === UP && upMsgT <= 0) {
      const wl = L.wells[L.well[Math.floor(bz) * L.W + Math.floor(bx)]];
      upMsgT = 5;
      log(wl.role === 'exit' ? pick(['地上への階段だ。…なぜか、足が上に向かない。', '外の空気の匂いがする。でも、上れない。', `${wl.label}出口。人は普通に上っていく。`]) : '戻る道ではない気がする。', 'odd');
    }
  }
}
function whereWell() {
  if (cellT(P.x, P.z) !== DOWN) return null;
  return L.wells[L.well[Math.floor(P.z) * L.W + Math.floor(P.x)]];
}

// ===== アクション =====
function land(g, running) {
  P.jy = g; P.vy = 0; P.air = false; sfx.land();
  P.prevDash = P.dashJ;
  // ダッシュジャンプを走ったまま着地 → 勢いが増える(連続ホップでどんどん速く)
  if (P.dashJ && running) { P.hops++; P.mom = Math.min(1, P.mom + 0.22); if (P.hops >= 2) sfx.boost(); }
  P.dashJ = false; P.sinceLand = 0;
}
function jump() {
  if (state !== 'play' || P.air || (P.crouched && P.slideT <= 0)) return;
  const sp = Math.hypot(P.lastVx, P.lastVz), fromSlide = P.slideT > 0;
  if (fromSlide && inLowBar(P.x, P.z)) return;   // シャッターの下では立てない
  const dash = sp > 5 || fromSlide;
  P.air = true; P.dashJ = dash; P.jumpId++;
  P.vy = dash ? 5.7 : 3.7;
  // スライディング中に跳ぶと勢いをそのまま持ち越す(スライドジャンプ)
  const k = fromSlide ? 1.15 : dash ? 1.1 : 1, cap = 14;
  P.avx = P.lastVx * k; P.avz = P.lastVz * k;
  const a = Math.hypot(P.avx, P.avz); if (a > cap) { P.avx *= cap / a; P.avz *= cap / a; }
  if (fromSlide) { P.slideT = 0; P.slideCD = 0.15; }
  sfx.jump(dash);
}
function slide() {
  if (state !== 'play' || P.air || P.slideT > 0 || P.slideCD > 0) return;
  const sp = Math.hypot(P.lastVx, P.lastVz);
  if (sp < 2) return;
  P.sdx = P.lastVx / sp; P.sdz = P.lastVz / sp;
  // 着地の直後に滑り込むと初速アップ
  const perfect = P.sinceLand < 0.22 && P.prevDash;
  P.slideV = Math.min(13, Math.max(9.5, sp * 1.25) * (perfect ? 1.2 : 1));
  P.slideT = SLIDE_T; P.slideId++;
  if (perfect) { sfx.boost(); flashCombo('着地スライド!'); }
  sfx.slide();
}
let comboT = 0;
function flashCombo(t) { $('combo').dataset.flash = t; comboT = 1.2; }
const viewDir = () => ({ fx: -Math.sin(P.yaw), fz: -Math.cos(P.yaw) });
function attack() {
  if (state !== 'play' || P.atkCD > 0) return;
  P.atkCD = 0.42; P.atkT = 0.28; sfx.swing();
  const v = viewDir();
  // 絡んでくる相手・警備員を優先し、困っている人はなるべく巻き込まない
  let best = null, bs = 99;
  for (const n of L.npcs) {
    if (n.mode === 'gone' || n.mode === 'down' || n.mode === 'getup') continue;
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz), dot = (dx * v.fx + dz * v.fz) / (d || 1);
    if (d > 1.7 || dot < 0.5) continue;
    const sc = d - dot * 0.4 + (n.role === 'thug' || n.role === 'thief' || n.odd === 'guard' ? -0.5 : n.role && n.mode === 'script' ? 1.2 : 0);
    if (sc < bs) { bs = sc; best = n; }
  }
  if (best) onHit(best, hitNPC(L, best, 1, best.x - P.x, best.z - P.z));
}
function onHit(n, r) {
  if (!r) return;
  sfx.hit(r === 'down');
  if (n.odd === 'guard') { if (r === 'down') log('警備員がよろめいて倒れた。…すぐに起き上がる。', 'odd'); return; }
  if (r === 'down' && !n.role && !n.odd && Math.random() < 0.35) log(pick(['「うわっ!」', '「な、何するんだ!」', '「いってぇ…」', '「ちょっと!?」']));
  if (r === 'down' && n.role === 'thug') {
    log(pick(['「ぐはっ…覚えてろよ!」', '「くそっ…」', '「つ、強ぇ…」']));
    if (Math.random() < 0.5) { dropCan(L, S, n.x, n.z); log('ポケットから缶が転がり出た。'); }
  }
}
function interact() {
  if (state !== 'play') return;
  if (troubleInteract(L, P, api)) return;
  if (nearestBoard()) { copyBoard(); return; }
  if (nearestVending()) return;
  const n = extortTarget(L, P, viewDir());
  if (n) {
    extort(L, n, P, api);
    if (!n.odd && Math.random() < 0.25) { const lid = giveCan(S); if (lid) log(`ついでに ${itemName(S, lid)} も巻き上げた。`); }
  }
}
function hurt(dmg, fx, fz, msg) {
  if (P.invT > 0 || state !== 'play') return;
  P.invT = 0.6; P.hurtT = 0.4;
  S.water = clamp(S.water - dmg, 0, 100);
  const dx = P.x - fx, dz = P.z - fz, d = Math.hypot(dx, dz) || 1;
  P.kbx = dx / d * 4.5; P.kbz = dz / d * 4.5;
  P.slideT = 0; P.mom *= 0.5;
  sfx.hurt(); log(`${msg} (水分 -${dmg})`);
}
// 恐怖の警備員に捕まった
function caught() {
  const fine = Math.floor(S.yen / 2);
  S.yen -= fine; S.water = clamp(S.water - 25, 0, 100); S.wanted = 1;
  clearGuards(L);
  sfx.alarm();
  P.x = L.spawn.x; P.z = L.spawn.z; P.yaw = L.spawn.yaw; P.pitch = 0; P.lastX = undefined; resetBody();
  setCard('確保', `罰金 ¥${fine} を没収され、駅の入口まで連れ戻された`);
  setTimeout(() => log('「…次は、ないぞ」', 'odd'), 2300);
  $('fade').style.opacity = 1; state = 'card'; stTimer = 0;
}
const api = { S, P, log, sfx, hurt, caught, view: { fx: 0, fz: -1 } };
function drink() { if (state === 'play') drinkSelected({ S, P, L, log, sfx }); }

// ===== 状態遷移 =====
function setCard(title, sub) { $('cardTitle').textContent = title; $('cardSub').textContent = sub; }
function startGame() {
  audioInit();
  Object.assign(S, { floor: 1, water: 100, yen: 400, boost: 0, t: 0, wanted: 0, pass: 0, gale: 0, slow: 0, stun: 0 });
  newItemRun(S);
  ctx.clockMin = 24;
  enterFloor(1);
  $('screen').classList.add('hidden');
  ['hud', 'map', 'cross', 'mission'].forEach((id) => $(id).classList.remove('hidden'));
  if (IS_TOUCH) { $('touch').classList.remove('hidden'); document.documentElement.requestFullscreen?.().catch?.(() => {}); }
  setCard('B1F', `${L.line.name} ${L.station.k}駅`);
  $('fade').style.opacity = 1;
  state = 'card'; stTimer = 0;
  if (!IS_TOUCH) lockPointer();
}
function endScreen(title, body, btn) {
  document.exitPointerLock?.();
  ['hud', 'map', 'cross', 'prompt', 'touch', 'mission'].forEach((id) => $(id).classList.add('hidden'));
  stick.id = look.id = null; stick.x = stick.y = 0;
  $('screen').innerHTML = `<div class="box"><div class="signline"></div><h1>${title}</h1><div class="sub">${body}</div><button id="startBtn">${btn}</button></div>`;
  $('screen').classList.remove('hidden');
  $('startBtn').onclick = startGame;
}
$('startBtn').onclick = startGame;

// ===== 不穏なひとこと =====
const ODD_LINES = [
  'どこかで改札の音がした。', 'さっきの人と、同じ顔だった気がする。', 'アナウンスが聞こえる。…聞き取れない。',
  'いつのまにか、足音が一つ多い。', '広告の文字が、さっきと違う。', '蛍光灯の音がやけに大きい。',
'誰かがこちらを見ていた。', '時計の針が、変な方向に進んでいる。',
];
let oddT = 40;

// ===== 更新 =====
let exploreT = 0, guideT = 0, heartT = 0;
function update(dt) {
  ctx.clockMin += dt / 10;
  if (state === 'card') {
    stTimer += dt;
    $('fade').style.opacity = clamp(1 - (stTimer - 1.4) / 0.7, 0, 1);
    if (stTimer > 2.1) state = 'play';
  }
  if (state === 'descend') {
    stTimer += dt;
    const wl = descWell;
    if (wl) { P.x += wl.dir[0] * 1.5 * dt; P.z += wl.dir[1] * 1.5 * dt; }
    P.descY -= 0.9 * dt;
    $('fade').style.opacity = clamp(stTimer / 1.1, 0, 1);
    if (stTimer > 1.2 && warpMode) {
      warpMode = false; P.descY = 0;
      // 着いた地点から歩いて行ける(=本物の下り口へ行ける)床だけをワープ先にする
      const ok = reachableCells();
      let best = null;
      for (let k = 0; k < 80; k++) { const [x, z] = pick(ok); const d = Math.hypot(x - P.x, z - P.z); if (!best || d > best.d) best = { x: x + 0.5, z: z + 0.5, d }; }
      if (best) { P.x = best.x; P.z = best.z; } else { P.x = L.spawn.x; P.z = L.spawn.z; }
      P.y = 0;
      setCard(`B${S.floor}F`, '…さっきと同じ階に出た。');
      setTimeout(() => log('さっきの道は、もう通れないだろう。', 'odd'), 1800);
      state = 'card'; stTimer = 0.6; return;
    }
    if (stTimer > 1.2) {
      S.floor++;
      enterFloor(S.floor);
      const sub = `${L.line.name} ${L.station.k}駅`;
      setCard(`B${S.floor}F`, S.floor === GOAL ? `${sub} ── 最下層` : L.A > 0.5 ? glitch(sub, L.A) : sub);
      state = 'card'; stTimer = 0;
    }
  }
  if (!L) return;
  const view = { fx: -Math.sin(P.yaw), fz: -Math.cos(P.yaw) };
  const events = [];
  updateLevel(L, dt, ctx);
  if (state === 'play') { api.view = view; updateTroubles(L, dt, P, api); }
  updateNPCs(L, dt, P, view, events);
  handleEvents(events);
  ambient(dt);
  if (state === 'card') { updateHUD(); drawMinimap(dt); }
  if (state !== 'play') return;

  S.t += dt; upMsgT -= dt;
  if (keys.ArrowLeft) P.yaw += 2.7 * dt;
  if (keys.ArrowRight) P.yaw -= 2.7 * dt;
  if (keys.ArrowUp) P.pitch = clamp(P.pitch + 1.9 * dt, -1.2, 1.2);
  if (keys.ArrowDown) P.pitch = clamp(P.pitch - 1.9 * dt, -1.2, 1.2);
  let f = 0, s = 0;
  if (keys.KeyW) f += 1; if (keys.KeyS) f -= 1;
  if (keys.KeyD) s += 1; if (keys.KeyA) s -= 1;
  // 普段はダッシュ、Shift を押している間だけ歩く(スティックは倒し具合で切り替え)
  let fast = !(keys.ShiftLeft || keys.ShiftRight);
  const sm = Math.hypot(stick.x, stick.y);
  if (!f && !s && sm > 0.15) { f = stick.y; s = stick.x; fast = sm > 0.7; }
  const moving = f || s;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  let ix = 0, iz = 0;
  if (moving) { const len = Math.hypot(f, s); f /= len; s /= len; ix = -sy * f + cy * s; iz = -cy * f - sy * s; }
  const onWet = inWet(P.x, P.z);
  // 助走: 前へ走り続けるほど速くなる(最大 +60%)。濡れた床の上だと早くたまる
  if (moving && fast && f > 0.3 && !P.air && P.slideT <= 0) P.mom = Math.min(1, P.mom + dt * (onWet ? 0.7 : 0.32));
  else if (!P.air && P.slideT <= 0) P.mom = Math.max(0, P.mom - dt * (moving ? 0.5 : 2.2));
  if (S.gale > 0) P.mom = 1;
  const mul = (S.boost > 0 ? 1.35 : 1) * (S.gale > 0 ? 1.25 : 1) * (S.slow > 0 ? 0.6 : 1) * (S.stun > 0 ? 0.45 : 1) * (S.water <= 0 ? 0.55 : 1);
  const baseSp = (fast ? 6.0 * (1 + 0.6 * P.mom) : 3.5) * mul;
  P.crouched = P.slideT > 0 || inLowBar(P.x, P.z);
  let vx = ix * baseSp, vz = iz * baseSp;
  if (P.slideT > 0) {
    P.slideT -= onWet ? dt * 0.3 : dt;   // 濡れた床ではなかなか止まらない
    const k = clamp(P.slideT / SLIDE_T, 0, 1), spd = P.slideV * (onWet ? 1 : 0.4 + 0.6 * k);
    if (moving) { P.sdx += (ix - P.sdx) * dt * 2.5; P.sdz += (iz - P.sdz) * dt * 2.5; const l = Math.hypot(P.sdx, P.sdz) || 1; P.sdx /= l; P.sdz /= l; }
    vx = P.sdx * spd; vz = P.sdz * spd;
    if (P.slideT <= 0) P.slideCD = 0.15;
  } else if (P.air) {
    // 空中は勢いを保ったまま、向きだけ少し変えられる
    if (moving) { const sp = Math.max(Math.hypot(P.avx, P.avz), 2.5), a = Math.min(1, dt * 2.2); P.avx += (ix * sp - P.avx) * a; P.avz += (iz * sp - P.avz) * a; }
    vx = P.avx; vz = P.avz;
  } else if (P.crouched) { const l = Math.hypot(vx, vz); if (l > 1.8) { vx *= 1.8 / l; vz *= 1.8 / l; } }
  if (P.slideCD > 0) P.slideCD -= dt;
  P.lastVx = vx; P.lastVz = vz; P.speed = Math.hypot(vx, vz);
  vx += P.kbx; vz += P.kbz; const kd = Math.max(0, 1 - dt * 7); P.kbx *= kd; P.kbz *= kd;
  if (vx || vz) move(vx * dt, vz * dt);
  if (moving && !P.air && P.slideT <= 0) {
    const before = P.bob; P.bob += dt * (fast ? 13 + P.mom * 4 : 10);
    if (Math.floor(before / Math.PI) !== Math.floor(P.bob / Math.PI)) sfx.step();
  }
  // 縦の動き(ジャンプ・落下・改札機の上)
  const g0 = groundAt(P.x, P.z, P.jy);
  if (P.air) {
    P.vy -= GRAV * dt; P.jy += P.vy * dt;
    if (P.vy <= 0 && P.jy <= g0) land(g0, moving && fast);
  } else if (P.jy > g0 + 0.02) { P.air = true; P.vy = 0; P.dashJ = false; P.avx = P.lastVx; P.avz = P.lastVz; }
  else P.jy = g0;
  P.sinceLand += dt;
  if (P.sinceLand > 0.6 && !P.air) P.hops = 0;
  P.invT -= dt; P.hurtT -= dt; P.atkT -= dt; P.atkCD -= dt;
  // 体当たり: スライディングと、ダッシュジャンプの飛び蹴り
  for (const n of L.npcs) {
    if (n.mode === 'gone' || n.mode === 'down' || n.mode === 'getup') continue;
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz);
    if (P.slideT > 0 && d < 0.75 && n.slideHit !== P.slideId) {
      n.slideHit = P.slideId;
      const r = hitNPC(L, n, 2, P.sdx + dx * 0.3, P.sdz + dz * 0.3, 4.5); onHit(n, r);
      if (r === 'down') { P.mom = Math.min(1, P.mom + 0.15); P.slideT = Math.min(SLIDE_T, P.slideT + 0.12); }
    } else if (P.air && P.dashJ && P.jy > 0.15 && d < 0.8 && n.jumpHit !== P.jumpId) {
      n.jumpHit = P.jumpId;
      onHit(n, hitNPC(L, n, 2, P.avx || dx, P.avz || dz, 5));
    }
  }
  // エスカレーターに乗っている
  const wl = whereWell();
  if (wl && P.jy < 0.3) {
    const lo = wellLocal(wl, P.x, P.z);
    if (lo.v < -wl.wid / 2 + 1.3) move(wl.dir[0] * 0.75 * dt, wl.dir[1] * 0.75 * dt);
    if (lo.t > 0.86) { descWell = wl; doDescent(!wl.fake, null, true, { well: wl }); }
  }
  // 人とぶつかったら少し押される(滑り込み中・空中は押されない)
  if (P.slideT <= 0 && P.jy < 0.6) for (const n of L.npcs) {
    if (n.mode === 'gone' || n.mode === 'down' || n.mode === 'getup') continue;
    const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
    if (d > 0 && d < 0.5) move(dx / d * (0.5 - d) * 0.5, dz / d * (0.5 - d) * 0.5);
  }
  // 動く歩道(流れに乗ると勢いもたまる)
  for (const wk of L.walkways) if (P.x > wk.x0 && P.x < wk.x0 + wk.w && P.z > wk.z0 && P.z < wk.z0 + wk.h) {
    move(wk.dir[0] * wk.speed * dt, wk.dir[1] * wk.speed * dt);
    if (moving && ix * wk.dir[0] + iz * wk.dir[1] > 0.5) P.mom = Math.min(1, P.mom + dt * 0.4);
  }
  // 改札
  if (P.lastX !== undefined) for (const gt of L.gates) {
    const a0 = gt.axis === 'x' ? P.lastX : P.lastZ, a1 = gt.axis === 'x' ? P.x : P.z, o = gt.axis === 'x' ? P.z : P.x;
    if ((a0 - gt.pos) * (a1 - gt.pos) < 0 && o > gt.lo - 1 && o < gt.hi + 1) {
      if (P.air && P.dashJ && P.jy > 0.3) {
        // ダッシュジャンプで飛び越えたらタダ(ただし駅員に見られると手配度が上がる)
        if (!gt.paid) {
          gt.paid = true;
          log('ダッシュジャンプで改札を飛び越えた。運賃 ¥0!'); sfx.boost();
          const seen = L.npcs.some((n) => n.lk.cap && n.odd !== 'guard' && n.mode !== 'gone' && n.mode !== 'down' && Math.hypot(n.x - P.x, n.z - P.z) < 8);
          if (seen) { S.wanted = Math.min(5, S.wanted + 0.6); setTimeout(() => log('「ちょっと、お客さん!」…駅員に見られた。(手配度↑)'), 600); }
        }
        continue;
      }
      sfx.gate(0.06);
      // その階で初めて通る改札は運賃を引く: 所持金の1/10(最小180円)。180円未満なら全額、0円でも通れる
      if (!gt.paid) {
        gt.paid = true;
        if (S.pass > 0) { S.pass--; log(`ピッ。回数券で通った。(残り ${S.pass} 枚)`); continue; }
        const fare = S.yen < 180 ? S.yen : Math.max(180, Math.floor(S.yen / 10));
        S.yen -= fare;
        log(fare > 0 ? `ピッ。¥${fare} 引き落とされた。(残 ¥${S.yen})` : 'ピッ。残高 ¥0 のまま、ゲートは開いた。');
      }
    }
  }
  P.lastX = P.x; P.lastZ = P.z;
  if (state !== 'play') return;
  if (checkTriggers(dt, view)) return;
  // 消耗(ゆっくり)
  S.water -= (moving ? (fast ? 0.1 : 0.07) : 0.04) * dt;
  S.water = clamp(S.water, 0, 100);
  S.boost = Math.max(0, S.boost - dt);
  S.gale = Math.max(0, S.gale - dt); S.slow = Math.max(0, S.slow - dt); S.stun = Math.max(0, S.stun - dt);
  S.wanted = Math.max(0, S.wanted - dt / 90);   // 手配度は時間でゆっくり下がる
  // 小銭
  for (let k = L.coins.length - 1; k >= 0; k--) {
    const c = L.coins[k];
    if (Math.hypot(c.x - P.x, c.z - P.z) < 0.6) {
      S.yen += c.val; L.group.remove(c.mesh); L.coins.splice(k, 1);
      log(`${c.val}円玉を拾った`); sfx.coin();
    }
  }
  // 始発に乗る
  for (const T of L.trains) {
    if (!T.final || T.phase !== 'stop' || T.doorOpen < 0.9) continue;
    for (const p of T.panels) if (Math.abs(P.x - p.x) < 0.9 && Math.abs(P.z - T.edge) < 0.7) { clearGame(); return; }
  }
  // 探索済み
  exploreT -= dt;
  if (exploreT <= 0) { exploreT = 0.2; explore(); }
  updateHUD(); drawMinimap(dt);
  $('flash').style.opacity = S.water <= 0 ? 0.55 + Math.sin(S.t * 2) * 0.1 : L.A * 0.35;
}
// 下り口に入った(real=false なら同じ階のどこかへ)
function doDescent(real, msg, walking = false, src = null) {
  if (state !== 'play') return;
  if (!real && src) sealFake(L, src);   // 一度通ったハズレは封鎖
  if (!walking) descWell = null;
  if (msg) log(msg, 'odd');
  else if (!real) log('…足元の感覚がおかしい。', 'odd');
  warpMode = !real;
  state = 'descend'; stTimer = 0; P.descY = 0;
}
function checkTriggers(dt, view) {
  for (const tg of L.triggers) {
    const d = Math.hypot(P.x - tg.x, P.z - tg.z);
    if (tg.kind === 'stare' && !tg.open) {
      const vx = tg.adPos.x - P.x, vz = tg.adPos.z - P.z, dd = Math.hypot(vx, vz);
      const dot = (vx * view.fx + vz * view.fz) / (dd || 1);
      if (dd < 7 && dot > 0.95 && Math.abs(P.pitch) < 0.5 && seeCell(P.x, P.z, tg.x, tg.z)) {
        tg.stareT += dt;
        if (tg.stareT > 4) { tg.open = true; tg.onOpen(); log(tg.openMsg || '広告が、扉になっていた。', 'odd'); sfx.chime(); }
      } else tg.stareT = Math.max(0, tg.stareT - dt * 0.5);
      // 見つめるほど、ポスターの中に扉の輪郭が浮かんでくる
      if (tg.reveal) tg.reveal.opacity = Math.min(1, Math.max(0, (tg.stareT - 0.8) / 3));
    }
    if (tg.kind === 'elevator' && tg.cab) {
      // 近づくと扉が開き、かごに入ってしばらくすると閉まって下へ
      const c = tg.cab, inCab = P.x > c.x0 && P.x < c.x1 && P.z > c.z0 && P.z < c.z1;
      if (inCab && !tg.sealed) tg.ride += dt; else tg.ride = 0;
      const want = tg.sealed ? 0 : inCab ? (tg.ride > 0.8 ? 0 : 1) : d < 3.2 ? 1 : 0;
      tg.openAmt += Math.max(-dt * 1.1, Math.min(dt * 1.1, want - tg.openAmt));
      const o = tg.openAmt * 0.62;
      tg.doorL.position.x = -0.33 - o; tg.doorR.position.x = 0.33 + o;
      if (inCab && tg.ride > 0.8 && tg.openAmt < 0.02) { doDescent(tg.real, tg.msg, false, { trig: tg }); return true; }
      continue;
    }
    if (tg.kind === 'loop3' && !tg.door.visible && d < 2.5 && S.t - tg.lastPass > 12) {
      tg.lastPass = S.t; tg.passes++;
      if (tg.passes === 2) log('…さっきも、ここを通った。', 'odd');
      if (tg.passes >= 3) { tg.door.visible = true; log('さっきまで、ここに扉はなかった。', 'odd'); sfx.chime(); }
    }
    if (tg.active() && d < tg.r) { doDescent(tg.real, tg.msg, false, { trig: tg }); return true; }
  }
  return false;
}
function clearGame() {
  state = 'clear';
  const m = Math.floor(S.t / 60), s = Math.floor(S.t % 60);
  endScreen('始発に乗った', `ドアが閉まる。車内には、さっきホームで見た顔ばかりが並んでいる。<br>電車は、ゆっくりと動き出した。…どちらへ?<br><br>散策時間 ${m}分${String(s).padStart(2, '0')}秒 / 残金 ¥${S.yen}`, 'もう一度');
}
function explore() {
  const ti = Math.floor(P.x), tj = Math.floor(P.z), R = 12;
  let changed = false;
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    const i = ti + di, j = tj + dj;
    if (i < 0 || j < 0 || i >= L.W || j >= L.Hh || L.explored[j * L.W + i]) continue;
    if (di * di + dj * dj > R * R) continue;
    if (seeCell(P.x, P.z, i + 0.5, j + 0.5)) { L.explored[j * L.W + i] = 1; changed = true; }
  }
  if (changed) L.mapDirty = true;
}
function seeCell(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.5);
  for (let k = 1; k < n; k++) {
    const t = k / n, tt = cellT(ax + (bx - ax) * t, az + (bz - az) * t);
    if (tt === WALL || tt === UP) return false;
  }
  return true;
}
function handleEvents(events) {
  for (const e of L.events.splice(0)) {
    if (e.near && Math.hypot(P.x - e.near.stop, P.z - e.near.zc) > 55) continue;
    if (e.type === 'announce') log(e.text, 'ann');
    if (e.type === 'chime') sfx.chime();
    if (e.type === 'melody') sfx.melody();
  }
  for (const e of events) if (e.type === 'gate') sfx.gate(0.025 * (1 - e.d / 14));
}
function ambient(dt) {
  if (!ac) return;
  // 盲導鈴
  guideT -= dt;
  if (guideT <= 0) {
    guideT = 2.6;
    let best = 99; for (const c of L.chimeSpots) best = Math.min(best, Math.hypot(c.x - P.x, c.z - P.z));
    if (best < 12) sfx.guide(0.035 * (1 - best / 12));
  }
  // 電車の走行音
  let rum = 0;
  for (const T of L.trains) {
    if (!T.train.group.visible) continue;
    const near = Math.max(0, 1 - Math.max(0, Math.abs(T.x - P.x) - 30) / 60);
    const nz = Math.max(0, 1 - Math.abs(T.zc - P.z) / 40);
    rum = Math.max(rum, Math.min(1, T.speed / 18) * near * nz);
  }
  rumbleGain.gain.setTargetAtTime(rum * 0.5, ac.currentTime, 0.2);
  // 警備員が近いと心音
  heartT -= dt;
  if (state === 'play' && L.guardNear < 14 && heartT <= 0) { heartT = 0.45 + L.guardNear / 14 * 0.6; sfx.heart(0.09 * (1 - L.guardNear / 14) + 0.02); }
  humOscs.forEach((o, i) => o.frequency.setTargetAtTime([50, 50.6, 100.2][i] * (1 - L.A * 0.25), ac.currentTime, 0.5));
  // 深層の違和感
  if (state === 'play' && L.A > 0.3) {
    oddT -= dt;
    if (oddT <= 0) { oddT = rand(35, 80) * (1.4 - L.A); log(pick(ODD_LINES), 'odd'); if (Math.random() < 0.5) sfx.chime(); }
    hemi.intensity = Math.random() < L.A * 0.01 ? hemi.baseIntensity * 0.5 : hemi.baseIntensity;
  }
}

// ===== ループ =====
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  if (L) {
    const tgt = heightAt(L, P.x, P.z);
    P.y += (tgt - P.y) * Math.min(1, dt * 12);
    P.crouchV += ((P.crouched ? 1 : 0) - P.crouchV) * Math.min(1, dt * 14);
    P.roll += ((P.slideT > 0 ? 0.07 : 0) - P.roll) * Math.min(1, dt * 10);
    camera.position.set(P.x, P.y + P.jy + EYE - P.crouchV * 0.85 + Math.sin(P.bob) * 0.03 + P.descY, P.z);
    const shk = S.stun > 0 ? S.stun * 0.02 : 0;
    camera.rotation.set(P.pitch + (Math.random() - 0.5) * shk, P.yaw + (Math.random() - 0.5) * shk, P.roll);
    // 速いほど視野が広がる
    const fov = 70 + clamp((P.speed - 6) / 7, 0, 1) * 14;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
    const sfxv = state === 'play' ? clamp((P.speed - 7) / 5, 0, 1) : 0;
    $('speedfx').style.opacity = sfxv * 0.9; if (sfxv > 0) $('speedfx').style.transform = `rotate(${Math.random() * 6}deg) scale(1.2)`;
    const fear = state === 'play' && L.guardNear < 14 ? (1 - L.guardNear / 14) * (0.35 + Math.sin(performance.now() / 160) * 0.12) : 0;
    $('hurtfx').style.opacity = Math.max(P.hurtT > 0 ? P.hurtT / 0.4 : 0, fear);
    // パンチ
    fist.visible = P.atkT > 0;
    if (fist.visible) { const t = 1 - P.atkT / 0.28, e = Math.sin(t * Math.PI); fist.position.set(0.24 - e * 0.14, -0.28 + e * 0.1, -0.32 - e * 0.3); }
    comboT -= dt;
    if (comboT > 0) $('combo').textContent = $('combo').dataset.flash;
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// デバッグ用
window.__game = {
  S, P, get L() { return L; }, get state() { return state; }, reachableCells,
  warp: (f) => { S.floor = f; enterFloor(f); state = 'play'; $('fade').style.opacity = 0; ['hud', 'map', 'cross', 'mission'].forEach((id) => $(id).classList.remove('hidden')); if (IS_TOUCH) $('touch').classList.remove('hidden'); $('screen').classList.add('hidden'); },
};
