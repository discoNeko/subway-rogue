// 困っている人(イベント)・カツアゲ・手配度と恐怖の警備員
import * as THREE from 'three';
import { Z, randi, shuffle } from './grid.js';
import { canvasTex, lam, bas, pick, rand, FONT } from './props.js';
import { look, newNPC, makePath, navOK, zoneOf, stepPath, vanish, angDiff, fleeFrom } from './npc.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ===== 頭上の印 =====
function setMarker(n, ch, bg) {
  clearMarker(n);
  const tex = canvasTex(64, 64, (g) => {
    g.fillStyle = bg; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill();
    g.strokeStyle = '#111'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#111'; g.font = `bold 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 35);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(0.34, 0.34, 1); s.position.y = 2.15 * (n.lk.scale || 1);
  n.p.root.add(s); n.marker = s; n.markerCol = bg;
}
function clearMarker(n) { if (n.marker) { n.p.root.remove(n.marker); n.marker.material.map.dispose(); n.marker.material.dispose(); n.marker = null; } }
function release(n, t = 2) { clearMarker(n); n.pose = null; n.role = null; if (n.mode === 'script') { n.mode = 'idle'; n.timer = t; n.goal = null; } }

// ===== 拾える物 =====
export function addPickup(L, kind, x, z, onPick, mesh) {
  const grp = new THREE.Group(); grp.position.set(x, 0, z);
  const item = new THREE.Group(); grp.add(item);
  if (mesh) item.add(mesh);
  else if (kind === 'bag') {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.12), lam(0x6a3a20)); m.position.y = 0.11; item.add(m);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 12, Math.PI), lam(0x3a2010)); h.position.y = 0.22; item.add(h);
  } else {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.08), new THREE.MeshLambertMaterial({ color: 0x2f5fc8, emissive: 0x10224a })); m.position.y = 0.02; item.add(m);
  }
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,240,180,.7)'); gr.addColorStop(1, 'rgba(255,240,180,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  spark.scale.set(0.5, 0.5, 1); spark.position.y = 0.3; grp.add(spark);
  L.group.add(grp);
  const pk = { kind, x, z, grp, item, spark, onPick };
  L.pickups.push(pk);
  return pk;
}

