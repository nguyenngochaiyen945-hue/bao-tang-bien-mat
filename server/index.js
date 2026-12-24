// Máy chủ chính: REST API + Socket.IO + phục vụ giao diện
'use strict';
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const QRCode = require('qrcode');
const bcrypt = require('bcryptjs');
const { Server } = require('socket.io');
const { db, tx, DATA_DIR } = require('./db');
const Q = require('./questions');
const { parseWorkbook, parseWordText, templateWorkbook, docxToText } = require('./importer');
const { MuseumRoom, usableQuestions, planRounds, obsSecOf, ansSecOf } = require('./game/museumroom');
const { LOOKS, DEFAULT_SETTINGS } = require('./game/catalog');
const N = require('../public/js/shared/gallery.mjs');
const reports = require('./reports');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000, maxHttpBufferSize: 1e6, cors: { origin: false } });

const rooms = new Map(); // code -> Room
const now = () => Date.now();

app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ---------------- Xác thực giáo viên ----------------
const COOKIE = 'dt_token';
function teacherFromToken(token) {
  if (!token) return null;
  const row = db.prepare('SELECT t.id, t.email, t.name, t.school, a.expires_at FROM auth_tokens a JOIN teachers t ON t.id=a.teacher_id WHERE a.token=?').get(token);
  if (!row || row.expires_at < now()) return null;
  return { id: row.id, email: row.email, name: row.name, school: row.school };
}
function auth(req, res, next) {
  const t = teacherFromToken(req.cookies[COOKIE]);
  if (!t) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
  req.teacher = t; next();
}
function issueToken(res, teacherId, req) {
  const token = crypto.randomBytes(32).toString('base64url');
  const ttl = 30 * 24 * 3600 * 1000;
  db.prepare('INSERT INTO auth_tokens (token, teacher_id, expires_at) VALUES (?,?,?)').run(token, teacherId, now() + ttl);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: ttl });
}
const loginAttempts = new Map();
function limited(key) {
  const e = loginAttempts.get(key) || { n: 0, t: now() };
  if (now() - e.t > 15 * 60000) { e.n = 0; e.t = now(); }
  e.n++; loginAttempts.set(key, e);
  return e.n > 20;
}
const wrap = (fn) => (req, res) => { try { const r = fn(req, res); if (r && r.catch) r.catch(e => fail(res, e)); } catch (e) { fail(res, e); } };
function fail(res, e) { console.error(e); if (!res.headersSent) res.status(400).json({ error: e.message || 'Có lỗi xảy ra.' }); }

