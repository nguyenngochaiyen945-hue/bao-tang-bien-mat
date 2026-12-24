// Cảnh bảo tàng 2.5D vẽ bằng Canvas: đại sảnh mái vòm, cột đá, đèn chùm phép thuật, thảm đỏ, hành lang bí mật, cửa phòng cuối cùng,
// hiện vật trên bệ trưng bày (tủ kính, khung tranh, cuộn giấy, bia đá, quả cầu, bình gốm) xoay, phát sáng, biến mất, xuất hiện;
// hướng dẫn viên Cú Nhớ Dai, Tượng Đá Tinh Nghịch, du khách; camera điện ảnh; tình huống bất ngờ; cuộc diễu hành hiện vật thức tỉnh.
// Toàn bộ hình vẽ do mã nguồn tạo ra (nguyên bản), không dùng biểu tượng cảm xúc.
import { plain, exhibitStyle, hashSeed, rng } from './shared/gallery.mjs';
import { avatarImage, guideImage, statueImage, shade } from './art.js';

const W = 1600, H = 900, FLOOR = 540;
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k));
const imgCache = new Map();
function loadImg(url) { if (!url) return null; let i = imgCache.get(url); if (!i) { i = new Image(); i.decoding = 'async'; i.src = url; imgCache.set(url, i); } return i; }
const STYLE_COL = { vitrine: '#7dd3fc', frame: '#facc15', scroll: '#fbbf24', tablet: '#cbd5e1', orb: '#c084fc', vase: '#fb923c' };