// ===== 置き場所 =====
function findSpot(L, rad = 1, filter) {
  for (let k = 0; k < 200; k++) {
    const [x, z] = pick(L.floorCells);
    const cx = x + 0.5, cz = z + 0.5;
    if (L.zone[z * L.W + x] === Z.ENDLESS) continue;
    if (Math.hypot(cx - L.spawn.x, cz - L.spawn.z) < 10) continue;
    if (L.troubles.some((t) => Math.hypot(t.x - cx, t.z - cz) < 14)) continue;
    if (L.lowBars.some((b) => Math.abs(b.x - cx) < b.hx + 2 && Math.abs(b.z - cz) < b.hz + 2)) continue;
    if (filter && !filter(cx, cz)) continue;
    let ok = true;
    for (let dz = -rad; dz <= rad && ok; dz++) for (let dx = -rad; dx <= rad; dx++) if (!navOK(L, x + dx, z + dz)) { ok = false; break; }
    if (!ok) continue;
    if (!makePath(L, L.spawn.x, L.spawn.z, cx, cz)) continue;
    return { x: cx, z: cz };
  }
  return null;
}
function nearFree(L, x, z) {
  for (let k = 0; k < 12; k++) {
    const a = Math.random() * 6.28, r = 0.9 + Math.random() * 0.8, nx = x + Math.sin(a) * r, nz = z + Math.cos(a) * r;
    if (navOK(L, Math.floor(nx), Math.floor(nz))) return { x: nx, z: nz };
  }
  return { x, z };
}
function steer(L, n, tx, tz, sp, dt) {
  const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
  if (d < 0.02) return;
  const st = Math.min(d, sp * dt);
  const tryMove = (nx, nz) => { if (navOK(L, Math.floor(nx), Math.floor(nz)) && zoneOf(L, nx, nz) === zoneOf(L, n.x, n.z)) { n.x = nx; n.z = nz; return true; } return false; };
  if (!tryMove(n.x + dx / d * st, n.z + dz / d * st)) { tryMove(n.x + Math.sign(dx) * st, n.z) || tryMove(n.x, n.z + Math.sign(dz) * st); }
  n.yaw += angDiff(n.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
  n.moving = 1; n.phase += dt * sp * 5.5;
}
const face = (n, x, z, dt, k = 4) => { n.yaw += angDiff(n.yaw, Math.atan2(x - n.x, z - n.z)) * Math.min(1, dt * k); };

function thugLook() {
  return Object.assign(look('casual'), {
    top: pick([0xe8e8e8, 0x8a1010, 0x111111, 0xb8901a, 0x6a2a8a]), bottom: pick([0x1a1a1a, 0x2a2a3a, 0xd8d8d8]),
    hair: pick([0xd8b040, 0xc86a20, 0x141414]), bag: null, scale: rand(1.04, 1.12), speed: 1.2,
  });
}
function thiefLook() { return Object.assign(look('casual'), { top: 0x1a1a1a, bottom: 0x1a1a1a, bag: null, cap: true, speed: 1.4 }); }

// ===== 報酬 =====
function giveHint(L) {
  if (!L.realPos) return false;
  L.hintPos = { x: L.realPos.x, z: L.realPos.z }; L.mapDirty = true;
  return true;
}

// ===== 困りごとの種類 =====
const GANG_THUG = ['なあ、ちょっと金貸してくれよ', 'ぶつかっといて素通りかよ', '財布出せって言ってんだろ', 'おい、聞いてんのか?', '終電なくなっちまったなぁ、お兄さん'];
const GANG_VICTIM = ['や、やめてください…', 'だ、誰か…', 'すみません、すみません…'];
const MAKE = {
  // 人に囲まれて絡まれている
  gang(L) {
    const sp = findSpot(L, 1); if (!sp) return;
    const victim = newNPC(L, look(pick(['student', 'casual', 'coat', 'suit'])), sp.x, sp.z, Math.random() * 6.28, { role: 'victim', pose: 'cower' });
    const k = L.floor >= 5 ? 3 : randi(2, 3), a0 = Math.random() * 6.28, thugs = [];
    for (let i = 0; i < k; i++) {
      const a = a0 + i / k * Math.PI * 2, hx = sp.x + Math.sin(a) * 0.95, hz = sp.z + Math.cos(a) * 0.95;
      thugs.push(newNPC(L, thugLook(), hx, hz, Math.atan2(sp.x - hx, sp.z - hz), { role: 'thug', pose: 'taunt', hp: 3, homeX: hx, homeZ: hz, cd: rand(0.4, 1) }));
    }
    setMarker(victim, '!', '#ffd54a');
    L.troubles.push({ kind: 'gang', x: sp.x, z: sp.z, victim, thugs, state: 'active', seen: false, aggro: false, talkT: rand(4, 7) });
  },
  // ひったくり
  snatch(L) {
    const sp = findSpot(L, 1); if (!sp) return;
    const victim = newNPC(L, look('elder'), sp.x, sp.z, Math.random() * 6.28, { role: 'victim' });
    const q = nearFree(L, sp.x, sp.z);
    const thief = newNPC(L, thiefLook(), q.x, q.z, Math.atan2(sp.x - q.x, sp.z - q.z), { role: 'thief', hp: 1 });
    L.troubles.push({ kind: 'snatch', x: sp.x, z: sp.z, victim, thief, state: 'wait' });
  },
  // 落とし物を探している
  lost(L) {
    const sp = findSpot(L, 0); if (!sp) return;
    let at = null;
    for (let k = 0; k < 80 && !at; k++) {
      const [x, z] = pick(L.floorCells), cx = x + 0.5, cz = z + 0.5, d = Math.hypot(cx - sp.x, cz - sp.z);
      if (d < 8 || d > 24 || !navOK(L, x, z) || L.zone[z * L.W + x] === Z.ENDLESS) continue;
      if (makePath(L, sp.x, sp.z, cx, cz)) at = { x: cx + rand(-0.3, 0.3), z: cz + rand(-0.3, 0.3) };
    }
    if (!at) return;
    const owner = newNPC(L, look(pick(['suit', 'student', 'coat', 'casual'])), sp.x, sp.z, Math.random() * 6.28, { role: 'owner', pose: 'search' });
    setMarker(owner, '?', '#8fd0ff');
    const ev = { kind: 'lost', x: sp.x, z: sp.z, owner, state: 'active', talked: false, carry: false };
    addPickup(L, 'card', at.x, at.z, (api) => { ev.carry = true; api.log(ev.talked ? '定期入れを拾った。持ち主に届けよう。' : '誰かの定期入れを拾った。…持ち主が探しているかもしれない。'); api.sfx.coin(); });
    L.troubles.push(ev);
  },
  // 切符代が足りない
  fare(L) {
    const nearGate = (cx, cz) => L.gates.some((g) => {
      const a = g.axis === 'x' ? cx : cz, o = g.axis === 'x' ? cz : cx, d = Math.abs(a - g.pos);
      return d > 2.5 && d < 7 && o > g.lo - 2 && o < g.hi + 2;
    });
    const sp = findSpot(L, 0, nearGate) || findSpot(L, 0); if (!sp) return;
    const n = newNPC(L, look(pick(['student', 'casual', 'elder'])), sp.x, sp.z, Math.random() * 6.28, { role: 'beggar', pose: 'beg' });
    setMarker(n, '?', '#8fd0ff');
    L.troubles.push({ kind: 'fare', x: sp.x, z: sp.z, n, state: 'active', talked: false });
  },
};

const UPD = {
  gang(L, ev, dt, P, api) {
    const v = ev.victim, dp = dist(P, v), alive = ev.thugs.filter((t) => t.mode === 'script');
    if (ev.state === 'active') {
      if (v.mode !== 'script') {
        ev.state = 'failed'; clearMarker(v); alive.forEach((t) => release(t, 1));
        api.log('絡んでいた連中は「…なんだコイツ」と白けて去っていった。', 'odd'); return;
      }
      if (!ev.seen && dp < 11) { ev.seen = true; api.log(`「${pick(GANG_THUG)}」`); setTimeout(() => api.log(`「${pick(GANG_VICTIM)}」`), 1400); }
      if (!alive.length) {
        ev.state = 'won'; v.pose = null; setMarker(v, '♪', '#7dffb0');
        api.log(`「${pick(['た、助かりました…!', 'ありがとうございます…!'])}」`); return;
      }
      if (!ev.aggro && (ev.thugs.some((t) => t.hitBy) || alive.some((t) => dist(P, t) < 1.5))) {
        ev.aggro = true; api.log(`「${pick(['あ? なんだテメェ', 'おい、邪魔すんなよ', 'やんのか、コラ'])}」`);
      }
      if (ev.aggro && dp > 16) { ev.aggro = false; ev.thugs.forEach((t) => { t.hitBy = false; }); api.log('「…チッ、逃げやがった」'); }
      let nt = alive[0]; for (const t of alive) if (dist(t, v) < dist(nt, v)) nt = t;
      face(v, nt.x, nt.z, dt, 2);
      for (const t of alive) thugAI(L, ev, t, alive, dt, P, api);
      ev.talkT -= dt;
      if (!ev.aggro && ev.seen && dp < 9 && ev.talkT <= 0) { ev.talkT = rand(5, 9); api.log(`「${pick(GANG_THUG)}」`); }
    } else if (ev.state === 'won') {
      if (v.mode !== 'script') { ev.state = 'done'; return; }
      face(v, P.x, P.z, dt);
      if (dp < 2.6) {
        ev.state = 'done';
        const yen = randi(3, 6) * 100; api.S.yen += yen; api.sfx.coin();
        if (giveHint(L)) api.log(`「本当にありがとう。これ、少しですが…(¥${yen})。それと、下へ行くなら…あっちで見ましたよ」(地図に印)`);
        else api.log(`「本当にありがとう。これ、少しですが…」 ¥${yen} もらった。`);
        release(v, 4);
      }
    }
  },
  snatch(L, ev, dt, P, api) {
    const v = ev.victim, th = ev.thief, dp = dist(P, v);
    if (ev.state !== 'done' && ev.state !== 'escaped' && v.mode !== 'script') { ev.state = 'done'; if (th.mode === 'script') release(th, 1); return; }
    if (ev.state === 'wait') {
      if (th.mode !== 'script') { ev.state = 'done'; release(v, 2); return; }
      th.moving = 0; face(th, v.x, v.z, dt);
      if (dp < 10) {
        ev.state = 'run'; v.pose = 'sit';
        api.log('「きゃっ…! ひ、ひったくり! 誰か!」');
        ev.bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.11), lam(0x6a3a20)); ev.bag.position.set(0, -0.62, 0.05); th.p.armL.add(ev.bag);
        setMarker(th, '!', '#ff6a5a');
        const ps = L.portals.filter((p) => p.active() && !p.train && !p.odd).sort((a, b) => dist(b, P) - dist(a, P));
        for (const p of ps) { const path = makePath(L, th.x, th.z, p.x, p.z); if (path && dist(p, th) > 12) { th.path = path; th.pi = 1; break; } }
        if (!th.path) for (let k = 0; k < 40 && !th.path; k++) { const [x, z] = pick(L.floorCells); if (Math.hypot(x - th.x, z - th.z) > 20) { const pa = makePath(L, th.x, th.z, x + 0.5, z + 0.5); if (pa) { th.path = pa; th.pi = 1; } } }
        ev.speed = 3.9 + L.A * 0.8;
      }
    } else if (ev.state === 'run') {
      if (th.mode !== 'script') {
        ev.state = 'dropped'; clearMarker(th);
        if (ev.bag) { th.p.armL.remove(ev.bag); ev.bag = null; }
        api.log('バッグが床に転がった。');
        addPickup(L, 'bag', th.x, th.z, (a) => { ev.state = 'carry'; setMarker(v, '!', '#ffd54a'); a.log('バッグを取り返した。持ち主に返そう。'); a.sfx.coin(); });
        return;
      }
      th.moving = 0; th.pose = 'chase';
      const done = !th.path || stepPath(L, th, dt, ev.speed);
      if (dist(P, th) < 3 && Math.random() < dt * 0.6) api.log(`「${pick(['どけっ!', 'しつけぇな!', 'チッ…!'])}」`);
      if (done) { ev.state = 'escaped'; clearMarker(th); vanish(th, 9999); ev.t = 6; api.log('…ひったくりに逃げられた。', 'odd'); }
    } else if (ev.state === 'carry') {
      face(v, P.x, P.z, dt, 2);
      if (dp < 1.8) {
        ev.state = 'done'; v.pose = null;
        const yen = randi(6, 12) * 100; api.S.yen += yen; api.sfx.coin();
        api.log(`「まあ、ありがとう…! これはお礼に」 ¥${yen} もらった。`);
        release(v, 5);
      }
    } else if (ev.state === 'escaped') {
      ev.t -= dt;
      if (ev.t <= 0 && v.mode === 'script') { v.pose = null; release(v, 3); }
    }
  },
  lost(L, ev, dt, P, api) {
    const n = ev.owner, dp = dist(P, n);
    if (ev.state !== 'active') return;
    if (n.mode !== 'script') { ev.state = 'done'; return; }
    n.yaw += Math.sin(performance.now() / 1300) * dt * 0.8;
    if (!ev.talked && dp < 3.5) { ev.talked = true; api.log(ev.carry ? '「あっ、それ…!」' : '「定期入れを落としてしまって…この辺で見かけませんでした?」'); }
    if (ev.carry && dp < 1.8) {
      ev.state = 'done'; n.pose = null;
      api.S.water = Math.min(100, api.S.water + 35); api.S.pass = (api.S.pass || 0) + 1; api.sfx.coin();
      api.log('「ありがとうございます! よかったらこれ…」お茶と回数券を1枚もらった。(次の改札は無料)');
      release(n, 4);
    }
  },
  fare(L, ev, dt, P, api) {
    const n = ev.n, dp = dist(P, n);
    if (ev.state !== 'active') return;
    if (n.mode !== 'script') { ev.state = 'done'; return; }
    if (dp < 6) face(n, P.x, P.z, dt, 2);
    if (!ev.talked && dp < 3.5) { ev.talked = true; api.log('「あの…すみません。切符代が200円足りなくて…」'); }
  },
};