app.post('/api/auth/register', wrap((req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const name = String(req.body.name || '').trim().slice(0, 80);
  const pw = String(req.body.password || '').normalize('NFC');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Email không hợp lệ.');
  if (!name) throw new Error('Vui lòng nhập họ tên.');
  if (pw.length < 6) throw new Error('Mật khẩu cần ít nhất 6 ký tự.');
  if (db.prepare('SELECT 1 FROM teachers WHERE email=?').get(email)) throw new Error('Email này đã được đăng ký.');
  const info = db.prepare('INSERT INTO teachers (email, name, school, pass_hash, created_at) VALUES (?,?,?,?,?)').run(email, name, String(req.body.school || '').slice(0, 120), bcrypt.hashSync(pw, 10), now());
  const id = Number(info.lastInsertRowid);
  createSampleSet(id);
  issueToken(res, id, req);
  res.json({ ok: true });
}));
// so mật khẩu: chấp nhận cả các cách mã hóa chữ có dấu khác nhau (bàn phím tiếng Việt) và khoảng trắng thừa ở hai đầu
const pwVariants = (p) => [...new Set([p, p.normalize('NFC'), p.normalize('NFD'), p.trim(), p.trim().normalize('NFC'), p.trim().normalize('NFD')])];
const pwOk = (p, hash) => pwVariants(String(p || '')).some(v => bcrypt.compareSync(v, hash));
app.post('/api/auth/login', wrap((req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (limited(req.ip + email)) throw new Error('Bạn đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  const t = db.prepare('SELECT * FROM teachers WHERE email=?').get(email);
  if (!t || !pwOk(req.body.password, t.pass_hash)) throw new Error('Email hoặc mật khẩu không đúng.');
  issueToken(res, t.id, req);
  res.json({ ok: true });
}));
app.post('/api/auth/logout', (req, res) => {
  if (req.cookies[COOKIE]) db.prepare('DELETE FROM auth_tokens WHERE token=?').run(req.cookies[COOKIE]);
  res.clearCookie(COOKIE); res.json({ ok: true });
});
app.get('/api/auth/me', auth, (req, res) => res.json(req.teacher));
app.put('/api/auth/me', auth, wrap((req, res) => {
  const { name, school, password, newPassword } = req.body;
  if (name) db.prepare('UPDATE teachers SET name=?, school=? WHERE id=?').run(String(name).slice(0, 80), String(school || '').slice(0, 120), req.teacher.id);
  if (newPassword) {
    const t = db.prepare('SELECT pass_hash FROM teachers WHERE id=?').get(req.teacher.id);
    if (!pwOk(password, t.pass_hash)) throw new Error('Mật khẩu hiện tại không đúng.');
    if (String(newPassword).length < 6) throw new Error('Mật khẩu mới cần ít nhất 6 ký tự.');
    db.prepare('UPDATE teachers SET pass_hash=? WHERE id=?').run(bcrypt.hashSync(String(newPassword).normalize('NFC'), 10), req.teacher.id);
  }
  res.json({ ok: true });
}));

// ---------------- Bộ câu hỏi ----------------
const qRow = (r) => ({ id: r.id, set_id: r.set_id, position: r.position, type: r.type, level: r.level, points: r.points, time_limit: r.time_limit, data: JSON.parse(r.data) });
function ownSet(req, id) {
  const s = db.prepare('SELECT * FROM question_sets WHERE id=? AND teacher_id=?').get(id, req.teacher.id);
  if (!s) throw new Error('Không tìm thấy bộ câu hỏi.');
  return s;
}
function ownQuestion(req, qid) {
  const q = db.prepare('SELECT q.* FROM questions q JOIN question_sets s ON s.id=q.set_id WHERE q.id=? AND s.teacher_id=?').get(qid, req.teacher.id);
  if (!q) throw new Error('Không tìm thấy câu hỏi.');
  return q;
}
const touch = (setId) => db.prepare('UPDATE question_sets SET updated_at=? WHERE id=?').run(now(), setId);
const meta = (b) => ({ title: String(b.title || '').trim().slice(0, 200), subject: String(b.subject || '').slice(0, 80), grade: String(b.grade || '').slice(0, 40), topic: String(b.topic || '').slice(0, 200), lesson: String(b.lesson || '').slice(0, 200), description: String(b.description || '').slice(0, 2000) });

app.get('/api/sets', auth, (req, res) => {
  const rows = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM questions q WHERE q.set_id=s.id) AS count FROM question_sets s WHERE teacher_id=? ORDER BY updated_at DESC`).all(req.teacher.id);
  res.json(rows);
});
app.post('/api/sets', auth, wrap((req, res) => {
  const m = meta(req.body); if (!m.title) throw new Error('Vui lòng nhập tên bộ câu hỏi.');
  const info = db.prepare('INSERT INTO question_sets (teacher_id,title,subject,grade,topic,lesson,description,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(req.teacher.id, m.title, m.subject, m.grade, m.topic, m.lesson, m.description, now(), now());
  res.json({ id: Number(info.lastInsertRowid) });
}));
app.get('/api/sets/:id', auth, wrap((req, res) => {
  const s = ownSet(req, req.params.id);
  s.questions = db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY position, id').all(s.id).map(qRow);
  res.json(s);
}));
app.put('/api/sets/:id', auth, wrap((req, res) => {
  ownSet(req, req.params.id); const m = meta(req.body); if (!m.title) throw new Error('Vui lòng nhập tên bộ câu hỏi.');
  db.prepare('UPDATE question_sets SET title=?, subject=?, grade=?, topic=?, lesson=?, description=?, updated_at=? WHERE id=?').run(m.title, m.subject, m.grade, m.topic, m.lesson, m.description, now(), req.params.id);
  res.json({ ok: true });
}));
app.delete('/api/sets/:id', auth, wrap((req, res) => { ownSet(req, req.params.id); db.prepare('DELETE FROM question_sets WHERE id=?').run(req.params.id); res.json({ ok: true }); }));
app.post('/api/sets/:id/duplicate', auth, wrap((req, res) => {
  const s = ownSet(req, req.params.id);
  const id = tx(() => {
    const info = db.prepare('INSERT INTO question_sets (teacher_id,title,subject,grade,topic,lesson,description,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(req.teacher.id, s.title + ' (bản sao)', s.subject, s.grade, s.topic, s.lesson, s.description, now(), now());
    const nid = Number(info.lastInsertRowid);
    db.prepare('INSERT INTO questions (set_id,position,type,level,points,time_limit,data,created_at,updated_at) SELECT ?,position,type,level,points,time_limit,data,?,? FROM questions WHERE set_id=?').run(nid, now(), now(), s.id);
    return nid;
  });
  res.json({ id });
}));
app.post('/api/sets/:id/practice', auth, wrap((req, res) => {
  const s = ownSet(req, req.params.id);
  let code = s.practice_code;
  if (!code) code = crypto.randomBytes(5).toString('base64url');
  db.prepare('UPDATE question_sets SET practice_code=?, practice_enabled=? WHERE id=?').run(code, req.body.enabled ? 1 : 0, s.id);
  res.json({ code, enabled: !!req.body.enabled, url: `${baseUrl(req)}/tu-hoc?ma=${code}` });
}));

function insertQuestion(setId, nq, position) {
  const pos = position ?? ((db.prepare('SELECT MAX(position) m FROM questions WHERE set_id=?').get(setId).m ?? -1) + 1);
  const info = db.prepare('INSERT INTO questions (set_id,position,type,level,points,time_limit,data,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)').run(setId, pos, nq.type, nq.level, nq.points, nq.time_limit, JSON.stringify(nq.data), now(), now());
  return Number(info.lastInsertRowid);
}
app.post('/api/sets/:id/questions', auth, wrap((req, res) => {
  ownSet(req, req.params.id); const nq = Q.normalizeQuestion(req.body);
  const id = insertQuestion(+req.params.id, nq); touch(req.params.id);
  res.json(qRow(db.prepare('SELECT * FROM questions WHERE id=?').get(id)));
}));
app.post('/api/sets/:id/questions/bulk', auth, wrap((req, res) => {
  ownSet(req, req.params.id);
  const list = (req.body.questions || []).map(q => Q.normalizeQuestion(q));
  tx(() => list.forEach(nq => insertQuestion(+req.params.id, nq)));
  touch(req.params.id); res.json({ added: list.length });
}));
app.put('/api/questions/:qid', auth, wrap((req, res) => {
  const q = ownQuestion(req, req.params.qid); const nq = Q.normalizeQuestion(req.body);
  db.prepare('UPDATE questions SET type=?, level=?, points=?, time_limit=?, data=?, updated_at=? WHERE id=?').run(nq.type, nq.level, nq.points, nq.time_limit, JSON.stringify(nq.data), now(), q.id);
  touch(q.set_id); res.json(qRow(db.prepare('SELECT * FROM questions WHERE id=?').get(q.id)));
}));
app.delete('/api/questions/:qid', auth, wrap((req, res) => { const q = ownQuestion(req, req.params.qid); db.prepare('DELETE FROM questions WHERE id=?').run(q.id); touch(q.set_id); res.json({ ok: true }); }));
app.post('/api/questions/:qid/duplicate', auth, wrap((req, res) => {
  const q = ownQuestion(req, req.params.qid);
  const id = tx(() => {
    db.prepare('UPDATE questions SET position=position+1 WHERE set_id=? AND position>?').run(q.set_id, q.position);
    return insertQuestion(q.set_id, { type: q.type, level: q.level, points: q.points, time_limit: q.time_limit, data: JSON.parse(q.data) }, q.position + 1);
  });
  touch(q.set_id); res.json({ id });
}));
app.put('/api/sets/:id/order', auth, wrap((req, res) => {
  ownSet(req, req.params.id);
  const up = db.prepare('UPDATE questions SET position=? WHERE id=? AND set_id=?');
  tx(() => (req.body.ids || []).forEach((qid, i) => up.run(i, qid, req.params.id)));
  touch(req.params.id); res.json({ ok: true });
}));
app.post('/api/sets/:id/bulk-update', auth, wrap((req, res) => {
  // áp dụng thời gian/điểm cho nhiều câu
  ownSet(req, req.params.id);
  const { time_limit, points } = req.body;
  if (time_limit) db.prepare('UPDATE questions SET time_limit=? WHERE set_id=?').run(Math.max(5, Math.min(3600, +time_limit)), req.params.id);
  if (points != null && points !== '') db.prepare('UPDATE questions SET points=? WHERE set_id=?').run(Math.max(0, Math.min(10000, +points)), req.params.id);
  touch(req.params.id); res.json({ ok: true });
}));

// ---------------- Nhập hàng loạt & tệp đa phương tiện ----------------
const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
app.post('/api/import/parse', auth, memUpload.single('file'), wrap((req, res) => {
  let r;
  if (req.file) {
    const name = req.file.originalname.toLowerCase();
    if (/\.(xlsx|xls|csv|ods)$/.test(name)) r = parseWorkbook(req.file.buffer, name);
    else if (/\.txt$/.test(name)) r = parseWordText(req.file.buffer.toString('utf8'));
    else if (/\.docx$/.test(name)) r = parseWordText(docxToText(req.file.buffer));
    else throw new Error('Chỉ hỗ trợ tệp .xlsx, .xls, .csv, .ods, .docx hoặc .txt');
  } else r = parseWordText(req.body.text || '');
  res.json(r);
}));
app.get('/api/import/template', (req, res) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="mau-nhap-bao-tang.xlsx"; filename*=UTF-8''${encodeURIComponent('Mẫu nhập câu hỏi - Bảo Tàng Biến Mất.xlsx')}`);
  res.send(templateWorkbook());
});
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const diskUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, f, cb) => cb(null, crypto.randomBytes(12).toString('hex') + (path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '')),
  }),
  limits: { fileSize: 40 * 1024 * 1024 },
  fileFilter: (req, f, cb) => cb(null, /^(image|audio|video)\//.test(f.mimetype) && !/svg/.test(f.mimetype)),
});
app.post('/api/upload', auth, diskUpload.single('file'), wrap((req, res) => {
  if (!req.file) throw new Error('Tệp không hợp lệ (chỉ nhận ảnh, âm thanh, video; tối đa 40MB).');
  db.prepare('INSERT INTO media (teacher_id, filename, original_name, mime, size, created_at) VALUES (?,?,?,?,?,?)').run(req.teacher.id, req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, now());
  const type = req.file.mimetype.split('/')[0];
  res.json({ url: '/uploads/' + req.file.filename, type });
}));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'") }));