export class MuseumStage {
  constructor(canvas, { mode = 'host' } = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.mode = mode; this.lite = mode !== 'host';
    this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.t = 0; this.phase = 'lobby'; this.light = 1; this.lightT = 1; this.flick = 0;
    this.cam = { x: W / 2, y: H / 2, z: 1 }; this.camT = { x: W / 2, y: H / 2, z: 1 }; this.shakeA = 0;
    this.exhibits = []; this.visitors = []; this.parts = []; this.bubble = null; this.guideMood = 'talk';
    this.guide = { x: 230, y: 760, tx: 230, ty: 760, hop: 0 };
    this.statues = [{ x: 105, y: 600, tx: 105, ty: 600, tease: 0 }, { x: 1495, y: 600, tx: 1495, ty: 600, tease: 0 }];
    this.door = 0; this.doorT = 0; this.secret = 0; this.secretT = 0; this.flipAll = 0; this.flipT = 0; this.boxAll = 0; this.boxT = 0;
    this.paradeOn = false; this.paradeT = 0; this.paradeList = []; this.title = null; this.sideW = 0;
    this.chand = [380, 800, 1220].map((x, i) => ({ x, y: 120 + (i % 2) * 14, sw: Math.random() * 6 }));
    this.dust = Array.from({ length: this.lite ? 24 : 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 4 + Math.random() * 10, r: 0.6 + Math.random() * 1.6, p: Math.random() * 6 }));
    this.resize(); this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(canvas.parentElement || canvas);
    this.last = performance.now(); this._raf = requestAnimationFrame((t) => this.loop(t));
    this.onVis = () => { this.last = performance.now(); }; document.addEventListener('visibilitychange', this.onVis);
  }
  destroy() { cancelAnimationFrame(this._raf); this._ro.disconnect(); document.removeEventListener('visibilitychange', this.onVis); }
  resize() {
    const el = this.cv.parentElement || this.cv; const r = el.getBoundingClientRect();
    this.dpr = Math.min(this.lite ? 1.5 : 2, window.devicePixelRatio || 1);
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
    this.cv.style.width = this.w + 'px'; this.cv.style.height = this.h + 'px';
  }
  // chừa chỗ cho bảng bên phải của màn chiếu (px)
  setSide(px) { this.sideW = px || 0; }

  // ---------------- Điều khiển cảnh ----------------
  setPhase(ph, d = {}) {
    this.phase = ph;
    const cam = (x, y, z) => { this.camT = { x, y, z }; };
    this.paradeOn = false;
    switch (ph) {
      case 'lobby': this.lightT = 1; cam(800, 470, 1); this.doorT = 0; this.secretT = 0; this.exhibits.forEach(e => (e.goal = 'shown')); break;
      case 'intro': this.lightT = 1; cam(560, 560, 1.18); this.guide.tx = 330; this.guide.ty = 770; this.doorT = 0; break;
      case 'brief': this.lightT = 0.75; cam(800, 330, 1.25); this.doorT = 1; this.clearRoom(); if (d.finalRoom) this.secretT = 1; break;
      case 'observe': this.lightT = 1; this.doorT = 0; cam(800, 520, 1.04); this.guide.tx = 300; this.guide.ty = 905; this.exhibits.forEach(e => (e.goal = 'shown')); this.sparkleAll(); break;
      case 'dark': this.lightT = 0.06; cam(800, 560, 1.12); this.exhibits.forEach((e, i) => { e.goal = 'ghost'; e.delay = i * 0.08; }); this.shake(6); break;
      case 'task': this.lightT = 0.5; cam(800, 520, 1.02); this.exhibits.forEach(e => (e.goal = 'veil')); break;
      case 'reveal': this.lightT = 1; cam(800, 520, 1.02); this.flipT = 0; this.boxT = 0; this.exhibits.forEach((e, i) => { e.goal = 'shown'; e.delay = i * 0.1; }); this.sparkleAll(); break;
      case 'awaken': this.lightT = 1; this.secretT = 0; this.flipT = 0; this.boxT = 0; cam(800, 560, 1); this.startParade(d.parade || []); break;
      case 'results': case 'ended': this.lightT = 1; cam(800, 500, 1); this.paradeOn = true; break;
    }
  }
  // phòng trưng bày chuẩn (danh sách {text,image}) – đặt lên các bệ
  setRoom(list = [], salt = 0) {
    const n = Math.min(8, list.length); const pos = this.slotPos(n);
    this.exhibits = list.slice(0, n).map((it, i) => ({ it, style: exhibitStyle(it, salt), ...pos[i], a: 0, goal: 'shown', delay: i * 0.12, rot: 0, hop: 0, img: loadImg(it.image), seed: hashSeed(it.text, i) % 1000 }));
  }
  clearRoom() { this.exhibits.forEach(e => (e.goal = 'gone')); setTimeout(() => { if (this.exhibits.every(e => e.goal === 'gone')) this.exhibits = []; }, 900); }
  slotPos(n) {
    const out = [];
    if (n <= 5) { for (let i = 0; i < n; i++) { const k = n === 1 ? 0.5 : i / (n - 1); out.push({ x: lerp(n <= 3 ? 520 : 330, n <= 3 ? 1080 : 1270, k), y: 640 - Math.sin(k * Math.PI) * 30, s: 1 }); } return out; }
    // hai hàng tách hẳn nhau: hàng sau nhỏ hơn (xa hơn), hàng trước lệch nửa khoảng để không che nhau
    const back = Math.floor(n / 2), front = n - back;
    for (let i = 0; i < back; i++) { const k = back === 1 ? 0.5 : i / (back - 1); out.push({ x: lerp(back <= 3 ? 520 : 440, back <= 3 ? 1080 : 1160, k), y: 585, s: 0.74 }); }
    for (let i = 0; i < front; i++) { const k = front === 1 ? 0.5 : i / (front - 1); out.push({ x: lerp(front <= 3 ? 400 : 350, front <= 3 ? 1200 : 1250, k), y: 835, s: 0.95 }); }
    return out;
  }
  setPlayers(list = []) {
    const have = new Map(this.visitors.map(v => [v.id, v]));
    this.visitors = list.slice(0, this.lite ? 16 : 40).map((p, i) => {
      const v = have.get(p.id) || { id: p.id, x: Math.random() < 0.5 ? -40 : W + 40, y: 800 + Math.random() * 70, tx: 0, ty: 0, wait: Math.random() * 3, ph: Math.random() * 6 };
      v.name = p.name; v.img = avatarImage(p.avatar, p.color != null ? undefined : undefined); v.avatar = p.avatar; v.on = p.connected !== false;
      if (!v.tx) { v.tx = 260 + ((i * 137) % 1080); v.ty = 790 + ((i * 53) % 80); }
      return v;
    });
  }
  say(text, ms = 4200, mood = 'talk') { this.bubble = { text: String(text || ''), until: this.t + ms / 1000, at: this.t }; this.guideMood = mood; this.guide.hop = 1; }
  showTitle(big, small, ms = 2600) { this.title = { big, small, at: this.t, until: this.t + ms / 1000 }; }
  shake(a = 8) { if (!this.calm) this.shakeA = Math.max(this.shakeA, a); }
  sparkleAll() { for (const e of this.exhibits) this.burst(e.x, e.y - 110 * e.s, STYLE_COL[e.style], this.lite ? 6 : 12); }
  burst(x, y, col = '#facc15', n = 14, kind = 'spark') {
    if (this.calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 220; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: 0.8 + Math.random() * 0.8, age: 0, col, kind, r: 2 + Math.random() * 3, rot: Math.random() * 6 }); }
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
  }
  confetti(n = 80) { const C = ['#f472b6', '#facc15', '#60a5fa', '#34d399', '#c084fc', '#fb923c']; for (let i = 0; i < (this.calm ? n / 4 : n); i++) this.parts.push({ x: Math.random() * W, y: -20 - Math.random() * 200, vx: (Math.random() - 0.5) * 60, vy: 80 + Math.random() * 120, life: 5, age: 0, col: C[i % C.length], kind: 'conf', r: 4 + Math.random() * 4, rot: Math.random() * 6 }); }
  // hiệu ứng từ máy chủ: học sinh vào phòng, nộp bài…
  fx(ev) {
    if (!ev) return;
    if (ev.type === 'join') { this.burst(80, 820, '#a78bfa', 8); }
    if (ev.type === 'mem') { const e = this.exhibits[(ev.id || 0) % Math.max(1, this.exhibits.length)]; if (e) this.burst(e.x, e.y - 100 * e.s, ev.perfect ? '#facc15' : '#93c5fd', ev.perfect ? 14 : 6); }
    if (ev.type === 'know' && ev.ok) { const e = this.exhibits[((ev.id || 0) + (ev.ti || 0) * 3) % Math.max(1, this.exhibits.length)]; if (e) this.burst(e.x, e.y - 160 * e.s, '#34d399', 6); }
    if (ev.type === 'event') this.event(ev.key);
    if (ev.type === 'finalroom') { this.secretT = 1; this.shake(10); }
  }
  // tình huống bất ngờ (chỉ để vui – không ảnh hưởng bài làm)
  event(key) {
    switch (key) {
      case 'flicker': this.flick = 4.5; break;
      case 'statue': { const [a, b] = this.statues; [a.tx, b.tx] = [b.tx, a.tx]; this.shake(5); setTimeout(() => { const [c, d] = this.statues; [c.tx, d.tx] = [d.tx, c.tx]; }, 4200); break; }
      case 'flip': this.flipT = 1; setTimeout(() => { this.flipT = 0; }, 4500); break;
      case 'boxes': this.boxT = 1; setTimeout(() => { this.boxT = 0; }, 4500); break;
      case 'tease': { const s = this.statues[0]; s.tease = 4; this.say('Ối! Tượng đá vừa lè lưỡi trêu tôi kìa! Hừm, cú này không thèm chấp đâu!', 4200, 'shock'); break; }
    }
  }
  startParade(list) {
    this.paradeOn = true; this.paradeT = 0;
    const src = list.length ? list : this.exhibits.map(e => e.it);
    this.paradeList = src.slice(0, 14).map((it, i) => ({ it, style: exhibitStyle(it, i), img: loadImg(it.image), off: i * 150, ph: Math.random() * 6 }));
    this.exhibits.forEach(e => (e.goal = 'gone'));
    this.confetti(120);
  }

  // ---------------- Vòng lặp vẽ ----------------
  loop(now) {
    this._raf = requestAnimationFrame((t) => this.loop(t));
    if (document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt;
    if (this.lite && (this._skip = !this._skip) && this.phase !== 'awaken') return; // màn học sinh: 30 khung hình/giây cho nhẹ máy
    this.update(this.lite ? dt * 2 : dt); this.draw();
  }
  update(dt) {
    const k = 1 - Math.pow(0.02, dt);
    this.cam.x = lerp(this.cam.x, this.camT.x, k * 0.6); this.cam.y = lerp(this.cam.y, this.camT.y, k * 0.6); this.cam.z = lerp(this.cam.z, this.camT.z, k * 0.6);
    this.shakeA *= Math.pow(0.05, dt);
    let lt = this.lightT; if (this.flick > 0) { this.flick -= dt; lt = Math.min(lt, 0.25 + 0.5 * Math.abs(Math.sin(this.t * 9)) * (Math.random() < 0.85 ? 1 : 0.2)); }
    this.light = lerp(this.light, lt, k * (this.lightT < this.light ? 1.2 : 0.5));
    this.door = lerp(this.door, this.doorT, k * 0.5); this.secret = lerp(this.secret, this.secretT, k * 0.35);
    this.flipAll = lerp(this.flipAll, this.flipT, k * 0.8); this.boxAll = lerp(this.boxAll, this.boxT, k * 0.9);
    for (const e of this.exhibits) {
      if (e.delay > 0) { e.delay -= dt; continue; }
      const goal = { shown: 1, veil: 0.35, ghost: 0, gone: 0 }[e.goal] ?? 1;
      e.a = lerp(e.a, goal, k * (goal < e.a ? 1.4 : 0.8)); e.rot += dt * (this.phase === 'observe' ? 0.9 : 0.35);
    }
    const g = this.guide; g.x = lerp(g.x, g.tx, k * 0.4); g.y = lerp(g.y, g.ty, k * 0.4); g.hop *= Math.pow(0.2, dt);
    for (const s of this.statues) { s.x = lerp(s.x, s.tx, k * 0.25); s.tease = Math.max(0, s.tease - dt); }
    for (const v of this.visitors) {
      if (this.phase === 'lobby' || this.phase === 'intro' || this.phase === 'results') {
        v.wait -= dt; if (v.wait <= 0 && Math.hypot(v.tx - v.x, v.ty - v.y) < 6) { v.wait = 2 + Math.random() * 5; v.tx = 240 + Math.random() * 1120; v.ty = 780 + Math.random() * 90; }
      }
      const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy); const sp = 90 * dt;
      if (d > 1) { v.x += dx / d * Math.min(sp, d); v.y += dy / d * Math.min(sp, d); v.walk = true; } else v.walk = false;
    }
    for (const p of this.parts) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'conf') { p.vx += Math.sin(this.t * 3 + p.rot) * 10 * dt; p.rot += dt * 4; } else { p.vy += 260 * dt; p.vx *= 0.98; } }
    this.parts = this.parts.filter(p => p.age < p.life && p.y < H + 40);
    for (const d of this.dust) { d.y -= d.v * dt; d.x += Math.sin(this.t + d.p) * 6 * dt; if (d.y < -10) { d.y = H + 10; d.x = Math.random() * W; } }
    if (this.paradeOn) { this.paradeT += dt; if (!this.calm && Math.random() < dt * 1.2) this.confetti(10); }
    if (this.bubble && this.t > this.bubble.until) this.bubble = null;
    if (this.title && this.t > this.title.until) this.title = null;
  }
  draw() {
    const c = this.ctx; const vw = this.w - this.sideW;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.fillStyle = '#0c0718'; c.fillRect(0, 0, this.w, this.h);
    // khung nhìn phủ kín (cover), camera điện ảnh
    const base = Math.max(vw / W, this.h / H) * this.cam.z;
    let cx = this.cam.x, cy = this.cam.y;
    const halfW = vw / 2 / base, halfH = this.h / 2 / base;
    cx = Math.max(halfW, Math.min(W - halfW, cx)); cy = Math.max(halfH, Math.min(H - halfH, cy));
    const sx = (Math.random() - 0.5) * this.shakeA, sy = (Math.random() - 0.5) * this.shakeA;
    c.save(); c.translate(vw / 2 + sx, this.h / 2 + sy); c.scale(base, base); c.translate(-cx, -cy);
    this.drawHall(c);
    this.drawStatues(c);
    const items = [...this.exhibits.map(e => ({ y: e.y, f: () => this.drawExhibit(c, e) })), ...this.visitors.map(v => ({ y: v.y, f: () => this.drawVisitor(c, v) })), { y: this.guide.y, f: () => this.drawGuide(c) }];
    items.sort((a, b) => a.y - b.y).forEach(o => o.f());
    if (this.paradeOn) this.drawParade(c);
    this.drawParts(c);
    this.drawDark(c);
    c.restore();
    this.drawBubble(c, base, cx, cy, vw);
    if (this.title) this.drawTitle(c, vw);
  }

  // ---------------- Đại sảnh ----------------
  drawHall(c) {
    const L = this.light; const t = this.t;
    // tường
    let g = c.createLinearGradient(0, 0, 0, FLOOR); g.addColorStop(0, '#2a1650'); g.addColorStop(0.6, '#4a2a7a'); g.addColorStop(1, '#5d3a86');
    c.fillStyle = g; c.fillRect(0, 0, W, FLOOR);
    // vòm trần
    c.fillStyle = '#1c0f38'; c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, 70); for (let i = 8; i >= 0; i--) { const x = i * 200; c.quadraticCurveTo(x + 100, 150, x, 70); } c.closePath(); c.fill();
    c.strokeStyle = 'rgba(250,204,21,.35)'; c.lineWidth = 3; c.beginPath(); for (let i = 0; i < 8; i++) { const x = i * 200; c.moveTo(x, 70); c.quadraticCurveTo(x + 100, 150, x + 200, 70); } c.stroke();
    // các vòm cửa / tranh treo tường
    for (let i = 0; i < 6; i++) {
      const x = 170 + i * 252; if (i === 2 || i === 3) continue;
      c.fillStyle = '#3a2066'; this.arch(c, x - 70, 210, 140, 260); c.fill();
      c.strokeStyle = '#c9a227'; c.lineWidth = 6; this.arch(c, x - 70, 210, 140, 260); c.stroke();
      // tranh mờ trong vòm (hoa văn nguyên bản)
      const hue = (i * 57) % 360; c.fillStyle = `hsla(${hue},55%,${30 + 20 * L}%,.9)`; c.fillRect(x - 46, 270, 92, 120);
      c.fillStyle = `hsla(${(hue + 120) % 360},60%,${45 + 20 * L}%,.85)`; c.beginPath(); c.arc(x, 320, 26, 0, Math.PI * 2); c.fill();
      c.fillStyle = `hsla(${(hue + 200) % 360},50%,${25 + 15 * L}%,.9)`; c.fillRect(x - 46, 355, 92, 35);
      c.strokeStyle = '#d4a017'; c.lineWidth = 7; c.strokeRect(x - 46, 270, 92, 120);
    }
    // cửa phòng cuối cùng ở giữa (cánh cửa lớn mở ra ánh sáng)
    const dx = 800, dw = 300, dy = 180, dh = FLOOR - dy;
    const open = Math.max(this.door * 0.55, this.secret);
    if (open > 0.01) { g = c.createRadialGradient(dx, dy + dh * 0.6, 10, dx, dy + dh * 0.6, 260); g.addColorStop(0, this.secret > 0.3 ? '#fff2b3' : '#e9d5ff'); g.addColorStop(1, 'rgba(250,204,21,0)'); c.fillStyle = g; c.fillRect(dx - dw / 2, dy, dw, dh); }
    c.fillStyle = '#140a28'; c.save(); this.arch(c, dx - dw / 2, dy, dw, dh); c.clip();
    if (open > 0.01) { c.globalAlpha = open; g = c.createLinearGradient(0, dy, 0, FLOOR); g.addColorStop(0, '#fde68a'); g.addColorStop(1, '#f59e0b'); c.fillStyle = g; c.fillRect(dx - dw / 2, dy, dw, dh); c.globalAlpha = 1; for (let i = 0; i < 6; i++) { c.fillStyle = `rgba(255,255,255,${0.12 * open})`; c.beginPath(); c.moveTo(dx, dy + 60); c.lineTo(dx - 200 + i * 80, FLOOR); c.lineTo(dx - 170 + i * 80, FLOOR); c.closePath(); c.fill(); } }
    const leaf = (side) => { const ww = dw / 2 * (1 - open * 0.9); c.save(); c.translate(dx + side * dw / 2, 0); c.scale(side, 1); c.fillStyle = '#6b3a1a'; c.fillRect(-dw / 2, dy, ww, dh); c.strokeStyle = '#3f1f0b'; c.lineWidth = 4; for (let k = 0; k < 3; k++) c.strokeRect(-dw / 2 + 14, dy + 40 + k * 110, ww - 28, 90); c.fillStyle = '#facc15'; c.beginPath(); c.arc(-dw / 2 + ww - 18, dy + dh * 0.55, 7, 0, Math.PI * 2); c.fill(); c.restore(); };
    leaf(-1); leaf(1); c.restore();
    c.strokeStyle = '#d4a017'; c.lineWidth = 10; this.arch(c, dx - dw / 2, dy, dw, dh); c.stroke();
    c.fillStyle = '#d4a017'; c.font = '800 22px "Baloo 2", system-ui'; c.textAlign = 'center'; c.fillText(this.secret > 0.3 ? 'PHÒNG CUỐI CÙNG' : 'BẢO TÀNG BIẾN MẤT', dx, dy - 18);
    // hành lang bí mật hai bên
    for (const side of [0, 1]) {
      const x = side ? W - 60 : 0; c.fillStyle = '#0d0620'; c.fillRect(x, 300, 60, FLOOR - 300);
      g = c.createLinearGradient(x, 0, x + 60, 0); g.addColorStop(side ? 1 : 0, `rgba(167,139,250,${0.25 + 0.15 * Math.sin(t * 2 + side)})`); g.addColorStop(side ? 0 : 1, 'rgba(167,139,250,0)'); c.fillStyle = g; c.fillRect(x, 300, 60, FLOOR - 300);
    }
    // cột đá
    for (const x of [60, 470, 1130, 1540]) {
      g = c.createLinearGradient(x - 34, 0, x + 34, 0); g.addColorStop(0, '#7c6a9c'); g.addColorStop(0.4, '#d6cbe8'); g.addColorStop(1, '#6b5a8a');
      c.fillStyle = g; c.fillRect(x - 30, 120, 60, FLOOR - 120); c.fillStyle = '#c9a227'; c.fillRect(x - 40, 112, 80, 16); c.fillRect(x - 40, FLOOR - 16, 80, 16);
      c.strokeStyle = 'rgba(0,0,0,.15)'; c.lineWidth = 2; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(x + k * 11, 130); c.lineTo(x + k * 11, FLOOR - 18); c.stroke(); }
      // đèn tường
      const fl = 0.7 + 0.3 * Math.sin(t * 7 + x);
      g = c.createRadialGradient(x, 230, 2, x, 230, 70); g.addColorStop(0, `rgba(255,220,140,${0.6 * L * fl})`); g.addColorStop(1, 'rgba(255,200,100,0)'); c.fillStyle = g; c.fillRect(x - 70, 160, 140, 140);
      c.fillStyle = '#facc15'; c.beginPath(); c.ellipse(x, 230, 6, 10 * fl, 0, 0, Math.PI * 2); c.fill();
    }
    // sàn: gạch bàn cờ phối cảnh + thảm đỏ
    g = c.createLinearGradient(0, FLOOR, 0, H); g.addColorStop(0, '#3b2a55'); g.addColorStop(1, '#22163a'); c.fillStyle = g; c.fillRect(0, FLOOR, W, H - FLOOR);
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 2;
    for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(800 + i * 60, FLOOR); c.lineTo(800 + i * 200, H); c.stroke(); }
    for (let j = 0; j < 7; j++) { const y = FLOOR + Math.pow(j / 7, 1.6) * (H - FLOOR); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.fillStyle = '#9f1239'; c.beginPath(); c.moveTo(740, FLOOR); c.lineTo(860, FLOOR); c.lineTo(1000, H); c.lineTo(600, H); c.closePath(); c.fill();
    c.strokeStyle = '#facc15'; c.lineWidth = 4; c.beginPath(); c.moveTo(750, FLOOR); c.lineTo(615, H); c.moveTo(850, FLOOR); c.lineTo(985, H); c.stroke();
    // đèn chùm phép thuật
    for (const ch of this.chand) {
      const sw = Math.sin(t * 0.8 + ch.sw) * 4; const x = ch.x + sw, y = ch.y;
      c.strokeStyle = '#a16207'; c.lineWidth = 2; c.beginPath(); c.moveTo(ch.x, 0); c.lineTo(x, y - 30); c.stroke();
      g = c.createRadialGradient(x, y, 4, x, y, 220); g.addColorStop(0, `rgba(255,236,170,${0.55 * L})`); g.addColorStop(0.4, `rgba(216,180,254,${0.18 * L})`); g.addColorStop(1, 'rgba(216,180,254,0)');
      c.fillStyle = g; c.fillRect(x - 220, y - 220, 440, 440);
      c.fillStyle = '#d4a017'; c.beginPath(); c.ellipse(x, y, 56, 12, 0, 0, Math.PI * 2); c.fill();
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + t * 0.4; const px = x + Math.cos(a) * 50, py = y + Math.sin(a) * 9; c.fillStyle = `hsla(${(k * 50 + t * 40) % 360},90%,${60 + 20 * L}%,${0.5 + 0.5 * L})`; c.beginPath(); c.arc(px, py - 8, 5, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = '#fef3c7'; c.beginPath(); c.moveTo(x - 10, y + 10); c.lineTo(x + 10, y + 10); c.lineTo(x, y + 36); c.closePath(); c.fill();
    }
    // bụi phép thuật lơ lửng
    for (const d of this.dust) { c.fillStyle = `rgba(255,240,200,${(0.25 + 0.35 * Math.sin(t * 2 + d.p)) * (0.4 + L * 0.6)})`; c.beginPath(); c.arc(d.x, d.y, d.r, 0, Math.PI * 2); c.fill(); }
  }
  arch(c, x, y, w, h) { const r = w / 2; c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + r); c.arc(x + r, y + r, r, Math.PI, 0); c.lineTo(x + w, y + h); c.closePath(); }

  drawStatues(c) {
    this.statues.forEach((s, i) => {
      const img = statueImage(s.tease > 0); const w = 120, h = 156; const wob = s.tease > 0 ? Math.sin(this.t * 18) * 3 : 0;
      c.save(); c.translate(s.x + wob, s.y); if (i === 1) c.scale(-1, 1);
      c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 4, 54, 10, 0, 0, Math.PI * 2); c.fill();
      if (img.complete && img.naturalWidth) c.drawImage(img, -w / 2, -h, w, h);
      c.restore();
    });
  }

  // ---------------- Hiện vật ----------------
  drawExhibit(c, e) {
    const s = e.s; const x = e.x, y = e.y;
    // bệ trưng bày
    c.save(); c.translate(x, y); c.scale(s, s);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(0, 6, 90, 16, 0, 0, Math.PI * 2); c.fill();
    let g = c.createLinearGradient(-70, 0, 70, 0); g.addColorStop(0, '#5b4a7a'); g.addColorStop(0.5, '#e7def5'); g.addColorStop(1, '#4c3d6a');
    c.fillStyle = g; c.fillRect(-62, -70, 124, 70); c.fillStyle = '#d4a017'; c.fillRect(-72, -82, 144, 14); c.fillRect(-70, -6, 140, 10);
    c.fillStyle = '#3b2a55'; c.fillRect(-38, -52, 76, 26); c.fillStyle = '#facc15'; c.font = '800 16px system-ui'; c.textAlign = 'center'; c.fillText(String(this.exhibits.indexOf(e) + 1), 0, -33);
    // vầng sáng
    const glow = e.a * (0.55 + 0.25 * Math.sin(this.t * 2 + e.seed));
    if (glow > 0.02) { g = c.createRadialGradient(0, -170, 10, 0, -170, 140); g.addColorStop(0, hexA(STYLE_COL[e.style], 0.55 * glow)); g.addColorStop(1, hexA(STYLE_COL[e.style], 0)); c.fillStyle = g; c.fillRect(-150, -320, 300, 300); }
    // chùm đèn chiếu từ trên xuống
    if (this.light > 0.3 && e.a > 0.1) { c.fillStyle = `rgba(255,248,220,${0.08 * e.a * this.light})`; c.beginPath(); c.moveTo(-20, -420); c.lineTo(20, -420); c.lineTo(90, -80); c.lineTo(-90, -80); c.closePath(); c.fill(); }
    c.restore();
    const box = this.boxAll > 0.5 || e.goal === 'veil';
    const a = e.a; if (a < 0.02) { if (e.goal === 'veil' || this.phase === 'task') this.drawVeil(c, e); return; }
    c.save(); c.translate(x, y - 82 * s - 92 * s - Math.sin(this.t * 1.6 + e.seed) * 5 * s); c.scale(s, s); c.globalAlpha = Math.min(1, a);
    const flip = this.flipAll * (e.style === 'frame' || e.seed % 2 ? 1 : 0.6);
    if (flip > 0.01) c.rotate(Math.PI * ease(flip));
    if (box && this.boxAll > 0.5) this.drawBoxShape(c);
    else if (e.goal === 'veil') { this.drawStyleShell(c, e, true); }
    else { this.drawStyleShell(c, e, false); }
    c.restore();
    if (e.goal === 'veil') this.drawVeil(c, e);
  }
  // khung trưng bày theo kiểu + nội dung kiến thức
  drawStyleShell(c, e, veiled) {
    const st = e.style; const w = 150, h = 150; const turn = Math.sin(e.rot) * 0.12;
    c.save();
    if (st === 'orb') {
      let g = c.createRadialGradient(-20, -30, 10, 0, 0, 92); g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.4, 'rgba(196,181,253,.55)'); g.addColorStop(1, 'rgba(91,33,182,.7)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 88, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#c4b5fd'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#d4a017'; c.fillRect(-40, 80, 80, 14);
      if (!veiled) this.content(c, e, 120, 92, '#1e1b4b', 'rgba(255,255,255,.75)');
    } else if (st === 'vase') {
      c.fillStyle = '#c2410c'; c.beginPath(); c.moveTo(-36, -92); c.lineTo(36, -92); c.quadraticCurveTo(30, -70, 70, -30); c.quadraticCurveTo(96, 30, 48, 90); c.lineTo(-48, 90); c.quadraticCurveTo(-96, 30, -70, -30); c.quadraticCurveTo(-30, -70, -36, -92); c.closePath(); c.fill();
      c.strokeStyle = '#7c2d12'; c.lineWidth = 3; c.stroke(); c.strokeStyle = '#fde68a'; c.lineWidth = 4; c.beginPath(); c.moveTo(-80, 0); c.quadraticCurveTo(0, 18, 80, 0); c.stroke(); c.beginPath(); c.moveTo(-60, 70); c.quadraticCurveTo(0, 82, 60, 70); c.stroke();
      if (!veiled) this.content(c, e, 112, 84, '#431407', 'rgba(255,247,237,.92)');
    } else if (st === 'scroll') {
      c.fillStyle = '#fef3c7'; c.fillRect(-w / 2 - 6, -h / 2, w + 12, h); c.fillStyle = '#b45309';
      c.beginPath(); c.ellipse(0, -h / 2, w / 2 + 14, 9, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(0, h / 2, w / 2 + 14, 9, 0, 0, Math.PI * 2); c.fill();
      if (!veiled) this.content(c, e, w - 8, h - 22, '#422006', null, true);
    } else if (st === 'tablet') {
      let g = c.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, '#94a3b8'); g.addColorStop(0.5, '#e2e8f0'); g.addColorStop(1, '#64748b');
      c.fillStyle = g; c.beginPath(); c.moveTo(-w / 2, h / 2); c.lineTo(-w / 2, -h / 2 + 34); c.quadraticCurveTo(0, -h / 2 - 30, w / 2, -h / 2 + 34); c.lineTo(w / 2, h / 2); c.closePath(); c.fill(); c.strokeStyle = '#475569'; c.lineWidth = 3; c.stroke();
      if (!veiled) this.content(c, e, w - 20, h - 40, '#0f172a', null);
    } else if (st === 'frame') {
      c.rotate(turn * 0.2);
      c.fillStyle = '#a16207'; c.fillRect(-w / 2 - 14, -h / 2 - 14, w + 28, h + 28); c.fillStyle = '#facc15'; c.fillRect(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16);
      c.fillStyle = '#fffbeb'; c.fillRect(-w / 2, -h / 2, w, h);
      if (!veiled) this.content(c, e, w - 10, h - 10, '#1c1917', null);
    } else {
      // tủ kính: hộp kính phản chiếu, xoay nhẹ
      const sk = turn * 40;
      c.fillStyle = 'rgba(186,230,253,.18)'; c.strokeStyle = 'rgba(224,242,254,.85)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(-w / 2, -h / 2); c.lineTo(w / 2, -h / 2); c.lineTo(w / 2 + 14 + sk * 0.2, -h / 2 - 16); c.lineTo(-w / 2 + 14 + sk * 0.2, -h / 2 - 16); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.fillRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20);
      if (!veiled) this.content(c, e, w - 26, h - 26, '#0c4a6e', null);
      c.fillStyle = 'rgba(186,230,253,.22)'; c.fillRect(-w / 2, -h / 2, w, h); c.strokeRect(-w / 2, -h / 2, w, h);
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(-w / 2 + 12 + sk, -h / 2); c.lineTo(-w / 2 + 40 + sk, -h / 2); c.lineTo(-w / 2 + 4 + sk, h / 2); c.lineTo(-w / 2 - 24 + sk, h / 2); c.closePath(); c.fill();
    }
    c.restore();
  }
  content(c, e, w, h, col, bg, mono) {
    const it = e.it;
    if (bg) { c.fillStyle = bg; roundRect(c, -w / 2, -h / 2, w, h, 12); c.fill(); }
    const img = e.img;
    let th = h;
    if (img && img.complete && img.naturalWidth) {
      const ih = it.text ? h * 0.62 : h; const k = Math.min(w / img.naturalWidth, ih / img.naturalHeight);
      const iw = img.naturalWidth * k, ihh = img.naturalHeight * k; c.drawImage(img, -iw / 2, -h / 2 + (ih - ihh) / 2, iw, ihh); th = h - ih;
      if (!it.text) return;
      c.save(); c.translate(0, h / 2 - th / 2); this.textBox(c, it.text, w, th, col, mono); c.restore(); return;
    }
    this.textBox(c, it.text, w, th, col, mono || /```/.test(it.text));
  }
  textBox(c, text, w, h, col, mono) {
    const raw = plain(text); const isCode = /```/.test(text);
    const txt = isCode ? String(text).replace(/```\w*\n?/g, '').trim() : raw;
    let size = 30; let lines;
    for (; size >= 11; size -= 2) {
      c.font = `${isCode ? '600' : '800'} ${size}px ${isCode ? 'ui-monospace, monospace' : '"Baloo 2", system-ui'}`;
      lines = wrap(c, txt, w, isCode); if (lines.length * size * 1.15 <= h) break;
    }
    const maxL = Math.max(1, Math.floor(h / (size * 1.15))); if (lines.length > maxL) { lines = lines.slice(0, maxL); lines[maxL - 1] += '…'; }
    c.fillStyle = col; c.textAlign = isCode ? 'left' : 'center'; c.textBaseline = 'middle';
    const lh = size * 1.15; const y0 = -((lines.length - 1) * lh) / 2;
    const xl = isCode ? -w / 2 + 4 : 0;
    lines.forEach((l, i) => c.fillText(l, xl, y0 + i * lh));
    c.textBaseline = 'alphabetic';
  }
  drawBoxShape(c) {
    const w = 140; c.fillStyle = '#6d28d9'; roundRect(c, -w / 2, -w / 2 + 20, w, w - 20, 10); c.fill(); c.fillStyle = '#8b5cf6'; roundRect(c, -w / 2 - 8, -w / 2, w + 16, 30, 8); c.fill();
    c.fillStyle = '#facc15'; c.fillRect(-10, -w / 2, 20, w); c.fillStyle = '#fff'; c.font = '900 56px "Baloo 2", system-ui'; c.textAlign = 'center'; c.fillText('?', 0, 34);
  }
  // màn chiếu khi học sinh đang làm: tấm vải bí ẩn che bệ, dấu chấm hỏi lơ lửng
  drawVeil(c, e) {
    const s = e.s; c.save(); c.translate(e.x, e.y - 170 * s); c.scale(s, s);
    const wv = Math.sin(this.t * 2 + e.seed) * 4;
    c.fillStyle = 'rgba(76,29,149,.82)'; c.beginPath(); c.moveTo(-80, 86); c.quadraticCurveTo(-90 + wv, -10, -50, -80); c.quadraticCurveTo(0, -110, 50, -80); c.quadraticCurveTo(90 - wv, -10, 80, 86); c.closePath(); c.fill();
    c.strokeStyle = '#facc15'; c.lineWidth = 3; c.stroke();
    c.fillStyle = `rgba(250,204,21,${0.6 + 0.4 * Math.sin(this.t * 3 + e.seed)})`; c.font = '900 64px "Baloo 2", system-ui'; c.textAlign = 'center'; c.fillText('?', 0, 22 + Math.sin(this.t * 2 + e.seed) * 6);
    c.restore();
  }

  // ---------------- Nhân vật ----------------
  drawGuide(c) {
    const g = this.guide; const img = guideImage(this.bubble ? (this.guideMood === 'talk' && Math.sin(this.t * 14) > 0.3 ? 'happy' : this.guideMood) : 'talk');
    const bob = Math.sin(this.t * 3) * 6 - g.hop * 30 * Math.abs(Math.sin(this.t * 10)); const w = 150, h = 180;
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(g.x, g.y, 50, 10, 0, 0, Math.PI * 2); c.fill();
    if (img.complete && img.naturalWidth) c.drawImage(img, g.x - w / 2, g.y - h + bob, w, h);
    // ánh đèn lồng trong bóng tối
    if (this.light < 0.6) { const gg = c.createRadialGradient(g.x + 60, g.y - 50, 4, g.x + 60, g.y - 50, 170); gg.addColorStop(0, 'rgba(255,236,150,.35)'); gg.addColorStop(1, 'rgba(255,236,150,0)'); c.fillStyle = gg; c.fillRect(g.x - 120, g.y - 230, 360, 360); }
  }
  drawVisitor(c, v) {
    const img = v.img; const s = 0.55 + (v.y - 760) / 600; const w = 92 * s, h = 96 * s; const bob = v.walk ? Math.abs(Math.sin(this.t * 9 + v.ph)) * 6 : Math.sin(this.t * 2 + v.ph) * 1.5;
    c.globalAlpha = v.on ? 1 : 0.45;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(v.x, v.y, 26 * s, 6 * s, 0, 0, Math.PI * 2); c.fill();
    if (img && img.complete && img.naturalWidth) c.drawImage(img, v.x - w / 2, v.y - h - bob, w, h);
    if (!this.lite && this.phase === 'lobby') { c.font = '700 13px system-ui'; c.textAlign = 'center'; c.fillStyle = 'rgba(15,10,30,.6)'; const tw = Math.min(110, c.measureText(v.name).width + 10); roundRect(c, v.x - tw / 2, v.y + 4, tw, 18, 9); c.fill(); c.fillStyle = '#fff'; c.fillText(String(v.name).slice(0, 14), v.x, v.y + 17); }
    c.globalAlpha = 1;
  }
  // cuộc diễu hành: hiện vật mọc chân, có mắt, bước ra khỏi tủ, nhún nhảy qua đại sảnh
  drawParade(c) {
    const n = this.paradeList.length; if (!n) return;
    const span = Math.max(W + 300, n * 150 + 300); const speed = 120;
    this.paradeList.forEach((p, i) => {
      const x = ((this.paradeT * speed + i * 150) % span) - 150; const lane = i % 2; const y = 700 + lane * 90;
      const hop = Math.abs(Math.sin(this.paradeT * 6 + p.ph)) * 26; const s = 0.55 + lane * 0.1;
      c.save(); c.translate(x, y - hop); c.scale(s, s);
      // chân
      const sw = Math.sin(this.paradeT * 12 + p.ph) * 14; c.strokeStyle = '#1f1530'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-26, 70); c.lineTo(-26 + sw, 118); c.moveTo(26, 70); c.lineTo(26 - sw, 118); c.stroke();
      c.fillStyle = '#1f1530'; c.beginPath(); c.ellipse(-26 + sw + 6, 120, 12, 6, 0, 0, Math.PI * 2); c.ellipse(26 - sw + 6, 120, 12, 6, 0, 0, Math.PI * 2); c.fill();
      // tay vẫy
      const wv = Math.sin(this.paradeT * 8 + p.ph) * 0.6; c.beginPath(); c.moveTo(-74, 0); c.lineTo(-110, -30 + wv * 40); c.moveTo(74, 0); c.lineTo(110, -30 - wv * 40); c.stroke();
      c.rotate(Math.sin(this.paradeT * 6 + p.ph) * 0.08);
      this.drawStyleShell(c, { ...p, rot: this.paradeT, seed: i }, false);
      // mắt to tròn ngộ nghĩnh
      for (const ex of [-28, 28]) { c.fillStyle = '#fff'; c.beginPath(); c.arc(ex, -102, 16, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#1f1530'; c.lineWidth = 3; c.stroke(); c.fillStyle = '#1f1530'; c.beginPath(); c.arc(ex + 4, -100, 7, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = '#1f1530'; c.lineWidth = 4; c.beginPath(); c.arc(0, -80, 12, 0.2, Math.PI - 0.2); c.stroke();
      c.restore();
    });
  }
  drawParts(c) {
    for (const p of this.parts) {
      const a = 1 - p.age / p.life; c.globalAlpha = Math.max(0, a);
      if (p.kind === 'conf') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.col; c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); c.restore(); }
      else { c.fillStyle = p.col; c.beginPath(); const r = p.r * (0.6 + a); c.moveTo(p.x, p.y - r * 2); c.lineTo(p.x + r * 0.6, p.y - r * 0.6); c.lineTo(p.x + r * 2, p.y); c.lineTo(p.x + r * 0.6, p.y + r * 0.6); c.lineTo(p.x, p.y + r * 2); c.lineTo(p.x - r * 0.6, p.y + r * 0.6); c.lineTo(p.x - r * 2, p.y); c.lineTo(p.x - r * 0.6, p.y - r * 0.6); c.closePath(); c.fill(); }
    }
    c.globalAlpha = 1;
  }
  // bóng tối khi tắt đèn – chừa vùng sáng quanh đèn lồng của cú
  drawDark(c) {
    const d = 1 - this.light; if (d < 0.02) return;
    c.fillStyle = `rgba(6,3,16,${Math.min(0.92, d * 0.95)})`; c.fillRect(-200, -200, W + 400, H + 400);
    if (d > 0.4) {
      c.globalCompositeOperation = 'lighter';
      const g0 = this.guide; let g = c.createRadialGradient(g0.x + 60, g0.y - 60, 5, g0.x + 60, g0.y - 60, 180); g.addColorStop(0, `rgba(255,220,120,${0.32 * d})`); g.addColorStop(1, 'rgba(255,220,120,0)'); c.fillStyle = g; c.fillRect(g0.x - 140, g0.y - 260, 400, 400);
      for (const e of this.exhibits) { const tw = 0.5 + 0.5 * Math.sin(this.t * 4 + e.seed); c.fillStyle = `rgba(167,139,250,${0.18 * d * tw})`; c.beginPath(); c.arc(e.x, e.y - 170 * e.s, 30 * e.s, 0, Math.PI * 2); c.fill(); }
      c.globalCompositeOperation = 'source-over';
    }
  }
  drawBubble(c, base, cx, cy, vw) {
    const b = this.bubble; if (!b) return;
    const g = this.guide; const gx = (g.x - cx) * base + vw / 2, gy = (g.y - 190 - cy) * base + this.h / 2;
    const maxW = Math.min(520, vw * 0.6); const fs = Math.max(14, Math.min(22, vw / 60));
    c.font = `700 ${fs}px "Baloo 2", system-ui`; const lines = wrap(c, b.text, maxW - 28).slice(0, 4);
    const bw = Math.min(maxW, Math.max(...lines.map(l => c.measureText(l).width)) + 32), bh = lines.length * fs * 1.25 + 22;
    let bx = Math.max(10, Math.min(vw - bw - 10, gx - 40)), by = Math.max(70, gy - bh - 10);
    const k = ease((this.t - b.at) * 5);
    c.save(); c.globalAlpha = k; c.translate(bx + bw / 2, by + bh); c.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k); c.translate(-(bx + bw / 2), -(by + bh));
    c.fillStyle = 'rgba(255,251,235,.97)'; c.strokeStyle = '#a16207'; c.lineWidth = 3; roundRect(c, bx, by, bw, bh, 16); c.fill(); c.stroke();
    c.beginPath(); const tx = Math.max(bx + 20, Math.min(bx + bw - 20, gx)); c.moveTo(tx - 12, by + bh - 1); c.lineTo(tx, by + bh + 18); c.lineTo(tx + 12, by + bh - 1); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#3b0764'; c.textAlign = 'left'; lines.forEach((l, i) => c.fillText(l, bx + 16, by + 14 + fs + i * fs * 1.25 - fs * 0.2));
    c.restore();
  }
  drawTitle(c, vw) {
    const t = this.title; const k = ease((this.t - t.at) * 3) * ease((t.until - this.t) * 3);
    c.save(); c.globalAlpha = k; c.textAlign = 'center';
    const fs = Math.min(84, vw / 11); c.font = `900 ${fs}px "Baloo 2", system-ui`;
    c.lineWidth = fs / 7; c.strokeStyle = '#3b0764'; c.fillStyle = '#fde68a';
    const y = this.h * 0.34 - (1 - k) * 30; c.strokeText(t.big, vw / 2, y); c.fillText(t.big, vw / 2, y);
    if (t.small) { c.font = `700 ${fs * 0.36}px "Baloo 2", system-ui`; c.lineWidth = 6; c.strokeText(t.small, vw / 2, y + fs * 0.62); c.fillStyle = '#fff'; c.fillText(t.small, vw / 2, y + fs * 0.62); }
    c.restore();
  }
}
function hexA(hex, a) { const n = parseInt((hex || '#ffffff').slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function wrap(c, text, maxW, keepLines) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    if (keepLines) { let l = para; while (c.measureText(l).width > maxW && l.length > 1) { let k = l.length; while (k > 1 && c.measureText(l.slice(0, k)).width > maxW) k--; out.push(l.slice(0, k)); l = l.slice(k); } out.push(l); continue; }
    const words = para.split(/\s+/).filter(Boolean); let line = '';
    for (const w of words) { const tryL = line ? line + ' ' + w : w; if (c.measureText(tryL).width <= maxW || !line) line = tryL; else { out.push(line); line = w; } }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}
export { shade };