function thugAI(L, ev, t, alive, dt, P, api) {
  t.moving = 0;
  if (t.stagT > 0) { t.atk = 0; t.pose = null; return; }
  t.cd -= dt;
  if (t.atk > 0) {
    t.atk -= dt; t.pose = 'windup'; face(t, P.x, P.z, dt, 6);
    if (t.atk <= 0) {
      t.pose = 'punch'; t.punchT = 0.25; t.cd = rand(1.0, 1.7);
      if (dist(P, t) < 1.45 && P.jy < 0.7) api.hurt(6, t.x, t.z, '殴られた!');
    }
    return;
  }
  if (t.punchT > 0) { t.punchT -= dt; return; }
  // 仲間どうし重ならない
  for (const o of alive) if (o !== t) { const d = dist(o, t); if (d > 0 && d < 0.6) { t.x += (t.x - o.x) / d * (0.6 - d) * 0.5; t.z += (t.z - o.z) / d * (0.6 - d) * 0.5; } }
  if (!ev.aggro) {
    if (Math.hypot(t.homeX - t.x, t.homeZ - t.z) > 0.15) { t.pose = null; steer(L, t, t.homeX, t.homeZ, 1.4, dt); }
    else { t.pose = 'taunt'; face(t, ev.victim.x, ev.victim.z, dt); }
    return;
  }
  t.pose = null;
  const d = dist(P, t);
  if (d > 0.95) steer(L, t, P.x, P.z, 2.7, dt); else face(t, P.x, P.z, dt, 6);
  if (d < 1.15 && t.cd <= 0) t.atk = 0.42;
}