app.get('/api/meta', (req, res) => res.json({ types: Q.TYPES, levels: Q.LEVELS, looks: LOOKS, defaults: DEFAULT_SETTINGS, avatars: N.AVATARS, timing: N.DEFAULTS, rounds: N.ROUNDS, tasks: N.TASKS, titles: N.TITLES, events: N.EVENTS, difficulty: N.DIFFICULTY }));
// kiểm tra bộ câu hỏi trước khi mở phòng: số câu dùng được, số hiện vật, câu bị bỏ qua, kế hoạch các phòng trưng bày
app.get('/api/sets/:id/room-check', auth, wrap((req, res) => {
  const s = ownSet(req, req.params.id);
  const qs = db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY position, id').all(s.id).map(qRow);
  const levels = String(req.query.levels || '').split(',').map(Number).filter(l => l >= 1 && l <= 3);
  const { list, skipped } = usableQuestions(qs, levels);
  const byType = Object.fromEntries(N.TASK_KEYS.map(t => [t, list.filter(i => qs[i].type === t).length]));
  const settings = sanitizeSettings({ ...DEFAULT_SETTINGS, rounds: req.query.rounds, perRound: req.query.perRound, observeSec: req.query.observeSec, answerSec: req.query.answerSec, exhibits: req.query.exhibits, difficulty: req.query.difficulty, levels, events: req.query.events !== '0' });
  const plan = planRounds(qs, list, settings, 7).map((x, i) => ({ round: i + 1, key: x.info.key, name: x.info.name, mem: x.info.mem, event: x.event,
    exhibits: Math.min(settings.exhibits, x.qis.reduce((a, qi) => a + N.toExhibit(qs[qi]).items.length, 0)),
    items: x.qis.map(qi => ({ index: qi + 1, type: qs[qi].type, items: N.toExhibit(qs[qi]).items.length, text: N.plain(qs[qi].data.text).slice(0, 90) })) }));
  const used = new Set(plan.flatMap(r => r.items.map(it => it.index)));
  const exhibits = list.reduce((a, i) => a + N.toExhibit(qs[i]).items.length, 0);
  res.json({ total: qs.length, usable: list.length, exhibits, byType, skipped, plan, used: used.size, unused: list.filter(i => !used.has(i + 1)).map(i => i + 1),
    observeSec: obsSecOf(settings), answerSec: ansSecOf(settings), estimateSec: N.estimateSec(settings.rounds, obsSecOf(settings), ansSecOf(settings)) });
}));
// xem trước hiện vật và nhiệm vụ kiến thức (giáo viên)
app.post('/api/exhibit-preview', auth, wrap((req, res) => {
  let q;
  try { q = Q.normalizeQuestion(req.body || {}); } catch (e) { return res.json({ ok: false, error: e.message }); }
  const e = N.toExhibit(q);
  res.json({ ok: true, exhibit: { ...e, styles: e.items.map(it => N.exhibitStyle(it, 0)) }, answerText: N.answerText(e), task: N.TASKS[q.type] });
}));

