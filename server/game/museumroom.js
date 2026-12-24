// Phòng chơi BẢO TÀNG BIẾN MẤT – THỬ THÁCH SIÊU TRÍ NHỚ
// Nhịp chơi: hướng dẫn → (mở cửa phòng → quan sát → tắt đèn → khôi phục bảo tàng → bật đèn xem lại) × 3 phòng
//            → bảo tàng thức tỉnh → công bố kết quả.
// Mỗi học sinh có một phòng trưng bày riêng (vị trí hiện vật xáo trộn riêng). Khi đèn tắt, bảo tàng biến đổi theo kiểu của phòng:
//   Phòng Ký Ức: một số hiện vật biến mất → kéo về đúng bệ;  Phòng Gương: một số hiện vật bị thay đổi → chạm tìm ra;
//   Phòng Hộp Bí Ẩn: hiện vật hóa hộp → đặt đúng hiện vật vào từng hộp.
// Sau nhiệm vụ ghi nhớ là các nhiệm vụ kiến thức (câu hỏi về hiện vật). Điểm ghi nhớ và điểm kiến thức tính riêng.
// Tình huống bất ngờ chỉ là hiệu ứng, không bao giờ làm mất bài đã nộp hay điểm. Không loại ai.
'use strict';
const crypto = require('crypto');
const { db } = require('../db');
const G = require('../../public/js/shared/gallery.mjs');
const Q = require('../questions');
const { sanitizeLook, DEFAULT_SETTINGS } = require('./catalog');

const now = () => Date.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GRACE_MS = 1500;
const ckey = (it) => G.foldVN(it.text) + '|' + (it.image || '');

const stmt = {
  insPlayer: db.prepare(`INSERT INTO session_players (session_id, player_key, name, student_code, hero, team, joined_at) VALUES (?,?,?,?,?,?,?)`),
  updPlayer: db.prepare(`UPDATE session_players SET name=?, hero=?, team=?, knowledge=?, correct=?, wrong=?, answered=?, total_time_ms=?, best_streak=?, coins=?, popped=?, gold=?, energy=?, race_detail=? WHERE id=?`),
  delPlayer: db.prepare(`DELETE FROM session_players WHERE id=?`),
  insAnswer: db.prepare(`INSERT OR REPLACE INTO answers (session_id, player_id, q_index, question_id, round, answer, ratio, is_correct, points, speed_bonus, time_ms, needs_grading, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`),
  sessStatus: db.prepare(`UPDATE game_sessions SET status=?, started_at=COALESCE(started_at, ?), ended_at=?, boss_defeated=? WHERE id=?`),
  sessCase: db.prepare('UPDATE game_sessions SET case_info=? WHERE id=?'),
};

// câu hỏi dùng được – lọc theo mức độ nếu giáo viên giới hạn
function usableQuestions(questions, levels) {
  const list = []; const skipped = [];
  questions.forEach((q, i) => {
    const issue = G.exhibitIssue(q);
    if (issue) { skipped.push({ index: i + 1, type: q.type, reason: issue }); return; }
    if (levels && levels.length && !levels.includes(q.level || 1)) { skipped.push({ index: i + 1, type: q.type, reason: 'Mức độ không được chọn cho phòng này' }); return; }
    list.push(i);
  });
  return { list, skipped };
}
const obsSecOf = (st) => clamp(Math.round((+st.observeSec || G.DEFAULTS.observeSec) * ((G.DIFFICULTY[st.difficulty] || G.DIFFICULTY.normal).obs)), 5, 60);
const ansSecOf = (st) => clamp(+st.answerSec || G.DEFAULTS.answerSec, 20, 300);

// Kế hoạch các phòng: phòng 1 dễ, phòng 3 có hình ảnh / đoạn mã / vận dụng. Giáo viên có thể ghim câu hỏi vào phòng (data.round).
function planRounds(questions, idx, settings, seed) {
  const r = G.rng(seed);
  const rounds = clamp(settings.rounds || G.DEFAULTS.rounds, 1, G.MAX_ROUNDS);
  const per = clamp(+settings.perRound || G.DEFAULTS.perRound, 1, 4);
  const pinned = Array.from({ length: rounds }, () => []); const auto = [];
  for (const i of idx) { const rr = questions[i].data.round | 0; if (rr >= 1 && rr <= rounds) pinned[rr - 1].push(i); else auto.push(i); }
  const sorted = auto.map((i, k) => ({ i, k, d: G.difficulty(questions[i]) })).sort((a, b) => a.d - b.d || a.k - b.k).map(x => x.i);
  const chunks = Array.from({ length: rounds }, () => []);
  sorted.forEach((qi, k) => chunks[Math.min(rounds - 1, Math.floor(k * rounds / sorted.length))].push(qi));
  const uses = new Map(); const plan = [];
  const evs = G.shuffled(G.EVENT_KEYS, r);
  for (let i = 0; i < rounds; i++) {
    const qis = [];
    for (const qi of [...pinned[i], ...chunks[i]]) { if (qis.length >= per) break; qis.push(qi); uses.set(qi, (uses.get(qi) || 0) + 1); }
    let guard = 0;
    while (qis.length < per && idx.length && guard++ < 20) {
      const pool = idx.filter(qi => !qis.includes(qi)); if (!pool.length) break;
      pool.sort((a, b) => (uses.get(a) || 0) - (uses.get(b) || 0) || Math.abs(G.difficulty(questions[a]) - (i + 1)) - Math.abs(G.difficulty(questions[b]) - (i + 1)));
      qis.push(pool[0]); uses.set(pool[0], (uses.get(pool[0]) || 0) + 1);
    }
    plan.push({ qis, info: G.roundInfo(i), event: settings.events ? evs[i % evs.length] : null, eventAt: 0.3 + r() * 0.3 });
  }
  return plan;
}

class MuseumRoom {
  constructor({ io, code, sessionId, teacherId, setTitle, questions, settings, solo = false }) {
    this.io = io; this.code = code; this.sessionId = sessionId; this.teacherId = teacherId; this.setTitle = setTitle; this.solo = solo;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.questions = questions;
    this.exh = questions.map(q => (G.exhibitIssue(q) ? null : G.toExhibit(q)));
    this.usable = usableQuestions(questions, this.settings.levels).list;
    this.seed = crypto.randomInt(1, 2 ** 31);
    this.rounds = clamp(this.settings.rounds || G.DEFAULTS.rounds, 1, G.MAX_ROUNDS);
    this.plan = planRounds(questions, this.usable, this.settings, this.seed);
    this.players = new Map(); this.byKey = new Map();
    this.phase = 'lobby'; this.phaseAt = now(); this.phaseUntil = 0; this.locked = false; this.paused = false; this.pausedAt = 0; this.pausedRemain = -1;
    this.createdAt = now(); this.lastActivity = now(); this.timer = null; this.timerFn = null; this.timerAt = 0;
    this.round = 0; this.cur = null; this.history = []; this.results = null;
    this.leaderboardVisible = this.settings.showLeaderboard;
    this.slowTimer = setInterval(() => this.slowTick(), 500); this.slowTimer.unref?.();
  }
  get rid() { return `room:${this.code}`; }
  get hostRoom() { return `host:${this.code}`; }
  dbOn() { return !!this.sessionId; }
  obsMs() { return obsSecOf(this.settings) * 1000; }
  ansMs() { return (this.solo ? Math.max(90, ansSecOf(this.settings)) : ansSecOf(this.settings)) * 1000; }
  connectedPlayers() { return [...this.players.values()].filter(p => p.connected); }
  qkey(p) { return `${this.seed}:${p.key}:${this.round}`; }
  item(ref) { const e = this.exh[ref.qi]; const it = e.items[ref.k]; return { text: it.text, image: it.image || '', style: G.exhibitStyle(it, ref.qi) }; }
  keyOf(ref) { return ckey(this.exh[ref.qi].items[ref.k]); }

