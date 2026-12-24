// Kiểm thử tải: 1 giáo viên + N học sinh mô phỏng chơi trọn Bảo Tàng Biến Mất qua HTTP và Socket.IO thật.
// Mỗi học sinh mô phỏng tự quan sát phòng trưng bày của mình, khôi phục bảo tàng (nhớ đúng / sai tùy “trí nhớ”), trả lời các
// nhiệm vụ kiến thức, một số bạn rớt mạng và kết nối lại. Kiểm tra: không lộ bố cục gốc / lời giải trước khi nộp, bật đèn xem lại
// sau mỗi phòng, kết quả cá nhân, danh hiệu, độ trễ. Chỉ dùng cho kiểm thử – các phòng chơi thực tế không bao giờ có học sinh ảo.
// Cách dùng: node tests/load-test.js [URL] [số học sinh]   (mặc định http://localhost:3000, 45)
// Biến môi trường: ROUNDS=3 OBS_SEC=8 ANS_SEC=40 MEMORY=0.75 SMART=0.7
'use strict';
const { io } = require('socket.io-client');

const BASE = process.argv[2] || process.env.TEST_URL || 'http://localhost:3000';
const N = +(process.argv[3] || process.env.PLAYERS || 45);
const ROUNDS = +(process.env.ROUNDS || 3), OBS_SEC = +(process.env.OBS_SEC || 8), ANS_SEC = +(process.env.ANS_SEC || 40);
const MEMORY = +(process.env.MEMORY || 0.75), SMART = +(process.env.SMART || 0.7);
const AGENT = process.env.HTTPS_AGENT ? require(process.env.HTTPS_AGENT) : null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ik = (it) => `${it.text}|${it.image || ''}`;
const lat = { act: [], join: [] };
const stats = { mem: 0, memHits: 0, memTotal: 0, know: 0, knowFull: 0, errors: [], reconnects: 0, phases: {}, finals: 0, reveals: 0, actErr: {}, leakChecks: 0, events: 0 };
let G = null; let SOLVE = null;
let cookie = '';
async function http(path, opts = {}) {
  const r = await fetch(BASE + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.arrayBuffer();
  if (!r.ok) throw new Error(`${path}: ${data.error || r.status}`);
  return { status: r.status, data };
}
const sock = (extra = {}) => io(BASE, { transports: ['websocket'], forceNew: true, ...(AGENT ? { agent: AGENT } : {}), ...extra });
const emit = (s, ev, d) => new Promise(res => { const t = setTimeout(() => res({ error: 'timeout' }), 15000); s.emit(ev, d, (r) => { clearTimeout(t); res(r || {}); }); });
const errOf = (k, r) => { if (r && r.error) { const key = `${k}: ${r.error}`; stats.actErr[key] = (stats.actErr[key] || 0) + 1; } };

// đáp án kiến thức theo thứ tự hiển thị của từng học sinh (tra theo nội dung bằng cùng mô-đun với máy chủ – chỉ trong kiểm thử)
function solver(questions) {
  const exs = questions.map(q => (G.exhibitIssue(q) ? null : G.toExhibit(q))).filter(Boolean);
  return (t) => {
    const e = exs.find(e => e.prompt === t.prompt && e.items.length === t.items.length && e.items.every(it => t.items.some(x => ik(x) === ik(it))));
    if (!e) return undefined;
    const disp = (o) => t.items.findIndex(x => ik(x) === ik(e.items[o]));
    const orig = (x) => e.items.findIndex(it => ik(it) === ik(x));
    switch (e.mode) {
      case 'pick': return e.ans.map(disp);
      case 'tf': return e.ans;
      case 'tfmulti': return t.items.map(x => e.ans[orig(x)]);
      case 'match': case 'classify': return t.items.map(x => t.labels.indexOf(e.labels[e.ans[orig(x)]]));
      case 'order': return e.items.map((_, pos) => disp(pos));
      case 'fill': return e.ans.map(acc => disp(acc[0]));
      case 'short': return e.ans[0];
    }
  };
}
const wrongOf = (t, right) => {
  switch (t.mode) {
    case 'pick': return [t.items.findIndex((_, i) => !right.includes(i))];
    case 'tf': return 1 - right;
    case 'tfmulti': return right.map(v => 1 - v);
    case 'match': case 'classify': return right.map(v => (v + 1) % t.labels.length);
    case 'order': return right.slice().reverse();
    case 'fill': return right.map(v => (v + 1) % t.items.length);
    case 'short': return 'không nhớ';
  }
};

class Bot {
  constructor(i, code) { this.i = i; this.code = code; this.s = null; this.key = null; this.self = null; this.phase = null; this.final = null; this.working = false; this.seen = {}; }
  attach() {
    this.s = sock();
    this.s.on('self', d => { this.self = d; this.check(d); this.kick(); });
    this.s.on('phase', d => { this.phase = d; if (this.i === 0) stats.phases[d.phase] = (stats.phases[d.phase] || 0) + 1; if (d.host || d.observe?.room || d.reveal?.room) stats.errors.push('học sinh nhận được dữ liệu của màn trình chiếu'); this.kick(); });
    this.s.on('reveal', d => { stats.reveals++; if (!d.mem && !d.none) stats.errors.push('bật đèn xem lại thiếu kết quả ghi nhớ'); });
    this.s.on('notice', d => { if (d.kind === 'event' && this.i === 0) stats.events++; });
    this.s.on('final', d => { this.final = d; stats.finals++; if (d.memScore + d.knowScore !== d.score) stats.errors.push('tổng điểm ≠ ghi nhớ + kiến thức'); });
    this.s.on('kicked', d => stats.errors.push('bị mời ra: ' + d.reason));
  }
  // chưa nộp thì không được biết bố cục gốc hay lời giải
  check(d) {
    const st = d.station; if (!st) return;
    if (st.phase === 'observe' && st.slots) this.seen[st.round] = st.slots.map(ik);
    if ((st.phase === 'brief' || st.phase === 'dark') && (st.slots || st.mem)) stats.errors.push('lộ hiện vật lúc ' + st.phase);
    if (st.phase === 'task' && st.mem) {
      stats.leakChecks++;
      if (st.mem.original) stats.errors.push('lộ bố cục gốc khi đang làm');
      if (!st.mem.done && st.mem.result) stats.errors.push('lộ lời giải ghi nhớ trước khi nộp');
      for (const t of st.tasks || []) if (!t.done && (t.solution || t.answerText || t.explanation)) stats.errors.push('lộ đáp án kiến thức trước khi nộp');
    }
  }
  async join(name) {
    this.attach(); const t0 = Date.now();
    const r = await emit(this.s, 'player:join', { code: this.code, name, look: { avatar: pick(G.AVATAR_KEYS), color: this.i % 8 } });
    lat.join.push(Date.now() - t0);
    if (r.error) throw new Error('join: ' + r.error);
    this.key = r.key;
  }
  kick() {
    const st = this.self?.station; if (!st || st.phase !== 'task' || st.closed || this.phase?.phase !== 'task' || this.phase?.paused || this.working) return;
    this.working = true; this.work(st.round).finally(() => { this.working = false; });
  }
  // nhớ lại theo những gì CHÍNH mình đã quan sát; quên ngẫu nhiên theo MEMORY
  memAnswer() {
    const st = this.self.station; const m = st.mem; const seen = this.seen[st.round] || [];
    const forget = () => Math.random() > MEMORY;
    if (m.mode === 'restore') {
      const empty = m.slots.map((x, i) => (x.empty ? i : -1)).filter(i => i >= 0);
      const place = {}; m.tray.forEach((t, j) => { const right = seen.findIndex((k, i) => k === ik(t) && empty.includes(i)); place[t.id] = forget() || right < 0 ? empty[(j + 1) % empty.length] : right; });
      return { place };
    }
    if (m.mode === 'change') { const ch = m.slots.map((x, i) => (ik(x) !== seen[i] ? i : -1)).filter(i => i >= 0); return { slots: ch.map(i => (forget() ? (i + 1) % m.slots.length : i)).filter((v, k, a) => a.indexOf(v) === k).slice(0, m.k) }; }
    const fill = {}; m.slots.forEach((x, i) => { if (!x.box) return; const good = m.tray.find(t => ik(t) === seen[i]); const t = forget() ? pick(m.tray) : good; if (t) fill[i] = t.id; });
    return { fill };
  }
  async work(round) {
    const cur = () => { const st = this.self?.station; return st && st.round === round && st.phase === 'task' && this.phase?.phase === 'task' ? st : null; };
    let st = cur(); if (!st) return;
    if (!st.mem.done) {
      await sleep(2500 + Math.random() * 6000); // kéo thả hiện vật
      st = cur(); if (!st || st.mem.done) return;
      const answer = this.memAnswer();
      const t0 = Date.now(); const r = await emit(this.s, 'player:mem', { round, answer }); lat.act.push(Date.now() - t0);
      if (r.error) { errOf('mem', r); return; }
      stats.mem++; stats.memHits += r.hits; stats.memTotal += r.total;
      if (!r.solution) stats.errors.push('nộp ghi nhớ xong nhưng không có lời giải');
      if (Math.random() < 0.04) { await this.reconnect(); return; }
    }
    for (;;) {
      st = cur(); if (!st) return;
      const t = (st.tasks || []).find(x => !x.done); if (!t) return;
      const right = SOLVE(t);
      if (right === undefined) { stats.errors.push('không tra được câu hỏi: ' + String(t.prompt).slice(0, 40)); return; }
      const smart = Math.random() < SMART; const answer = smart ? right : wrongOf(t, right);
      await sleep(1800 + Math.random() * 4000); // đọc câu hỏi
      if (!cur()) return;
      const t0 = Date.now(); const r = await emit(this.s, 'player:know', { round, ti: t.ti, answer }); lat.act.push(Date.now() - t0);
      if (r.error) { errOf('know', r); if (/rồi/.test(r.error)) t.done = true; await sleep(400); continue; }
      stats.know++; if (r.correct) stats.knowFull++;
      if (smart && !r.correct) stats.errors.push(`chấm sai (${t.mode}): ` + String(t.prompt).slice(0, 40));
      if (!r.solution || r.answerText === undefined) stats.errors.push('trả lời xong nhưng không có lời giải');
      t.done = true;
      if (Math.random() < 0.02) { await this.reconnect(); return; }
    }
  }
  async reconnect() {
    this.s.disconnect(); await sleep(800 + Math.random() * 1500); this.attach();
    const rj = await emit(this.s, 'player:join', { code: this.code, key: this.key }); if (rj.error) stats.errors.push('kết nối lại thất bại: ' + rj.error); else stats.reconnects++;
  }
}
const BOTS = [];

const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
async function main() {
  G = await import('../public/js/shared/gallery.mjs');
  console.log(`Kiểm thử tải ${BASE} với ${N} học sinh, ${ROUNDS} phòng (quan sát ${OBS_SEC}s, trả lời ${ANS_SEC}s)`);
  const email = `tai${Date.now()}@kiemthu.vn`;
  await http('/api/auth/register', { method: 'POST', body: { email, name: 'Giáo viên kiểm thử', password: 'kiemthu123' } });
  const sets = (await http('/api/sets')).data; const set = sets.find(s => /Tin học/.test(s.title)) || sets[0];
  const qs = (await http(`/api/sets/${set.id}`)).data.questions;
  SOLVE = solver(qs);
  const room = (await http('/api/rooms', { method: 'POST', body: { setId: set.id, settings: { rounds: ROUNDS, observeSec: OBS_SEC, answerSec: ANS_SEC, className: 'Tải' } } })).data;
  const info = (await http(`/api/rooms/${room.code}/info`)).data;
  console.log('Phòng', room.code, '–', set.title, '–', info.url);
  const host = sock({ extraHeaders: { cookie } }); let hst = null, hph = null; let fx = 0;
  host.on('state', s => { hst = s; });
  host.on('phase', p => { hph = p; hph._t = Date.now(); });
  host.on('fx', () => fx++);
  await new Promise(r => host.on('connect', r)); const hj = await emit(host, 'host:join', room.code); if (hj.error) throw new Error(hj.error);
  const t0 = Date.now();
  await Promise.all([...Array(N)].map(async (_, i) => { await sleep(Math.random() * 4000); const b = new Bot(i, room.code); BOTS.push(b); try { await b.join('HS ' + (i + 1)); } catch (e) { stats.errors.push(e.message); } }));
  await sleep(1200);
  const nHost = Array.isArray(hst?.players) ? hst.players.length : hst?.players;
  console.log(`${BOTS.length} học sinh vào phòng sau ${((Date.now() - t0) / 1000).toFixed(1)}s; màn chiếu thấy ${nHost} học sinh`);
  const st = await emit(host, 'host:start'); if (st.error) throw new Error(st.error);
  await sleep(1500); await emit(host, 'host:next');
  const tStart = Date.now(); let progressMax = 0;
  while (!['results', 'ended'].includes(hph?.phase) && Date.now() - tStart < (ROUNDS * (OBS_SEC + ANS_SEC + 30) + 120) * 1000) {
    await sleep(1000);
    progressMax = Math.max(progressMax, hst?.round_?.memProgress?.done || 0);
    if (hph?.phase === 'awaken' && Date.now() - hph._t > 8000) await emit(host, 'host:next');
  }
  await sleep(2500);
  const mem = (await http('/health')).data;
  const R = hph?.results || {};
  console.log('\nKẾT QUẢ');
  console.log(' Các pha (học sinh 1 thấy):', JSON.stringify(stats.phases));
  console.log(` Ghi nhớ: ${stats.mem} lần nộp, nhớ đúng ${stats.memHits}/${stats.memTotal} hiện vật; kiến thức: ${stats.know} câu (đúng hoàn toàn ${stats.knowFull})`);
  console.log(` Kết nối lại ${stats.reconnects}; kiểm tra lộ đáp án ${stats.leakChecks} lần; tình huống ${stats.events}; hiệu ứng màn chiếu ${fx}; màn chiếu thấy tối đa ${progressMax} bạn đã nộp ghi nhớ trong một phòng`);
  console.log(` Bật đèn xem lại nhận được: ${stats.reveals}; kết quả cuối: ${stats.finals}/${N}`);
  console.log(` Độ trễ thao tác: trung vị ${pct(lat.act, 0.5)}ms p95 ${pct(lat.act, 0.95)}ms tối đa ${Math.max(0, ...lat.act)}ms; vào phòng p95 ${pct(lat.join, 0.95)}ms`);
  console.log(` Cả lớp: nhớ đúng ${R.memRate}% · hiểu bài ${R.knowRate}% – ${R.classTitle}`);
  console.log(' Danh hiệu:', JSON.stringify((R.titles || []).map(t => `${t.name}: ${t.player?.name}`)));
  console.log(' Máy chủ:', JSON.stringify(mem));
  if (Object.keys(stats.actErr).length) console.log(' Thao tác bị chặn (đúng luật):', JSON.stringify(stats.actErr));
  const errs = [...new Set(stats.errors)];
  const okAll = !errs.length && nHost === N && stats.finals >= N && stats.reveals >= N * ROUNDS * 0.9 && (R.titles?.length || 0) >= 3
    && stats.mem >= N * ROUNDS * 0.85 && stats.memHits > 0 && stats.memHits < stats.memTotal && stats.knowFull > 0 && pct(lat.act, 0.95) < 1500;
  console.log(errs.length ? ' LỖI: ' + errs.slice(0, 10).join(' | ') : ' Không có lỗi.');
  console.log(okAll ? '\nĐẠT' : '\nCHƯA ĐẠT');
  for (const b of BOTS) b.s?.disconnect(); host.disconnect();
  process.exit(okAll ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(1); });