// ===== 外から呼ぶもの =====
export function initTroubles(L, P, S) {
  L.troubles = []; L.pickups = []; L.hintPos = null; L.guards = []; L.scripted = [];
  if (L.plan.stage !== 'final') {
    const kinds = L.floor === 1 ? ['gang', pick(['snatch', 'lost', 'fare'])] : shuffle(['gang', 'snatch', 'lost', 'fare']).slice(0, randi(1, 2));
    for (const k of kinds) { try { MAKE[k](L); } catch (e) { console.warn('trouble', k, e); } }
  }
  L.guardT = 4;   // 階に着いてすぐは来ない
}

export function updateTroubles(L, dt, P, api) {
  for (const ev of L.troubles) UPD[ev.kind](L, ev, dt, P, api);
  // 拾える物
  const now = performance.now() / 1000;
  for (let k = L.pickups.length - 1; k >= 0; k--) {
    const pk = L.pickups[k];
    pk.item.position.y = 0.02 + Math.abs(Math.sin(now * 3)) * 0.04; pk.item.rotation.y += dt * 1.5;
    pk.spark.material.opacity = 0.55 + Math.sin(now * 6) * 0.35;
    pk.nope = (pk.nope || 0) - dt;
    if (Math.hypot(P.x - pk.x, P.z - pk.z) < 0.75 && P.jy < 0.6 && pk.nope <= 0) {
      if (pk.onPick(api) === false) { pk.nope = 3; api.log('これ以上は持てない。(缶は4本まで)'); continue; }
      L.group.remove(pk.grp); L.pickups.splice(k, 1);
    }
  }
  // カツアゲされて手を上げている人
  for (let k = L.scripted.length - 1; k >= 0; k--) {
    const s = L.scripted[k];
    s.t -= dt;
    if (s.n.mode !== 'script') { L.scripted.splice(k, 1); continue; }
    if (s.t <= 0) { L.scripted.splice(k, 1); s.n.pose = null; s.n.role = null; fleeFrom(L, s.n, P); }
  }
  updateGuards(L, dt, P, api);
}