// ---------------- Phòng chơi ----------------
function baseUrl(req) { return process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : `${req.protocol}://${req.get('host')}`; }
function newCode() {
  for (let i = 0; i < 1000; i++) {
    const c = String(crypto.randomInt(100000, 1000000));
    if (!rooms.has(c)) return c;
  }
  throw new Error('Không tạo được mã phòng, thử lại.');
}
function sanitizeSettings(st) {
  const num = (v, a, b, d) => { v = +v; return Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d; };
  st.minutes = num(st.minutes, 2, 30, 6);
  st.rounds = num(st.rounds, 1, N.MAX_ROUNDS, 3);
  st.perRound = num(st.perRound, 1, 4, 2);
  st.exhibits = num(st.exhibits, 4, N.MAX_ROOM, 6);
  st.observeSec = num(st.observeSec, 5, 60, 12);
  st.answerSec = num(st.answerSec, 20, 300, 45);
  st.difficulty = N.DIFFICULTY[st.difficulty] ? st.difficulty : 'normal';
  st.levels = [...new Set((Array.isArray(st.levels) ? st.levels : []).map(Number).filter(l => l >= 1 && l <= 3))];
  st.className = String(st.className || '').replace(/[<>]/g, '').trim().slice(0, 20);
  for (const k of ['events', 'voice', 'showLeaderboard', 'requireStudentCode']) st[k] = !!st[k];
  return st;
}
app.post('/api/rooms', auth, wrap(async (req, res) => {
  const s = ownSet(req, req.body.setId);
  let questions = db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY position, id').all(s.id).map(qRow);
  if (!questions.length) throw new Error('Bộ câu hỏi chưa có câu hỏi nào.');
  const settings = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (req.body.settings && req.body.settings[k] !== undefined) settings[k] = req.body.settings[k];
  sanitizeSettings(settings);
  if (!usableQuestions(questions, settings.levels).list.length) throw new Error('Không có câu hỏi nào dùng được (kiểm tra mức độ đã chọn).');
  const code = newCode();
  const info = db.prepare('INSERT INTO game_sessions (teacher_id,set_id,set_title,code,mode,settings,questions_snapshot,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(req.teacher.id, s.id, s.title, code, 'class', JSON.stringify(settings), JSON.stringify(questions), 'lobby', now());
  const room = new MuseumRoom({ io, code, sessionId: Number(info.lastInsertRowid), teacherId: req.teacher.id, setTitle: s.title, questions, settings });
  rooms.set(code, room);
  res.json({ code, sessionId: room.sessionId });
}));
app.get('/api/rooms/active', auth, (req, res) => {
  res.json([...rooms.values()].filter(r => r.teacherId === req.teacher.id && r.phase !== 'ended').map(r => ({ code: r.code, title: r.setTitle, phase: r.phase, players: r.players.size, createdAt: r.createdAt })));
});
app.get('/api/rooms/:code/info', auth, wrap(async (req, res) => {
  const r = rooms.get(req.params.code);
  if (!r || r.teacherId !== req.teacher.id) throw new Error('Không tìm thấy phòng.');
  const url = `${baseUrl(req)}/play?code=${r.code}`;
  const qr = await QRCode.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2a1146', light: '#ffffff' } });
  res.json({ code: r.code, url, qr, base: baseUrl(req) });
}));
app.get('/api/public/room/:code', (req, res) => {
  const r = rooms.get(String(req.params.code));
  if (!r) return res.json({ exists: false });
  res.json({ exists: true, locked: r.locked, phase: r.phase, title: r.setTitle, requireStudentCode: r.settings.requireStudentCode });
});

// ---------------- Lịch sử & báo cáo ----------------
app.get('/api/sessions', auth, (req, res) => {
  res.json(db.prepare(`SELECT g.id, g.code, g.set_title, g.mode, g.status, g.boss_defeated, g.created_at, g.started_at, g.ended_at,
    (SELECT COUNT(*) FROM session_players p WHERE p.session_id=g.id) AS players FROM game_sessions g WHERE teacher_id=? ORDER BY created_at DESC LIMIT 300`).all(req.teacher.id)
    .map(s => ({ ...s, live: rooms.has(s.code) && rooms.get(s.code).sessionId === s.id && rooms.get(s.code).phase !== 'ended' })));
});
app.get('/api/sessions/:id/report', auth, wrap((req, res) => {
  const r = reports.buildReport(+req.params.id, req.teacher.id); if (!r) throw new Error('Không tìm thấy buổi chơi.');
  res.json(r);
}));
app.get('/api/sessions/:id/export.:fmt', auth, wrap((req, res) => {
  const r = reports.buildReport(+req.params.id, req.teacher.id); if (!r) throw new Error('Không tìm thấy buổi chơi.');
  const base = `bao-cao-${r.session.code}-${new Date(r.session.created_at).toISOString().slice(0, 10)}`;
  if (req.params.fmt === 'xlsx') { res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition', `attachment; filename="${base}.xlsx"`); return res.send(reports.toXlsx(r)); }
  if (req.params.fmt === 'csv') { res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="${base}.csv"`); return res.send(reports.toCsv(r)); }
  if (req.params.fmt === 'pdf') { res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="${base}.pdf"`); return reports.toPdf(r, res); }
  throw new Error('Định dạng không hỗ trợ.');
}));
app.delete('/api/sessions/:id', auth, wrap((req, res) => { db.prepare('DELETE FROM game_sessions WHERE id=? AND teacher_id=?').run(req.params.id, req.teacher.id); res.json({ ok: true }); }));
app.post('/api/answers/:id/grade', auth, wrap((req, res) => {
  const a = db.prepare('SELECT a.*, g.questions_snapshot, g.teacher_id FROM answers a JOIN game_sessions g ON g.id=a.session_id WHERE a.id=?').get(req.params.id);
  if (!a || a.teacher_id !== req.teacher.id) throw new Error('Không tìm thấy bài làm.');
  const q = JSON.parse(a.questions_snapshot)[a.q_index];
  const pts = Math.max(0, Math.min(q.points, +req.body.points || 0));
  const ratio = q.points ? pts / q.points : 0;
  tx(() => {
    db.prepare('UPDATE answers SET points=?, ratio=?, is_correct=?, graded=1, teacher_comment=? WHERE id=?').run(pts, ratio, ratio >= 0.5 ? 1 : 0, String(req.body.comment || '').slice(0, 2000), a.id);
    const sum = db.prepare('SELECT SUM(points+speed_bonus) s FROM answers WHERE player_id=?').get(a.player_id).s || 0;
    db.prepare('UPDATE session_players SET knowledge=? WHERE id=?').run(sum, a.player_id);
  });
  res.json({ ok: true });
}));

// ---------------- Chế độ tự học (công khai, không cần tài khoản) ----------------
function practiceSet(code) {
  const s = db.prepare('SELECT * FROM question_sets WHERE practice_code=? AND practice_enabled=1').get(String(code));
  if (!s) throw new Error('Mã tự học không tồn tại hoặc đã bị tắt.');
  return s;
}
// Tự luyện: học sinh tự tham quan bảo tàng riêng (phòng một người, không lưu vào lịch sử lớp)
app.get('/api/practice/:code', wrap((req, res) => {
  const s = practiceSet(req.params.code);
  const qs = db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY position, id').all(s.id).map(qRow);
  const { list } = usableQuestions(qs);
  res.json({ title: s.title, subject: s.subject, grade: s.grade, count: list.length, exhibits: list.reduce((a, i) => a + N.toExhibit(qs[i]).items.length, 0) });
}));
app.post('/api/practice/:code/finish', wrap((req, res) => {
  const s = practiceSet(req.params.code);
  db.prepare('INSERT INTO practice_attempts (set_id,name,student_code,correct,total,knowledge,created_at) VALUES (?,?,?,?,?,?,?)').run(s.id, String(req.body.name || '').slice(0, 60), String(req.body.studentCode || '').slice(0, 30), +req.body.correct || 0, +req.body.total || 0, +req.body.knowledge || 0, now());
  res.json({ ok: true });
}));
app.get('/api/sets/:id/practice-attempts', auth, wrap((req, res) => { ownSet(req, req.params.id); res.json(db.prepare('SELECT * FROM practice_attempts WHERE set_id=? ORDER BY created_at DESC LIMIT 500').all(req.params.id)); }));

// ---------------- Giao diện ----------------
app.use('/vendor/katex', express.static(path.join(ROOT, 'node_modules/katex/dist'), { maxAge: '30d' }));
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'], maxAge: 0, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
const page = (f) => (req, res) => res.sendFile(path.join(ROOT, 'public', f));
app.get('/giao-vien', page('teacher.html'));
app.get('/trinh-chieu', page('host.html'));
app.get('/tu-hoc', page('solo.html'));
app.get('/play', page('play.html'));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size, sockets: io.engine.clientsCount, uptime: process.uptime(), backup: require('./persist').status() }));