  // ---------------- Người chơi ----------------
  newPlayer({ name, studentCode, look }) {
    const key = crypto.randomBytes(18).toString('base64url');
    let id;
    if (this.dbOn()) id = Number(stmt.insPlayer.run(this.sessionId, key, name, studentCode || '', JSON.stringify(look), -1, now()).lastInsertRowid);
    else id = this.players.size + 1;
    const p = {
      id, key, name, studentCode: studentCode || '', look, socketId: null, connected: false, leftAt: 0, joinedAt: now(),
      score: 0, memScore: 0, knowScore: 0, memHit: 0, memTotal: 0, modeHit: { restore: 0, change: 0, boxes: 0 },
      knowOk: 0, knowN: 0, knowWrong: 0, knowRatio: 0, streak: 0, bestStreak: 0, perfectRooms: 0, log: [],
    };
    this.players.set(p.id, p); this.byKey.set(key, p);
    return p;
  }
  persist(p) {
    if (!this.dbOn()) return;
    stmt.updPlayer.run(p.name, JSON.stringify(p.look), -1, Math.round(p.score), p.knowOk, p.knowWrong, p.knowN, 0, p.bestStreak, Math.round(p.memScore), Math.round(p.knowScore), p.memHit, p.memTotal,
      JSON.stringify({ modeHit: p.modeHit, knowRatio: p.knowRatio, perfectRooms: p.perfectRooms, log: p.log.slice(-200) }).slice(0, 14000), p.id);
  }
  persistAll() { if (!this.dbOn()) return; db.exec('BEGIN'); try { for (const p of this.players.values()) this.persist(p); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); console.error(e); } }

  join(socket, { name, studentCode, look, key }) {
    this.lastActivity = now();
    let p = key ? this.byKey.get(key) : null;
    if (!p) {
      if (this.phase === 'ended') return { error: 'Trò chơi đã kết thúc.' };
      if (this.locked) return { error: 'Phòng đã khóa. Hãy nhờ giáo viên mở khóa.' };
      name = String(name || '').replace(/[<>]/g, '').trim().slice(0, 40);
      if (!name) return { error: 'Vui lòng nhập tên hoặc biệt danh.' };
      if (G.hasBadWords(name)) return { error: 'Tên có từ ngữ không phù hợp, em đặt tên khác nhé.' };
      if (this.settings.requireStudentCode && !String(studentCode || '').trim()) return { error: 'Vui lòng nhập mã học sinh.' };
      if (this.players.size >= (this.solo ? 1 : 200)) return { error: 'Phòng đã đủ người chơi.' };
      p = this.newPlayer({ name, studentCode: String(studentCode || '').trim().slice(0, 30), look: sanitizeLook(look) });
    }
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) { old.emit('kicked', { reason: 'Em vừa vào từ thiết bị khác.' }); old.leave(this.rid); old.data.playerId = null; }
    }
    p.socketId = socket.id; p.connected = true; p.leftAt = 0;
    socket.join(this.rid); socket.data.room = this.code; socket.data.playerId = p.id;
    this.fx({ type: 'join', id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color });
    this.pushState(); this.pushRoster(); this.sendSelf(p);
    return { ok: true, key: p.key, playerId: p.id };
  }
  leave(socket) {
    const p = this.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) { p.connected = false; p.leftAt = now(); this.pushState(); this.maybeAdvance(); }
  }
  kick(id) {
    const p = this.players.get(id); if (!p) return;
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
    if (s) { s.emit('kicked', { reason: 'Giáo viên đã mời em rời phòng (có thể do tên chưa phù hợp). Hãy tham gia lại.' }); s.leave(this.rid); s.data.playerId = null; }
    this.players.delete(id); this.byKey.delete(p.key);
    if (this.phase === 'lobby' && this.dbOn()) stmt.delPlayer.run(id);
    this.pushState(); this.pushRoster(); this.maybeAdvance();
  }
  setLook(p, look) {
    if (!['lobby', 'intro'].includes(this.phase)) return { error: 'Chỉ đổi nhân vật khi đang ở phòng chờ.' };
    p.look = sanitizeLook(look); this.persist(p); this.pushState(); this.pushRoster(); this.sendSelf(p);
    return { ok: true };
  }

  // ---------------- Hẹn giờ ----------------
  schedule(ms, fn) { clearTimeout(this.timer); this.timerFn = fn; this.timerAt = now() + ms; this.timer = setTimeout(() => { this.timer = null; if (!this.paused) fn(); }, ms); }
  unschedule() { clearTimeout(this.timer); this.timer = null; this.timerFn = null; this.timerAt = 0; }
  go(phase, ms, fn, extra) {
    this.phase = phase; this.phaseAt = now(); this.phaseUntil = ms ? now() + ms : 0; this.lastActivity = now();
    if (ms) this.schedule(ms, fn); else this.unschedule();
    this.broadcastPhase(extra); this.broadcastSelves(); this.pushState(true);
  }

  // ---------------- Điều khiển của giáo viên ----------------
  start() {
    if (this.phase !== 'lobby') return;
    if (!this.players.size) return { error: 'Chưa có học sinh nào tham gia.' };
    if (!this.usable.length) return { error: 'Bộ câu hỏi chưa có hiện vật dùng được.' };
    if (this.dbOn()) stmt.sessStatus.run('running', now(), null, 0, this.sessionId);
    this.persistAll(); this.saveCase();
    this.go('intro', (this.solo ? 5 : G.DEFAULTS.introSec) * 1000, () => this.startRound(), { intro: { startAt: now() + 300, rounds: this.rounds, plan: this.planPublic(), line: G.MC_LINES.intro } });
  }
  planPublic() { return this.plan.map((x, i) => ({ round: i + 1, key: x.info.key, name: x.info.name, desc: x.info.desc, mem: x.info.mem, event: x.event, questions: x.qis.length, tasks: x.qis.map(qi => this.questions[qi].type) })); }
  pause() {
    if (this.paused || !['brief', 'observe', 'dark', 'task', 'reveal', 'awaken'].includes(this.phase)) return;
    this.paused = true; this.pausedAt = now(); this.pausedRemain = this.timerAt ? Math.max(0, this.timerAt - now()) : -1; clearTimeout(this.timer);
    this.broadcastPhase(); this.broadcastSelves(); this.pushState(true);
  }
  resume() {
    if (!this.paused) return;
    const dur = now() - this.pausedAt; this.paused = false;
    if (this.phaseUntil) this.phaseUntil += dur;
    const c = this.cur;
    if (c) { if (c.until) c.until += dur; if (c.eventTime) c.eventTime += dur; }
    if (this.timerFn && this.pausedRemain >= 0) this.schedule(this.pausedRemain, this.timerFn);
    this.broadcastPhase(); this.broadcastSelves(); this.pushState(true);
  }
  setLock(v) { this.locked = !!v; this.pushState(true); }
  next() {
    if (this.paused) return { error: 'Trò chơi đang tạm dừng.' };
    if (now() - this.phaseAt < 800) return { error: 'Vừa chuyển bước, vui lòng bấm lại sau giây lát.' };
    if (['lobby', 'ended'].includes(this.phase)) return;
    if (this.phase === 'results') return this.finish();
    const fn = this.timerFn; this.unschedule(); if (fn) fn();
  }
  extend(sec) {
    if (!this.phaseUntil || !this.timerFn || this.paused || !['task', 'observe'].includes(this.phase)) return;
    const ms = (+sec || 15) * 1000; this.phaseUntil += ms; if (this.cur && this.phase === 'task') this.cur.until += ms;
    this.schedule(this.phaseUntil - now(), this.timerFn); this.broadcastPhase(); this.broadcastSelves();
  }
  end() {
    if (['lobby', 'results', 'ended'].includes(this.phase)) return;
    this.paused = false;
    if (this.phase === 'awaken') return this.toResults();
    if (this.cur && !this.cur.closed && ['task', 'dark'].includes(this.phase)) this.closeRound(true);
    return this.startAwaken();
  }
  finish() {
    this.unschedule(); this.phase = 'ended'; this.phaseUntil = 0; this.persistAll();
    if (this.dbOn()) stmt.sessStatus.run('ended', now(), now(), this.results && this.results.rate >= 70 ? 1 : 0, this.sessionId);
    this.broadcastPhase(); this.pushState(true);
  }
  destroy() { clearInterval(this.slowTimer); clearTimeout(this.timer); }

  // ---------------- Một phòng trưng bày ----------------
  startRound() {
    if (this.round >= this.rounds) return this.startAwaken();
    this.round++;
    const plan = this.plan[this.round - 1];
    // kho hiện vật “đánh lừa”: hiện vật của các câu hỏi khác (không có trong phòng này)
    const r = G.rng(G.hashSeed(this.seed, 'decoy', this.round));
    const seen = new Set(); const decoys = [];
    for (const qi of G.shuffled(this.usable.filter(qi => !plan.qis.includes(qi)), r)) for (const [k, it] of this.exh[qi].items.entries()) { const key = ckey(it); if (!seen.has(key) && key !== '|') { seen.add(key); decoys.push({ qi, k }); } }
    this.cur = { round: this.round, info: plan.info, event: plan.event, qis: plan.qis, st: new Map(), decoys: decoys.slice(0, 40), until: 0, taskStart: 0, closed: false, eventTime: 0, eventDone: false };
    const lines = G.MC_LINES.brief;
    const last = this.round === this.rounds && this.rounds > 1;
    this.go('brief', (this.solo ? 3 : G.DEFAULTS.briefSec) * 1000, () => this.startObserve(),
      { brief: { round: this.round, key: plan.info.key, name: plan.info.name, desc: plan.info.desc, mem: plan.info.mem, line: lines[(this.round - 1) % lines.length], questions: plan.qis.length, finalRoom: last ? G.FINAL_ROOM : null } });
    if (last && !this.solo) this.fx({ type: 'finalroom', line: G.FINAL_ROOM.line });
  }
  startObserve() {
    const c = this.cur; if (!c || c.closed) return;
    for (const p of this.players.values()) this.stOf(p);
    const lines = G.MC_LINES.observe;
    this.go('observe', this.obsMs(), () => this.startDark(), { observe: { round: c.round, line: lines[(c.round - 1) % lines.length], room: this.hostRoomView() } });
  }
  startDark() {
    const c = this.cur; if (!c || c.closed) return;
    this.go('dark', (this.solo ? 3 : G.DEFAULTS.darkSec) * 1000, () => this.startTask(), { dark: { round: c.round, key: c.info.key, line: G.MC_LINES.dark } });
  }
  startTask() {
    const c = this.cur; if (!c || c.closed) return;
    const ms = this.ansMs(); const t = now();
    c.taskStart = t; c.until = t + ms;
    if (c.event && !this.solo) c.eventTime = t + clamp(ms * (this.plan[c.round - 1].eventAt || 0.4), 5000, 15000);
    const lines = G.MC_LINES.task;
    this.go('task', ms + GRACE_MS, () => this.closeRound(), { task: { round: c.round, until: c.until, key: c.info.key, mem: c.info.mem, line: lines[(c.round - 1) % lines.length] } });
  }

  // Phòng riêng của một học sinh: vị trí hiện vật, biến đổi khi tắt đèn, nhiệm vụ kiến thức (thứ tự hiển thị riêng)
  stOf(p) {
    const c = this.cur; if (!c) return null;
    let s = c.st.get(p.id); if (s) return s;
    const r = G.rng(G.hashSeed(this.seed, p.id, c.round));
    const lists = c.qis.map(qi => G.shuffled(this.exh[qi].items.map((_, k) => ({ qi, k })), r));
    const cap = clamp(+this.settings.exhibits || G.DEFAULTS.exhibits, 4, G.MAX_ROOM);
    const picked = []; const keys = new Set(); let more = true;
    while (picked.length < cap && more) { more = false; for (const l of lists) { while (l.length) { const ref = l.shift(); const key = this.keyOf(ref); if (keys.has(key)) continue; keys.add(key); picked.push(ref); more = true; break; } if (picked.length >= cap) break; } }
    const slots = G.shuffled(picked, r);
    const n = slots.length; const mode = c.info.key;
    const pool = G.shuffled([...lists.flat(), ...c.decoys], r).filter((ref, i, a) => { const key = this.keyOf(ref); return !keys.has(key) && a.findIndex(x => this.keyOf(x) === key) === i; });
    const k = G.memCount(this.settings.difficulty, n);
    const idxs = G.shuffled(slots.map((_, i) => i), r).slice(0, k);
    s = { slots, mode, k, tray: [], vanish: [], changed: [], shown: slots.slice(), boxed: [], mem: null, tasks: [], ids: new Map() };
    const tokOf = (tag, i) => Q.tok(this.qkey(p), tag, i);
    if (mode === 'restore') {
      s.vanish = idxs.slice().sort((a, b) => a - b);
      s.tray = G.shuffled(s.vanish.map(i => ({ ref: slots[i] })), r);
    } else if (mode === 'change') {
      const ch = idxs.slice(); let dp = pool.slice();
      // một cặp hiện vật đổi chỗ cho nhau (nếu hai hiện vật khác nhau), còn lại bị thay bằng hiện vật khác
      if (ch.length >= 2 && (r() < 0.5 || dp.length < ch.length)) { const [a, b] = ch; s.shown[a] = slots[b]; s.shown[b] = slots[a]; ch.splice(0, 2); }
      for (const i of ch) { if (dp.length) s.shown[i] = dp.shift(); else { const j = slots.findIndex((x, jj) => jj !== i && !idxs.includes(jj)); if (j >= 0) { s.shown[i] = slots[j]; s.shown[j] = slots[i]; idxs.push(j); } } }
      s.changed = [...new Set(idxs)].filter(i => this.keyOf(s.shown[i]) !== this.keyOf(slots[i])).sort((a, b) => a - b);
      s.k = s.changed.length;
    } else {
      s.boxed = idxs.slice().sort((a, b) => a - b);
      const dec = pool.slice(0, Math.min(2, pool.length));
      s.tray = G.shuffled([...s.boxed.map(i => ({ ref: slots[i] })), ...dec.map(ref => ({ ref, decoy: true }))], r);
    }
    s.tray.forEach((t, i) => { t.id = tokOf('T', i); s.ids.set(t.id, t); });
    // nhiệm vụ kiến thức
    s.tasks = c.qis.map((qi, ti) => {
      const e = this.exh[qi]; const q = this.questions[qi]; const n2 = e.items.length;
      let perm = e.items.map((_, i) => i);
      const shuffleOk = q.data.shuffle !== false || e.mode === 'order';
      if (shuffleOk && !['tf', 'short'].includes(e.mode)) { for (let t = 0; t < 6; t++) { perm = G.shuffled(perm, r); if (e.mode !== 'order' || n2 < 2 || perm.some((v, i) => v !== i)) break; } }
      let lperm = e.labels.map((_, i) => i);
      if (['match', 'classify'].includes(e.mode) && q.data.shuffle !== false) lperm = G.shuffled(lperm, r);
      return { ti, qi, perm, lperm, pts: Math.max(10, q.points || 100), res: null };
    });
    c.st.set(p.id, s);
    return s;
  }

  // ---- Nhiệm vụ ghi nhớ ----
  submitMem(p, { round, answer } = {}) {
    const c = this.cur;
    if (!c || c.closed || this.phase !== 'task' || this.paused) return { error: this.phase === 'dark' ? 'Đèn sắp bật lại, chờ chút nhé!' : 'Chưa đến lúc khôi phục bảo tàng.' };
    if (round !== c.round) return { error: 'Phòng trưng bày đã thay đổi.' };
    const t = now(); if (t > c.until + GRACE_MS) return { error: 'Đã hết giờ.' };
    if (p._lastAct && t - p._lastAct < 250) return { error: 'Thao tác quá nhanh.' };
    p._lastAct = t;
    const s = this.stOf(p); if (s.mem) return { error: 'Em đã nộp nhiệm vụ ghi nhớ rồi.' };
    answer = answer && typeof answer === 'object' ? answer : {};
    const detail = []; let hits = 0;
    if (s.mode === 'restore') {
      const place = answer.place && typeof answer.place === 'object' ? answer.place : {}; const usedSlot = new Set();
      for (const tr of s.tray) {
        const slot = Number(place[tr.id]); const ok = Number.isInteger(slot) && s.vanish.includes(slot) && !usedSlot.has(slot) && this.keyOf(s.slots[slot]) === this.keyOf(tr.ref);
        if (Number.isInteger(slot) && s.vanish.includes(slot)) usedSlot.add(slot);
        if (ok) hits++; detail.push({ id: tr.id, slot: Number.isInteger(slot) ? slot : -1, ok });
      }
    } else if (s.mode === 'change') {
      const picks = [...new Set((Array.isArray(answer.slots) ? answer.slots : []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < s.slots.length))].slice(0, s.k);
      for (const i of picks) { const ok = s.changed.includes(i); if (ok) hits++; detail.push({ slot: i, ok }); }
    } else {
      const fill = answer.fill && typeof answer.fill === 'object' ? answer.fill : {}; const usedId = new Set();
      for (const i of s.boxed) {
        const id = String(fill[i] || ''); const tr = s.ids.get(id); const ok = !!tr && !usedId.has(id) && this.keyOf(tr.ref) === this.keyOf(s.slots[i]);
        if (tr) usedId.add(id); if (ok) hits++; detail.push({ slot: i, id: tr ? id : '', ok });
      }
    }
    const total = s.mode === 'restore' ? s.tray.length : s.mode === 'change' ? s.k : s.boxed.length;
    const pts = hits * G.MEM_PTS;
    s.mem = { hits, total, pts, detail, at: t };
    p.memHit += hits; p.memTotal += total; p.memScore += pts; p.score += pts; p.modeHit[s.mode] = (p.modeHit[s.mode] || 0) + hits;
    if (hits === total && total) { p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); } else p.streak = 0;
    p.log.push({ r: c.round, m: 1, mode: s.mode, hits, total, pts });
    this.fx({ type: 'mem', id: p.id, avatar: p.look.avatar, color: p.look.color, hits, total, perfect: hits === total });
    this.lastActivity = t; this.pushState(); this.maybeAdvance(); this.sendSelf(p);
    return { ok: true, hits, total, points: pts, score: Math.round(p.score), memScore: Math.round(p.memScore), solution: this.memSolution(s),
      message: hits === total ? G.MC_LINES.good[(p.memHit + c.round) % G.MC_LINES.good.length] : hits ? `Em nhớ đúng ${hits}/${total} hiện vật. Xem lại vị trí đúng nhé!` : 'Chưa đúng rồi. Xem lại bảo tàng ban đầu nhé!' };
  }
  // lời giải nhiệm vụ ghi nhớ (chỉ gửi sau khi đã nộp)
  memSolution(s) {
    if (s.mode === 'restore') return { mode: s.mode, place: Object.fromEntries(s.tray.map(tr => [tr.id, s.vanish.find(i => this.keyOf(s.slots[i]) === this.keyOf(tr.ref))])) };
    if (s.mode === 'change') return { mode: s.mode, changed: s.changed, original: Object.fromEntries(s.changed.map(i => [i, this.item(s.slots[i])])) };
    return { mode: s.mode, fill: Object.fromEntries(s.boxed.map(i => [i, (s.tray.find(tr => !tr.decoy && this.keyOf(tr.ref) === this.keyOf(s.slots[i])) || {}).id])) };
  }

  // ---- Nhiệm vụ kiến thức ----
  submitKnow(p, { round, ti, answer } = {}) {
    const c = this.cur;
    if (!c || c.closed || this.phase !== 'task' || this.paused) return { error: 'Chưa đến lúc trả lời.' };
    if (round !== c.round) return { error: 'Phòng trưng bày đã thay đổi.' };
    const t = now(); if (t > c.until + GRACE_MS) return { error: 'Đã hết giờ.' };
    if (p._lastAct && t - p._lastAct < 250) return { error: 'Thao tác quá nhanh.' };
    p._lastAct = t;
    const s = this.stOf(p); if (!s.mem) return { error: 'Em hãy hoàn thành nhiệm vụ ghi nhớ trước nhé.' };
    const tk = s.tasks[Number(ti)]; if (!tk) return { error: 'Không tìm thấy nhiệm vụ này.' };
    if (tk.res) return { error: 'Em đã trả lời nhiệm vụ này rồi.' };
    const e = this.exh[tk.qi]; const q = this.questions[tk.qi];
    const aOrig = this.toOrig(e, tk, answer);
    if (aOrig === undefined) return { error: e.mode === 'short' ? 'Em hãy nhập câu trả lời.' : 'Em hãy hoàn thành câu trả lời trước khi nộp.' };
    const g = G.gradeTask(e, aOrig);
    const pts = Math.round(tk.pts * g.ratio);
    tk.res = { ratio: g.ratio, pts, a: aOrig, at: t };
    p.knowN++; p.knowRatio += g.ratio; p.knowScore += pts; p.score += pts;
    if (g.ratio >= 1) { p.knowOk++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); } else { p.knowWrong++; p.streak = 0; }
    p.log.push({ r: c.round, qi: tk.qi, ratio: Math.round(g.ratio * 100) / 100, pts });
    this.fx({ type: 'know', id: p.id, avatar: p.look.avatar, color: p.look.color, ok: g.ratio >= 1, ratio: g.ratio, ti });
    this.lastActivity = t; this.pushState(); this.maybeAdvance(); this.sendSelf(p);
    return { ok: true, ratio: g.ratio, correct: g.ratio >= 1, points: pts, score: Math.round(p.score), knowScore: Math.round(p.knowScore), solution: this.knowSolution(e, tk),
      explanation: q.data.explanation || '', answerText: G.answerText(e),
      message: g.ratio >= 1 ? G.MC_LINES.good[(p.knowOk + c.round) % G.MC_LINES.good.length] : g.ratio > 0 ? `Đúng được ${Math.round(g.ratio * 100)}%. Xem lời giải thích nhé!` : G.MC_LINES.bad[p.knowWrong % G.MC_LINES.bad.length] };
  }
  // đổi câu trả lời theo thứ tự hiển thị riêng của học sinh → theo thứ tự gốc; undefined nếu chưa đủ
  toOrig(e, tk, a) {
    const n = e.items.length; const arr = Array.isArray(a) ? a : null;
    const di = (x) => { x = Number(x); return Number.isInteger(x) && x >= 0 && x < n ? tk.perm[x] : -1; };
    switch (e.mode) {
      case 'pick': { if (!arr || !arr.length) return undefined; const v = [...new Set(arr.map(di).filter(x => x >= 0))]; return v.length ? v : undefined; }
      case 'tf': { const v = Number(a); return v === 0 || v === 1 ? v : undefined; }
      case 'tfmulti': { if (!arr) return undefined; const out = Array(n).fill(-1); arr.slice(0, n).forEach((v, i) => { v = Number(v); if (v === 0 || v === 1) out[tk.perm[i]] = v; }); return out.every(v => v >= 0) ? out : undefined; }
      case 'match': case 'classify': {
        if (!arr) return undefined; const out = Array(n).fill(-1);
        arr.slice(0, n).forEach((v, i) => { v = Number(v); if (Number.isInteger(v) && v >= 0 && v < tk.lperm.length) out[tk.perm[i]] = tk.lperm[v]; });
        return out.every(v => v >= 0) ? out : undefined;
      }
      case 'order': { if (!arr || arr.length !== n) return undefined; const v = arr.map(di); return new Set(v).size === n && v.every(x => x >= 0) ? v : undefined; }
      case 'fill': { if (!arr) return undefined; const v = arr.slice(0, e.ans.length).map(di); return v.length === e.ans.length && v.every(x => x >= 0) ? v : undefined; }
      case 'short': { const s = String(a == null ? '' : a).slice(0, 200).trim(); return s ? s : undefined; }
    }
    return undefined;
  }
  // lời giải theo thứ tự hiển thị của học sinh (chỉ gửi sau khi đã nộp)
  knowSolution(e, tk) {
    const inv = []; tk.perm.forEach((o, i) => { inv[o] = i; });
    const linv = []; tk.lperm.forEach((o, i) => { linv[o] = i; });
    switch (e.mode) {
      case 'pick': return { mode: e.mode, pick: e.ans.map(o => inv[o]) };
      case 'tf': return { mode: e.mode, value: e.ans };
      case 'tfmulti': return { mode: e.mode, values: tk.perm.map(o => e.ans[o]) };
      case 'match': case 'classify': return { mode: e.mode, labels: tk.perm.map(o => linv[e.ans[o]]) };
      case 'order': return { mode: e.mode, order: e.items.map((_, pos) => inv[pos]) };
      case 'fill': return { mode: e.mode, blanks: e.ans.map(acc => acc.map(o => inv[o])) };
      case 'short': return { mode: e.mode, accepted: e.ans.slice() };
    }
    return null;
  }
  playerDone(p) { const c = this.cur; const s = c && c.st.get(p.id); return !!(s && s.mem && s.tasks.every(t => t.res)); }
  maybeAdvance() {
    const c = this.cur; if (!c || c.closed || this.paused || this.phase !== 'task') return;
    const live = this.connectedPlayers(); if (!live.length) return;
    if (!live.every(p => this.playerDone(p))) return;
    // tình huống bất ngờ của phòng luôn kịp xuất hiện trước khi bật đèn sớm
    const wait = c.event && c.eventTime && !c.eventDone ? Math.max(2500, c.eventTime - now() + 3000) : 2500;
    if (this.timerAt - now() > wait + 1000) this.schedule(wait, () => this.closeRound());
  }

  // ---- Đóng phòng: thống kê, lưu, gửi bài xem lại ----
  closeRound(silent) {
    const c = this.cur; if (!c || c.closed) return;
    c.closed = true; this.unschedule();
    const ps = [...this.players.values()];
    // ghi nhớ
    let mh = 0, mt = 0, perfect = 0, submitted = 0; const hardItems = new Map();
    for (const p of ps) {
      const s = c.st.get(p.id); if (!s) continue;
      const total = s.mode === 'restore' ? s.tray.length : s.mode === 'change' ? s.k : s.boxed.length;
      if (!s.mem) { p.memTotal += total; mt += total; p.log.push({ r: c.round, m: 1, mode: s.mode, hits: 0, total, pts: 0, none: 1 }); }
      else { submitted++; mh += s.mem.hits; mt += s.mem.total; if (s.mem.hits === s.mem.total && s.mem.total) { perfect++; p.perfectRooms++; } }
      const missedSlots = s.mode === 'restore' ? s.vanish.filter(i => !(s.mem && s.mem.detail.some(d => d.slot === i && d.ok)))
        : s.mode === 'change' ? s.changed.filter(i => !(s.mem && s.mem.detail.some(d => d.slot === i && d.ok)))
          : s.boxed.filter(i => !(s.mem && s.mem.detail.some(d => d.slot === i && d.ok)));
      for (const i of missedSlots) { const key = this.keyOf(s.slots[i]); const h = hardItems.get(key) || { item: this.item(s.slots[i]), n: 0 }; h.n++; hardItems.set(key, h); }
      if (this.dbOn()) { try { stmt.insAnswer.run(this.sessionId, p.id, -1, null, `m${c.round}`, JSON.stringify({ mode: s.mode, hits: s.mem ? s.mem.hits : 0, total }).slice(0, 2000), total ? (s.mem ? s.mem.hits : 0) / total : 0, s.mem && s.mem.hits === total ? 1 : 0, s.mem ? s.mem.pts : 0, 0, s.mem ? s.mem.at - c.taskStart : 0, 0, now()); } catch (e) { console.error(e); } }
    }
    const mem = { mode: c.info.key, hits: mh, total: mt, rate: mt ? Math.round(mh / mt * 100) : 0, perfect, submitted, hard: [...hardItems.values()].sort((a, b) => b.n - a.n).slice(0, 4) };
    // kiến thức
    const tasks = c.qis.map((qi, ti) => {
      const e = this.exh[qi]; const q = this.questions[qi];
      let n = 0, full = 0, sum = 0, none = 0; const wrong = new Map();
      for (const p of ps) {
        const s = c.st.get(p.id); const tk = s && s.tasks[ti];
        if (!tk || !tk.res) { none++; if (s) { p.knowN++; p.knowWrong++; p.log.push({ r: c.round, qi, ratio: 0, pts: 0, none: 1 }); } continue; }
        n++; sum += tk.res.ratio; if (tk.res.ratio >= 1) full++;
        else { const w = this.wrongLabel(e, tk.res.a); if (w) wrong.set(w, (wrong.get(w) || 0) + 1); }
        if (this.dbOn()) { try { stmt.insAnswer.run(this.sessionId, p.id, qi, q.id || null, `v${c.round}.${ti + 1}`, JSON.stringify(tk.res.a).slice(0, 4000), tk.res.ratio, tk.res.ratio >= 1 ? 1 : 0, tk.res.pts, 0, tk.res.at - c.taskStart, 0, now()); } catch (err) { console.error(err); } }
      }
      return { qi, ti, type: q.type, task: G.TASKS[q.type]?.short || '', prompt: e.prompt || q.data.text || '', media: q.data.media || null, answerText: G.answerText(e), explanation: q.data.explanation || '',
        stats: { attempted: n, full, none, rate: n ? Math.round(sum / n * 100) : 0 }, confused: [...wrong.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([label, k]) => ({ label, n: k })) };
    });
    const summary = { round: c.round, key: c.info.key, name: c.info.name, event: c.event, mem, tasks, room: this.hostRoomView() };
    this.history.push(summary);
    for (const p of ps) this.toPlayer(p, 'reveal', this.revealFor(p, c));
    this.persistAll(); this.saveCase();
    if (silent) return;
    this.go('reveal', (this.solo ? 10 : G.DEFAULTS.revealSec) * 1000, () => this.startRound(), { reveal: this.revealPublic(summary) });
  }
  // nhãn của câu trả lời sai phổ biến (thống kê nhầm lẫn)
  wrongLabel(e, a) {
    const txt = (i) => G.plain(e.items[i]?.text || '').slice(0, 60) || '(hình ảnh)';
    switch (e.mode) {
      case 'pick': return (Array.isArray(a) ? a : []).filter(i => !e.ans.includes(i)).map(txt).join(' + ');
      case 'tf': return e.labels[a] || '';
      case 'tfmulti': case 'match': case 'classify': { const i = e.ans.findIndex((x, k) => a[k] !== x); return i >= 0 ? `${txt(i)} → ${e.labels[a[i]] || ''}` : ''; }
      case 'order': return 'Sai thứ tự';
      case 'fill': { const b = e.ans.findIndex((acc, k) => !acc.includes(a[k])); return b >= 0 ? `【${b + 1}】 ${txt(a[b])}` : ''; }
      case 'short': return G.plain(a).slice(0, 40);
    }
    return '';
  }
  revealFor(p, c) {
    const s = c.st.get(p.id); if (!s) return { round: c.round, none: true };
    const tk = s.tasks.map(t => ({ ti: t.ti, ratio: t.res ? t.res.ratio : 0, points: t.res ? t.res.pts : 0, answered: !!t.res }));
    return { round: c.round, name: c.info.name, mode: s.mode, mem: s.mem ? { hits: s.mem.hits, total: s.mem.total, points: s.mem.pts } : { hits: 0, total: s.mode === 'change' ? s.k : s.mode === 'restore' ? s.tray.length : s.boxed.length, points: 0, none: true },
      tasks: tk, score: Math.round(p.score), memScore: Math.round(p.memScore), knowScore: Math.round(p.knowScore) };
  }
  revealPublic(summary) {
    return { round: summary.round, key: summary.key, name: summary.name, mem: summary.mem, room: summary.room, line: G.MC_LINES.reveal,
      tasks: summary.tasks.map(t => ({ type: t.type, task: t.task, prompt: t.prompt, media: t.media, answerText: t.answerText, explanation: t.explanation, stats: t.stats, confused: t.confused })) };
  }

  // ---------------- Bảo tàng thức tỉnh & kết quả ----------------
  rates() {
    let mh = 0, mt = 0, kr = 0, kn = 0;
    for (const p of this.players.values()) { mh += p.memHit; mt += p.memTotal; kr += p.knowRatio; kn += p.knowN; }
    const mem = mt ? mh / mt : 0, know = kn ? kr / kn : 0;
    return { mem, know, all: mt && kn ? (mem + know) / 2 : mt ? mem : know };
  }
  parade() {
    const out = []; const seen = new Set();
    for (const h of this.history) for (const x of h.room.exhibits) { const k = G.foldVN(x.text) + x.image; if (seen.has(k)) continue; seen.add(k); out.push(x); }
    return out.slice(0, 14);
  }
  hardList() {
    const out = [];
    for (const h of this.history) for (const t of h.tasks) if (t.stats.attempted && t.stats.rate < 60) out.push({ round: h.round, task: t.task, prompt: G.plain(t.prompt).slice(0, 160), answerText: t.answerText, rate: t.stats.rate, confused: t.confused, explanation: t.explanation });
    return out.sort((a, b) => a.rate - b.rate).slice(0, 8);
  }
  startAwaken() {
    this.unschedule();
    this.results = this.buildResults();
    this.persistAll(); this.saveCase();
    for (const p of this.players.values()) this.toPlayer(p, 'final', this.personalFinal(p));
    this.go('awaken', (this.solo ? 8 : G.DEFAULTS.awakenSec) * 1000, () => this.toResults(), { awaken: { parade: this.parade(), rate: this.results.rate, memRate: this.results.memRate, knowRate: this.results.knowRate, classTitle: this.results.classTitle, line: G.MC_LINES.awaken } });
  }
  toResults() {
    this.unschedule();
    if (!this.results) this.results = this.buildResults();
    if (this.solo && this.onSoloDone) for (const p of this.players.values()) this.onSoloDone(p);
    this.go('results', (this.solo ? 90 : G.DEFAULTS.resultsSec) * 1000, () => this.finish(), { results: this.results });
  }
  memAcc(p) { return p.memTotal ? Math.round(p.memHit / p.memTotal * 100) : 0; }
  knowAcc(p) { return p.knowN ? Math.round(p.knowRatio / p.knowN * 100) : 0; }
  card(p) { return { id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, score: Math.round(p.score), memScore: Math.round(p.memScore), knowScore: Math.round(p.knowScore), memHit: p.memHit, memTotal: p.memTotal, memAcc: this.memAcc(p), knowOk: p.knowOk, knowN: p.knowN, knowAcc: this.knowAcc(p), change: p.modeHit.change || 0 }; }
  awardTitles() {
    const ps = [...this.players.values()];
    const rules = [
      ['champion', p => p.score, p => p.score > 0],
      ['memory', p => p.memScore * 100 + this.memAcc(p), p => p.memHit > 0],
      ['scholar', p => p.knowScore * 100 + this.knowAcc(p), p => p.knowScore > 0],
      ['eagle', p => (p.modeHit.change || 0) * 1000 + p.memHit, p => (p.modeHit.change || 0) > 0],
    ];
    const used = new Set(); const out = [];
    for (const [key, score, ok] of rules) {
      const cands = ps.filter(ok).sort((a, b) => score(b) - score(a));
      const pick = cands.find(p => !used.has(p.id)) || cands[0];
      if (!pick) continue; used.add(pick.id);
      out.push({ key, name: G.TITLES[key].name, desc: G.TITLES[key].desc, player: this.card(pick) });
    }
    return out;
  }
  ranked() { return [...this.players.values()].sort((a, b) => b.score - a.score || b.memHit - a.memHit || b.knowOk - a.knowOk); }
  buildResults() {
    const ps = [...this.players.values()]; const ranked = this.ranked().filter(p => p.score > 0); const R = this.rates();
    return { titles: this.awardTitles(), top: ranked.slice(0, 3).map(p => this.card(p)), board: ranked.slice(0, 10).map(p => this.card(p)),
      rate: Math.round(R.all * 100), memRate: Math.round(R.mem * 100), knowRate: Math.round(R.know * 100), classTitle: G.classTitle(R.all),
      hard: this.hardList(), parade: this.parade(), players: ps.length, rounds: this.history.length, className: this.settings.className || '',
      totals: { memHit: ps.reduce((s, p) => s + p.memHit, 0), memTotal: ps.reduce((s, p) => s + p.memTotal, 0), knowOk: ps.reduce((s, p) => s + p.knowOk, 0), knowN: ps.reduce((s, p) => s + p.knowN, 0) } };
  }
  personalFinal(p) {
    const r = this.results || this.buildResults();
    const rank = this.ranked().findIndex(x => x.id === p.id) + 1;
    return { ...this.card(p), rank, players: this.players.size, bestStreak: p.bestStreak, perfectRooms: p.perfectRooms,
      titles: r.titles.filter(x => x.player && x.player.id === p.id).map(x => x.name), classTitle: r.classTitle, classRate: r.rate,
      rounds: this.history.map(h => { const m = p.log.find(x => x.r === h.round && x.m); const ks = p.log.filter(x => x.r === h.round && !x.m);
        return { round: h.round, name: h.name, memHit: m ? m.hits : 0, memTotal: m ? m.total : 0, know: ks.length ? Math.round(ks.reduce((a, x) => a + x.ratio, 0) / ks.length * 100) : 0, tasks: ks.length }; }) };
  }
  saveCase() {
    if (!this.dbOn()) return;
    stmt.sessCase.run(JSON.stringify({
      history: this.history.map(h => ({ round: h.round, key: h.key, name: h.name, event: h.event, mem: { mode: h.mem.mode, hits: h.mem.hits, total: h.mem.total, rate: h.mem.rate, perfect: h.mem.perfect, hard: h.mem.hard.map(x => ({ text: G.plain(x.item.text).slice(0, 80), image: x.item.image, n: x.n })) },
        tasks: h.tasks.map(t => ({ qi: t.qi, type: t.type, prompt: G.plain(t.prompt).slice(0, 300), answerText: t.answerText, explanation: t.explanation, stats: t.stats, confused: t.confused })) })),
      plan: this.planPublic(), summary: this.results ? { rate: this.results.rate, memRate: this.results.memRate, knowRate: this.results.knowRate, classTitle: this.results.classTitle } : null,
      titles: this.results ? this.results.titles.map(t => ({ key: t.key, name: t.name, player: t.player ? t.player.name : '' })) : null,
      seed: this.seed, className: this.settings.className || '' }), this.sessionId);
  }

  slowTick() {
    const c = this.cur;
    if (c && !c.closed && !this.paused && this.phase === 'task') {
      if (c.eventTime && !c.eventDone && now() >= c.eventTime) {
        c.eventDone = true; const ev = G.EVENTS[c.event];
        if (ev) { this.fx({ type: 'event', key: c.event, line: ev.line }); this.io.to(this.rid).emit('notice', { kind: 'event', key: c.event, text: ev.line }); }
      }
    }
    if (this._stateDirty) this.pushState(true);
  }

  // ---------------- Gửi dữ liệu ----------------
  toPlayer(p, ev, data) { if (p && p.socketId) this.io.to(p.socketId).emit(ev, data); }
  fx(ev) { this.io.to(this.hostRoom).emit('fx', ev); }
  leaderboard(limit = 10) { return this.ranked().slice(0, limit).filter(p => p.score > 0).map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, score: Math.round(p.score), memScore: Math.round(p.memScore), knowScore: Math.round(p.knowScore) })); }
  // phòng trưng bày “chuẩn” để vẽ trên màn chiếu (không theo bố cục riêng của học sinh nào)
  hostRoomView() {
    const c = this.cur; if (!c) return null;
    const cap = clamp(+this.settings.exhibits || G.DEFAULTS.exhibits, 4, G.MAX_ROOM);
    const lists = c.qis.map(qi => this.exh[qi].items.map((_, k) => ({ qi, k }))); const out = []; const keys = new Set(); let more = true;
    while (out.length < cap && more) { more = false; for (const l of lists) { while (l.length) { const ref = l.shift(); const key = this.keyOf(ref); if (keys.has(key)) continue; keys.add(key); out.push(ref); more = true; break; } if (out.length >= cap) break; } }
    return { round: c.round, key: c.info.key, name: c.info.name, exhibits: out.map(ref => this.item(ref)) };
  }
  // phòng riêng của học sinh theo từng bước – KHÔNG có vị trí gốc / đáp án trước khi nộp
  stationView(p) {
    const c = this.cur;
    if (!c || !['brief', 'observe', 'dark', 'task', 'reveal'].includes(this.phase)) return null;
    const s = this.stOf(p); const ph = this.phase;
    const base = { round: c.round, total: this.rounds, name: c.info.name, key: c.info.key, memText: c.info.mem, phase: ph, until: ph === 'task' ? c.until : this.phaseUntil, closed: c.closed, solo: this.solo, n: s.slots.length };
    if (ph === 'brief' || ph === 'dark') return base;
    if (ph === 'observe') return { ...base, slots: s.slots.map(ref => this.item(ref)) };
    const tray = s.tray.map(tr => ({ id: tr.id, ...this.item(tr.ref) }));
    let slots;
    if (s.mode === 'restore') slots = s.slots.map((ref, i) => (s.vanish.includes(i) ? { empty: true } : this.item(ref)));
    else if (s.mode === 'change') slots = s.shown.map(ref => this.item(ref));
    else slots = s.slots.map((ref, i) => (s.boxed.includes(i) ? { box: s.boxed.indexOf(i) + 1 } : this.item(ref)));
    const memv = { mode: s.mode, k: s.mode === 'change' ? s.k : s.mode === 'restore' ? s.tray.length : s.boxed.length, slots, tray: s.mode === 'change' ? [] : tray,
      done: !!s.mem, result: s.mem ? { hits: s.mem.hits, total: s.mem.total, points: s.mem.pts, detail: s.mem.detail, solution: this.memSolution(s) } : null };
    if (ph === 'reveal') memv.original = s.slots.map(ref => this.item(ref));
    const tasks = s.tasks.map(tk => {
      const e = this.exh[tk.qi]; const q = this.questions[tk.qi];
      const o = { ti: tk.ti, kind: e.kind, mode: e.mode, task: G.TASKS[e.kind]?.short || '', multi: !!e.multi, prompt: e.prompt, media: e.media || null, blanks: e.blanks || 0, pts: tk.pts,
        items: tk.perm.map(i => ({ text: e.items[i].text, image: e.items[i].image || '' })), labels: tk.lperm.map(i => e.labels[i]), done: !!tk.res };
      if (e.mode === 'tf' || e.mode === 'tfmulti') o.labels = e.labels.slice();
      if (tk.res || ph === 'reveal') { o.result = tk.res ? { ratio: tk.res.ratio, points: tk.res.pts } : { ratio: 0, points: 0, none: true }; o.solution = this.knowSolution(e, tk); o.explanation = q.data.explanation || ''; o.answerText = G.answerText(e); }
      return o;
    });
    return { ...base, mem: memv, tasks };
  }
  phasePayload(extra = {}) {
    const base = {
      phase: this.phase, name: G.PHASES[this.phase] || '', round: this.round, total: this.rounds,
      until: this.phaseUntil, serverNow: now(), paused: this.paused, solo: this.solo, title: this.setTitle, className: this.settings.className || '',
      roundName: this.cur ? this.cur.info.name : '', roundKey: this.cur ? this.cur.info.key : '', event: this.cur ? this.cur.event : null,
      leaderboard: this.leaderboardVisible ? this.leaderboard(5) : null,
    };
    if (this.phase === 'reveal' && this.history.length) base.reveal = this.revealPublic(this.history[this.history.length - 1]);
    if (['awaken', 'results', 'ended'].includes(this.phase) && this.results) base.results = this.results;
    return { ...base, ...extra };
  }
  broadcastPhase(extra = {}) {
    const pl = this.phasePayload(extra);
    // phòng trưng bày “chuẩn” chỉ gửi cho màn chiếu
    const forPlayers = { ...pl }; if (forPlayers.observe) forPlayers.observe = { ...forPlayers.observe, room: undefined }; if (forPlayers.reveal) forPlayers.reveal = { ...forPlayers.reveal, room: undefined };
    this.io.to(this.rid).emit('phase', forPlayers);
    this.io.to(this.hostRoom).emit('phase', { ...pl, host: this.hostRound() });
  }
  selfPayload(p) {
    return { id: p.id, name: p.name, look: p.look, score: Math.round(p.score), memScore: Math.round(p.memScore), knowScore: Math.round(p.knowScore), memHit: p.memHit, memTotal: p.memTotal, knowOk: p.knowOk, knowN: p.knowN, streak: p.streak, serverNow: now(), station: this.stationView(p) };
  }
  sendSelf(p) { if (p.socketId) this.io.to(p.socketId).emit('self', this.selfPayload(p)); }
  broadcastSelves() { for (const p of this.players.values()) this.sendSelf(p); }
  rosterPayload() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, connected: p.connected })); }
  pushRoster() { if (this._rosterTimer) return; this._rosterTimer = setTimeout(() => { this._rosterTimer = null; this.io.to(this.hostRoom).emit('roster', this.rosterPayload()); }, 400); }
  // màn trình chiếu: tiến độ cả lớp (ẩn danh, không lộ đáp án khi đang làm)
  hostRound() {
    const c = this.cur; if (!c) return null;
    const ps = [...this.players.values()];
    let memDone = 0, mh = 0, mt = 0; for (const p of ps) { const s = c.st.get(p.id); if (s && s.mem) { memDone++; mh += s.mem.hits; mt += s.mem.total; } }
    const tasks = c.qis.map((qi, ti) => {
      const e = this.exh[qi]; const q = this.questions[qi]; let n = 0, full = 0, sum = 0;
      for (const p of ps) { const s = c.st.get(p.id); const tk = s && s.tasks[ti]; if (tk && tk.res) { n++; sum += tk.res.ratio; if (tk.res.ratio >= 1) full++; } }
      return { ti, qi, type: q.type, task: G.TASKS[q.type]?.short || '', prompt: G.plain(e.prompt || q.data.text).slice(0, 140), items: e.items.length, progress: { answered: n, full, rate: n ? Math.round(sum / n * 100) : 0 } };
    });
    let doneP = 0; for (const p of ps) if (p.connected && this.playerDone(p)) doneP++;
    return { round: c.round, name: c.info.name, key: c.info.key, mem: c.info.mem, event: c.event, until: c.until, closed: c.closed, taskStart: c.taskStart,
      memProgress: { done: memDone, hits: mh, total: mt, rate: mt ? Math.round(mh / mt * 100) : 0 }, tasks, doneP };
  }
  hostState() {
    const players = [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, connected: p.connected, score: Math.round(p.score), memScore: Math.round(p.memScore), knowScore: Math.round(p.knowScore), memHit: p.memHit, knowOk: p.knowOk, done: this.cur ? this.playerDone(p) : false }));
    return {
      code: this.code, sessionId: this.sessionId, setTitle: this.setTitle, settings: this.settings, phase: this.phase, paused: this.paused, locked: this.locked,
      round: this.round, total: this.rounds, players, connectedCount: this.connectedPlayers().length, usableCount: this.usable.length, plan: this.planPublic(),
      leaderboard: this.leaderboard(10), leaderboardVisible: this.leaderboardVisible,
      history: this.history.map(h => ({ round: h.round, name: h.name, memRate: h.mem.rate, tasks: h.tasks.map(t => ({ prompt: G.plain(t.prompt).slice(0, 100), rate: t.stats.rate, full: t.stats.full, attempted: t.stats.attempted })) })),
      estimateSec: G.estimateSec(this.rounds, obsSecOf(this.settings), ansSecOf(this.settings)), round_: this.hostRound(),
    };
  }
  pushState(immediate) {
    if (!immediate) { this._stateDirty = true; return; }
    this._stateDirty = false; this.io.to(this.hostRoom).emit('state', this.hostState());
  }
}

module.exports = { MuseumRoom, usableQuestions, planRounds, obsSecOf, ansSecOf };