// 話しかける・渡すなど([E])。何かしたら true
export function troubleInteract(L, P, api) {
  for (const ev of L.troubles) {
    if (ev.kind !== 'fare' || ev.state !== 'active' || dist(P, ev.n) > 2.2) continue;
    if (api.S.yen < 200) { api.log('…渡せるお金がない。(¥200)'); api.sfx.deny(); return true; }
    api.S.yen -= 200; ev.state = 'done'; clearMarker(ev.n); ev.n.pose = null; api.sfx.coin();
    const r = Math.random();
    if (L.A > 0.6 && r < 0.3) { giveHint(L); api.log('「…ありがとう」受け取った手が、ひどく冷たかった。(地図に印)', 'odd'); vanish(ev.n, rand(30, 60)); return true; }
    if (r < 0.5 && giveHint(L)) api.log('「助かります! お礼に…本当の下り口、あっちで見ましたよ」(地図に印)');
    else if (r < 0.85) { api.S.boost = 40; api.log('「ありがとう! これ、さっき当たったやつです」エナドリをもらった。(40秒 早歩き)'); }
    else api.log('「ありがとうございます!」深々と頭を下げられた。');
    release(ev.n, 3);
    return true;
  }
  return false;
}
export function troublePrompt(L, P, IS_TOUCH) {
  for (const ev of L.troubles) {
    if (ev.kind === 'fare' && ev.state === 'active' && dist(P, ev.n) < 2.2) return `<b>切符代が足りない人</b><div data-act="talk">${IS_TOUCH ? 'タップで' : '[E] '}¥200 渡す</div>`;
  }
  return null;
}