// ---------------- Socket.IO ----------------
function parseCookie(str) { const o = {}; String(str || '').split(';').forEach(kv => { const i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i).trim()] = decodeURIComponent(kv.slice(i + 1).trim()); }); return o; }
const safe = (fn) => (...args) => { const cb = typeof args[args.length - 1] === 'function' ? args.pop() : () => {}; try { const r = fn(...args); cb(r || { ok: true }); } catch (e) { console.error(e); cb({ error: 'Có lỗi xảy ra, vui lòng thử lại.' }); } };

io.on('connection', (socket) => {
  const teacher = teacherFromToken(parseCookie(socket.handshake.headers.cookie)[COOKIE]);
  // ---- học sinh
  let last = 0;
  const throttle = () => { const t = now(); if (t - last < 120) return true; last = t; return false; };
  const me = () => { const r = rooms.get(socket.data.room); const p = r && r.players.get(socket.data.playerId); return p ? [r, p] : [null, null]; };

  socket.on('player:join', safe((data) => {
    const r = rooms.get(String(data?.code || ''));
    if (!r) return { error: 'Mã phòng không tồn tại hoặc trò chơi đã kết thúc.' };
    const res = r.join(socket, data || {});
    if (res.ok) {
      const p = r.players.get(res.playerId);
      setTimeout(() => { socket.emit('phase', r.phasePayload()); r.sendSelf(p); if (r.phase === 'reveal' && r.cur) socket.emit('reveal', { ...r.revealFor(p, r.cur), restored: true }); if (r.results) socket.emit('final', r.personalFinal(p)); }, 30);
    }
    return res;
  }));
  const R = (name, fn, thr) => socket.on(name, safe((arg) => { if (thr && throttle()) return { error: 'Thao tác quá nhanh.' }; const [r, p] = me(); if (!r) return { error: 'Mất kết nối phòng.' }; return fn(r, p, arg); }));
  R('player:look', (r, p, look) => r.setLook(p, look));
  R('player:mem', (r, p, d) => r.submitMem(p, d || {}));
  R('player:know', (r, p, d) => r.submitKnow(p, d || {}));
  // ---- tự học: một chuyến phiêu lưu riêng cho một học sinh, không lưu vào lịch sử lớp
  socket.on('solo:join', safe((d) => {
    const s = db.prepare('SELECT * FROM question_sets WHERE practice_code=? AND practice_enabled=1').get(String(d?.practiceCode || ''));
    if (!s) return { error: 'Mã tự học không tồn tại hoặc đã bị tắt.' };
    if (rooms.has(socket.data.room) && rooms.get(socket.data.room).solo) { rooms.get(socket.data.room).destroy(); rooms.delete(socket.data.room); }
    const questions = db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY position, id').all(s.id).map(qRow);
    const { list } = usableQuestions(questions);
    if (!list.length) return { error: 'Bộ câu hỏi chưa có hiện vật để tự luyện.' };
    const rounds = Math.max(1, Math.min(3, list.length));
    const settings = sanitizeSettings({ ...DEFAULT_SETTINGS, rounds, perRound: Math.min(2, list.length), observeSec: 15, answerSec: 90, events: true, showLeaderboard: false });
    const code = 'S' + crypto.randomBytes(6).toString('hex');
    const room = new MuseumRoom({ io, code, sessionId: null, teacherId: -1, setTitle: s.title, questions, settings, solo: true });
    room.onSoloDone = (p) => { try { db.prepare('INSERT INTO practice_attempts (set_id,name,student_code,correct,total,knowledge,created_at) VALUES (?,?,?,?,?,?,?)').run(s.id, p.name.slice(0, 60), p.studentCode || '', p.memHit + p.knowOk, p.memTotal + p.knowN, Math.round(p.score), now()); } catch (e) { console.error(e); } };
    rooms.set(code, room);
    const res = room.join(socket, { name: String(d.name || 'Em').slice(0, 40) || 'Em', studentCode: d.studentCode, look: d.look });
    if (res.error) return res;
    const p = room.players.get(res.playerId); room.solo_set = s.id;
    setTimeout(() => { socket.emit('phase', room.phasePayload()); room.sendSelf(p); }, 80);
    return { ...res, code };
  }));
  socket.on('solo:start', safe(() => { const [r] = me(); if (!r || !r.solo) return { error: 'Không có phòng tự học.' }; return r.start(); }));

  // ---- giáo viên (màn hình trình chiếu)
  const hostRoom = () => { const r = rooms.get(socket.data.hostOf); return r && teacher && r.teacherId === teacher.id ? r : null; };
  socket.on('host:join', safe((code) => {
    if (!teacher) return { error: 'Vui lòng đăng nhập tài khoản giáo viên.' };
    const r = rooms.get(String(code));
    if (!r || r.teacherId !== teacher.id) return { error: 'Không tìm thấy phòng của bạn.' };
    socket.data.hostOf = r.code; socket.join(r.hostRoom);
    setTimeout(() => { socket.emit('phase', r.phasePayload()); socket.emit('state', r.hostState()); socket.emit('roster', r.rosterPayload()); }, 30);
    return { ok: true };
  }));
  const H = (name, fn) => socket.on(name, safe((arg) => { const r = hostRoom(); if (!r) return { error: 'Không có quyền điều khiển.' }; r.lastActivity = now(); return fn(r, arg); }));
  H('host:start', (r) => r.start());
  H('host:pause', (r) => r.pause());
  H('host:resume', (r) => r.resume());
  H('host:lock', (r, v) => r.setLock(v));
  H('host:next', (r) => r.next());
  H('host:end', (r) => r.end());
  H('host:finish', (r) => r.finish());
  H('host:kick', (r, id) => r.kick(+id));
  H('host:leaderboard', (r, v) => { r.leaderboardVisible = !!v; r.pushState(true); r.broadcastPhase(); });
  H('host:extend', (r, sec) => r.extend(sec));

  socket.on('disconnect', () => {
    const r = rooms.get(socket.data.room);
    if (r && socket.data.playerId) { r.leave(socket); if (r.solo) { r.destroy(); rooms.delete(r.code); } }
  });
});