// ===== カツアゲ =====
// 目の前の人(倒れている人も)からお金を巻き上げる。手配度が上がる
export function extortTarget(L, P, view) {
  let best = null, bd = 1.9;
  for (const n of L.npcs) {
    if (n.mode === 'gone' || n.mode === 'getup' || n.robbed || n.odd === 'guard' || n.role === 'thug' || n.role === 'thief') continue;
    if (n.mode === 'script' && n.role) continue;   // 困っている人からは取らない
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz);
    if (d > bd || (dx * view.fx + dz * view.fz) / (d || 1) < 0.45) continue;
    bd = d; best = n;
  }
  return best;
}
export function extort(L, n, P, api) {
  n.robbed = true;
  const down = n.mode === 'down';
  let yen = 0, msg;
  if (n.odd) { msg = pick(['財布の中身は、古い切符が一枚だけだった。', 'ポケットから出てきたのは、湿った砂だった。', '「……」差し出された財布は、空っぽだった。']); }
  else {
    yen = (n.lk.cap ? randi(2, 4) : n.lk.bag === 'brief' ? randi(3, 10) : randi(1, 6)) * 50 + (Math.random() < 0.06 ? 1000 : 0);
    msg = down ? `倒れている人の財布から ¥${yen} 抜き取った。` : `「ひっ…これで勘弁してください」 ¥${yen} 巻き上げた。`;
  }
  api.S.yen += yen;
  const before = Math.floor(api.S.wanted);
  api.S.wanted = Math.min(5, api.S.wanted + (n.lk.cap ? 1.5 : 1));
  api.log(msg, n.odd ? 'odd' : undefined); if (yen) api.sfx.coin();
  const after = Math.floor(api.S.wanted);
  if (after > before) api.log(`手配度が上がった。${'★'.repeat(after)}${after >= 3 ? ' …どこかで無線の音がする。' : ''}`, after >= 3 ? 'odd' : undefined);
  if (!down) {
    n.goal && n.goal.poi && (n.goal.poi.busy = null);
    n.goal = null; n.path = null; n.mode = 'script'; n.moving = 0; n.pose = 'handsup';
    n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
    L.scripted.push({ n, t: 0.9 });
  }
}

// ===== 恐怖の警備員 =====
function guardLook() {
  return { skin: 0x050505, hair: 0x050505, top: 0x0b0d14, bottom: 0x0b0d14, cap: true, scale: 1.22, speed: 1 };
}
function spawnGuard(L, P, view, api) {
  for (let k = 0; k < 60; k++) {
    const [x, z] = pick(L.floorCells), cx = x + 0.5, cz = z + 0.5, d = Math.hypot(cx - P.x, cz - P.z);
    if (d < 22 || d > 50 || !navOK(L, x, z)) continue;
    if (((cx - P.x) * view.fx + (cz - P.z) * view.fz) / d > 0.2) continue;   // 見ていない方から来る
    if (!makePath(L, cx, cz, P.x, P.z)) continue;
    const g = newNPC(L, guardLook(), cx, cz, 0, { odd: 'guard', role: 'guard', hp: 6, downT: 2.6, opts: { faceless: true } });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.016, 0.01), bas(0xff2020)); e.position.set(s * 0.042, 0.015, 0.108); g.p.head.add(e); }
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 8), bas(0xfff2b0)); lamp.rotation.x = Math.PI / 2; lamp.position.set(0, -0.55, 0.12); g.p.armR.add(lamp);
    g.onGetUp = (n) => { n.mode = 'script'; n.hp = 6; };
    g.repath = 0;
    L.guards.push(g);
    api.log(pick(['どこかで、重い足音がした。…警備員が来た。', '無線のノイズ。「…該当者、発見」', '懐中電灯の光が、通路の奥で揺れた。']), 'odd');
    api.sfx.alarm?.();
    return g;
  }
  return null;
}
function updateGuards(L, dt, P, api) {
  const S = api.S, view = api.view;
  const want = S.wanted >= 3 ? Math.min(3, Math.floor(S.wanted) - 2) : 0;
  L.guards = L.guards.filter((g) => g.mode !== 'gone');
  L.guardT -= dt;
  if (L.guards.length < want && L.guardT <= 0) { L.guardT = 6; spawnGuard(L, P, view, api); }
  // 手配度が下がったら、見ていない所で消える
  if (L.guards.length > want) for (const g of L.guards) {
    const d = dist(g, P);
    if (((g.x - P.x) * view.fx + (g.z - P.z) * view.fz) / (d || 1) < 0 || d > 30) { vanish(g, 9999); break; }
  }
  let near = 99;
  for (const g of L.guards) {
    const d = dist(g, P); near = Math.min(near, d);
    if (g.mode !== 'script') continue;
    g.moving = 0; g.pose = 'chase';
    if (g.stagT > 0) continue;
    if (d < 0.85 && P.jy < 0.9) { api.caught(g); return; }
    g.repath -= dt;
    if (g.repath <= 0 || !g.path || g.pi >= g.path.length) {
      g.repath = d < 6 ? 0.25 : 0.7;
      g.path = makePath(L, g.x, g.z, P.x, P.z); g.pi = 1;
    }
    const sp = 4.7 + S.wanted * 0.22;
    if (d < 2.2) steer(L, g, P.x, P.z, sp, dt);
    else if (g.path) stepPath(L, g, dt, sp);
  }
  L.guardNear = near;
}
export function clearGuards(L) { for (const g of L.guards) vanish(g, 9999); L.guards = []; L.guardT = 20; }