// dọn phòng cũ
setInterval(() => {
  for (const [code, r] of rooms) {
    const idle = now() - r.lastActivity;
    if ((r.phase === 'ended' && idle > 2 * 3600e3) || idle > 8 * 3600e3) { r.persistAll(); r.destroy(); rooms.delete(code); }
  }
  db.prepare('DELETE FROM auth_tokens WHERE expires_at<?').run(now());
}, 10 * 60e3).unref();

// ---------------- Bộ câu hỏi mẫu cho tài khoản mới ----------------
function sampleSet(teacherId, meta, list) {
  const info = db.prepare('INSERT INTO question_sets (teacher_id,title,subject,grade,topic,lesson,description,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(teacherId, meta.title, meta.subject, meta.grade, meta.topic, 'Bài mẫu', meta.description, now(), now());
  const sid = Number(info.lastInsertRowid);
  list.forEach((q, i) => insertQuestion(sid, Q.normalizeQuestion({ level: 1, points: 100, time_limit: 40, ...q }), i));
}
function createSampleSet(teacherId) {
  sampleSet(teacherId, { title: 'Bảo tàng mẫu: Tin học – Thiết bị và lập trình', subject: 'Tin học', grade: '6–8', topic: 'Thiết bị vào ra, lưu trữ, mạng, Python', description: 'Đủ các dạng: trắc nghiệm, nhiều đáp án, đúng/sai, nối cặp, sắp xếp, điền khuyết, trả lời ngắn, phân loại – có đoạn mã Python.' }, [
    { type: 'dragdrop', level: 1, data: { text: 'Đưa mỗi thiết bị vào đúng phòng trưng bày: thiết bị vào, thiết bị ra hay vừa vào vừa ra?',
      categories: ['Thiết bị vào', 'Thiết bị ra', 'Vừa vào vừa ra'],
      items: [{ text: 'Bàn phím', cat: 0 }, { text: 'Chuột', cat: 0 }, { text: 'Micro', cat: 0 }, { text: 'Máy in', cat: 1 }, { text: 'Loa', cat: 1 }, { text: 'Màn hình cảm ứng', cat: 2 }],
      explanation: 'Thiết bị vào đưa thông tin VÀO máy tính (bàn phím, chuột, micro). Thiết bị ra đưa kết quả RA cho người dùng (máy in, loa). Màn hình cảm ứng vừa nhận thao tác chạm (vào) vừa hiển thị hình ảnh (ra).' } },
    { type: 'single', level: 1, data: { text: 'Hiện vật nào là thiết bị dùng để NHẬP chữ vào máy tính?',
      options: [{ text: 'Bàn phím' }, { text: 'Loa' }, { text: 'Máy chiếu' }, { text: 'Tai nghe' }], correct: 0,
      explanation: 'Bàn phím là thiết bị vào dùng để gõ chữ; loa, máy chiếu, tai nghe là thiết bị ra.' } },
    { type: 'truefalse', level: 1, data: { text: 'Ổ cứng là thiết bị lưu trữ dữ liệu lâu dài, kể cả khi tắt máy.', correct: true, explanation: 'Ổ cứng (đĩa cứng) giữ dữ liệu khi mất điện, khác với bộ nhớ RAM.' } },
    { type: 'match', level: 2, data: { text: 'Ghép mỗi hiện vật mạng máy tính với công dụng của nó.',
      pairs: [{ left: 'Bộ định tuyến (router)', right: 'Chuyển dữ liệu giữa các mạng' }, { left: 'Cáp mạng', right: 'Đường truyền có dây' }, { left: 'Wi-Fi', right: 'Kết nối không dây' }, { left: 'Máy chủ', right: 'Cung cấp dịch vụ, lưu trữ' }],
      explanation: 'Router dẫn đường cho dữ liệu giữa các mạng; cáp và Wi-Fi là đường truyền (có dây / không dây); máy chủ cung cấp dịch vụ như web, thư điện tử.' } },
    { type: 'order', level: 2, data: { text: 'Sắp xếp các đơn vị đo dung lượng từ NHỎ đến LỚN.',
      items: ['Bit', 'Byte', 'Kilôbyte (KB)', 'Mêgabyte (MB)', 'Gigabyte (GB)'],
      explanation: '1 byte = 8 bit; 1 KB ≈ 1024 byte; 1 MB ≈ 1024 KB; 1 GB ≈ 1024 MB.' } },
    { type: 'tfgroup', level: 2, data: { text: 'An toàn khi dùng Internet – mỗi hiện vật mang một nhận định:',
      statements: [{ text: 'Không chia sẻ mật khẩu cho người lạ.', correct: true }, { text: 'Nên bấm vào mọi đường link lạ để xem có gì.', correct: false }, { text: 'Thông tin đăng lên mạng có thể tồn tại rất lâu.', correct: true }],
      explanation: 'Giữ bí mật mật khẩu, cẩn thận với đường link lạ, suy nghĩ trước khi đăng.' } },
    { type: 'fill', level: 2, data: { text: 'Trong Python, lệnh [print] dùng để hiển thị dữ liệu ra màn hình, còn lệnh [input] dùng để nhập dữ liệu từ bàn phím.',
      distractors: ['if', 'for', 'len'], explanation: 'print() in kết quả ra màn hình; input() đọc dữ liệu người dùng gõ vào.' } },
    { type: 'multiple', level: 3, data: { text: 'Những hiện vật nào là thiết bị LƯU TRỮ?',
      options: [{ text: 'USB' }, { text: 'Ổ cứng' }, { text: 'Loa' }, { text: 'Thẻ nhớ' }], correct: [0, 1, 3],
      explanation: 'USB, ổ cứng, thẻ nhớ đều lưu dữ liệu; loa là thiết bị ra.' } },
    { type: 'short', level: 3, data: { text: 'Đoạn mã sau in ra số nào?\n```\ns = 0\nfor i in range(4):\n    s = s + 2\nprint(s)\n```',
      accepted: ['8'], explanation: 'Vòng lặp chạy 4 lần, mỗi lần cộng 2 vào s: 0 → 2 → 4 → 6 → 8.' } },
    { type: 'single', level: 3, data: { text: 'Thuật toán tìm kiếm nhị phân chỉ dùng được khi dãy số…',
      options: [{ text: 'đã được sắp xếp' }, { text: 'có số âm' }, { text: 'có ít hơn 10 số' }, { text: 'toàn số chẵn' }], correct: 0,
      explanation: 'Tìm kiếm nhị phân so sánh với phần tử giữa rồi bỏ đi một nửa – chỉ đúng khi dãy đã sắp xếp.' } },
  ]);
  sampleSet(teacherId, { title: 'Bảo tàng mẫu: Khoa học tự nhiên', subject: 'Khoa học tự nhiên', grade: '6', topic: 'Chất, vật sống, năng lượng, dụng cụ', description: 'Hiện vật có hình ảnh, phân loại, nối cặp, sắp xếp vòng đời, điền khuyết, trả lời ngắn.' }, [
    { type: 'match', level: 1, data: { text: 'Ghép mỗi hiện vật với tên dụng cụ.',
      pairs: [{ left: 'Dụng cụ phóng to vật nhỏ', image: '/mau/kinh-lup.svg', right: 'Kính lúp' }, { left: 'Dụng cụ đo nhiệt độ', image: '/mau/nhiet-ke.svg', right: 'Nhiệt kế' }, { left: 'Hệ gồm Mặt Trời và các hành tinh', image: '/mau/he-mat-troi.png', right: 'Hệ Mặt Trời' }],
      explanation: 'Kính lúp phóng to vật; nhiệt kế đo nhiệt độ; hệ Mặt Trời gồm Mặt Trời và 8 hành tinh quay quanh.' } },
    { type: 'dragdrop', level: 1, data: { text: 'Vật sống hay vật không sống?',
      categories: ['Vật sống', 'Vật không sống'],
      items: [{ text: 'Cây lúa', cat: 0 }, { text: 'Con mèo', cat: 0 }, { text: 'Nấm rơm', cat: 0 }, { text: 'Hòn đá', cat: 1 }, { text: 'Chiếc xe đạp', cat: 1 }, { text: 'Robot hút bụi', cat: 1 }],
      explanation: 'Vật sống có trao đổi chất, lớn lên, sinh sản. Robot dù chuyển động được vẫn là vật không sống.' } },
    { type: 'truefalse', level: 1, data: { text: 'Nước sôi ở 100 °C (ở áp suất thường).', correct: true, explanation: 'Ở áp suất khí quyển bình thường, nước tinh khiết sôi ở 100 °C.' } },
    { type: 'single', level: 2, data: { text: 'Hiện vật nào ở THỂ KHÍ khi ở nhiệt độ phòng?',
      options: [{ text: 'Khí oxygen' }, { text: 'Nước đá' }, { text: 'Dầu ăn' }, { text: 'Muối ăn' }], correct: 0,
      explanation: 'Oxygen là chất khí; nước đá và muối là chất rắn; dầu ăn là chất lỏng.' } },
    { type: 'order', level: 2, data: { text: 'Sắp xếp các giai đoạn phát triển của con ếch.',
      items: ['Trứng', 'Nòng nọc', 'Nòng nọc có chân', 'Ếch con', 'Ếch trưởng thành'],
      explanation: 'Ếch phát triển qua biến thái: trứng → nòng nọc → mọc chân → ếch con → ếch trưởng thành.' } },
    { type: 'fill', level: 2, data: { text: 'Quá trình chất chuyển từ thể lỏng sang thể khí gọi là sự [bay hơi], còn từ thể lỏng sang thể rắn gọi là sự [đông đặc].',
      distractors: ['nóng chảy', 'ngưng tụ'], explanation: 'Lỏng → khí: bay hơi; khí → lỏng: ngưng tụ; rắn → lỏng: nóng chảy; lỏng → rắn: đông đặc.' } },
    { type: 'multiple', level: 3, data: { text: 'Những nguồn năng lượng nào là năng lượng TÁI TẠO?',
      options: [{ text: 'Năng lượng Mặt Trời' }, { text: 'Gió' }, { text: 'Than đá' }, { text: 'Dầu mỏ' }], correct: [0, 1],
      explanation: 'Mặt Trời và gió được tự nhiên bổ sung liên tục; than đá, dầu mỏ là nhiên liệu hóa thạch, không tái tạo.' } },
    { type: 'short', level: 3, data: { text: 'Hành tinh nào gần Mặt Trời nhất?', media: { type: 'image', url: '/mau/he-mat-troi.png' },
      accepted: ['Sao Thủy', 'Thủy tinh', 'Thuỷ tinh', 'Sao Thuỷ'], explanation: 'Sao Thủy là hành tinh gần Mặt Trời nhất trong hệ Mặt Trời.' } },
  ]);
}

server.listen(PORT, () => console.log(`Bảo Tàng Biến Mất đang chạy tại http://localhost:${PORT}`));
