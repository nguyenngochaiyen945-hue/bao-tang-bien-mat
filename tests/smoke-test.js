// Kiểm thử nhanh toàn hệ thống Bảo Tàng Biến Mất: khởi động máy chủ trên CSDL tạm, kiểm tra trang, tài khoản, bộ câu hỏi mẫu,
// 9 dạng câu hỏi → hiện vật, nhập Excel / CSV / Word, một buổi chơi trọn vẹn (quan sát → tắt đèn → khôi phục / tìm thay đổi /
// mở hộp bí ẩn → nhiệm vụ kiến thức → bật đèn xem lại → bảo tàng thức tỉnh → danh hiệu), không lộ vị trí gốc / đáp án trước khi nộp,
// điểm ghi nhớ và điểm kiến thức tách riêng, tạm dừng, kết nối lại, khóa phòng, phân quyền, báo cáo, xuất tệp, tự luyện.
// Chạy: npm test
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { io } = require('socket.io-client');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-'));
let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ĐẠT  ', name); } else { fail++; console.log('  LỖI  ', name, extra); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client() {
  const c = { cookie: '' };
  c.http = async (p, opts = {}) => {
    const isForm = opts.body instanceof FormData;
    const r = await fetch(BASE + p, { method: opts.method || 'GET', headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), cookie: c.cookie }, body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) c.cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, ct, headers: r.headers, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  return c;
}
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(60); } return false; };
const connect = async (extra = {}) => { const s = io(BASE, { transports: ['websocket'], forceNew: true, ...extra }); await new Promise(r => s.on('connect', r)); return s; };
const emit = (s, ev, arg) => new Promise((res) => { const t = setTimeout(() => res({ error: 'timeout' }), 6000); s.emit(ev, arg, (r) => { clearTimeout(t); res(r); }); });
const ik = (it) => `${it.text}|${it.image || ''}`;

let G;
// học sinh kiểm thử (chỉ dùng trong kiểm thử – phòng thật không bao giờ có học sinh ảo)
class Kid {
  constructor(name) { this.name = name; this.self = null; this.phase = null; this.final = null; this.leak = []; this.notices = []; this.reveals = []; this.kicked = null; this.last = 0; this.seen = {}; }
  async join(code, extra = {}) {
    this.s = await connect(); this.wire();
    const r = await emit(this.s, 'player:join', { code, name: this.name, look: { avatar: 'khao', color: 1 }, ...extra });
    if (r.ok) { this.key = r.key; this.id = r.playerId; this.code = code; }
    return r;
  }
  async rejoin() { this.s.close(); this.s = await connect(); this.wire(); return emit(this.s, 'player:join', { code: this.code, key: this.key }); }
  wire() {
    this.s.on('self', d => {
      this.self = d; const st = d.station; if (!st) return;
      if (st.phase === 'observe' && st.slots) this.seen[st.round] = st.slots.map(ik);
      if ((st.phase === 'brief' || st.phase === 'dark') && (st.slots || st.mem)) this.leak.push('st-' + st.phase);
      if (st.phase === 'task' && st.mem) {
        if (!st.mem.done && (st.mem.result || st.mem.original)) this.leak.push('mem-solution');
        if (st.mem.original) this.leak.push('original-in-task');
        for (const t of st.tasks || []) if (!t.done && (t.solution || t.answerText || t.explanation)) this.leak.push('task-solution');
      }
    });
    this.s.on('phase', d => { this.phase = d; if (d.host) this.leak.push('host-data'); if (d.observe?.room || d.reveal?.room) this.leak.push('room-standard'); });
    this.s.on('notice', d => this.notices.push(d));
    this.s.on('reveal', d => this.reveals.push(d));
    this.s.on('final', d => { this.final = d; });
    this.s.on('kicked', d => { this.kicked = d; });
  }
  get st() { return this.self && this.self.station; }
  async act(ev, arg) { const w = 280 - (Date.now() - this.last); if (w > 0) await sleep(w); this.last = Date.now(); return emit(this.s, ev, arg); }
  // trả lời nhiệm vụ ghi nhớ dựa trên những gì CHÍNH bạn ấy đã quan sát (sai cố ý: wrong = true)
  memAnswer(wrong) {
    const st = this.st; const m = st.mem; const seen = this.seen[st.round] || [];
    if (m.mode === 'restore') {
      const empty = m.slots.map((x, i) => (x.empty ? i : -1)).filter(i => i >= 0);
      const place = {}; m.tray.forEach((t, j) => { place[t.id] = wrong ? empty[(j + 1) % empty.length] : seen.findIndex((k, i) => k === ik(t) && empty.includes(i)); });
      return { place };
    }
    if (m.mode === 'change') { const ch = m.slots.map((x, i) => (ik(x) !== seen[i] ? i : -1)).filter(i => i >= 0); return { slots: wrong ? m.slots.map((_, i) => i).filter(i => !ch.includes(i)).slice(0, m.k) : ch }; }
    const fill = {}; m.slots.forEach((x, i) => { if (!x.box) return; const t = wrong ? m.tray.find(t => ik(t) !== seen[i]) : m.tray.find(t => ik(t) === seen[i]); fill[i] = t ? t.id : ''; });
    return { fill };
  }
}
// đáp án đúng theo thứ tự hiển thị của từng học sinh (tra theo nội dung bằng cùng mô-đun với máy chủ)
function solver(questions) {
  const exs = questions.map(q => G.toExhibit(q)).filter(Boolean);
  return (t) => {
    const e = exs.find(e => e.prompt === t.prompt && e.items.length === t.items.length && e.items.every(it => t.items.some(x => ik(x) === ik(it))));
    if (!e) return undefined;
    const disp = (o) => t.items.findIndex(x => ik(x) === ik(e.items[o]));
    switch (e.mode) {
      case 'pick': return e.ans.map(disp);
      case 'tf': return e.ans;
      case 'tfmulti': return t.items.map(x => e.ans[e.items.findIndex(it => ik(it) === ik(x))]);
      case 'match': case 'classify': return t.items.map(x => t.labels.indexOf(e.labels[e.ans[e.items.findIndex(it => ik(it) === ik(x))]]));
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
    case 'short': return 'không biết';
  }
};

async function main() {
  G = await import('../public/js/shared/gallery.mjs');
  const srv = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  const sockets = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch { } await sleep(150); }
    console.log('1. Máy chủ & trang');
    for (const p of ['/', '/giao-vien', '/play', '/tu-hoc', '/trinh-chieu', '/js/play.js', '/js/host.js', '/js/museum.js', '/js/art.js', '/js/audio.js', '/js/common.js', '/js/teacher.js', '/js/qeditor.js', '/js/solo.js', '/js/shared/gallery.mjs', '/css/museum.css', '/health']) {
      const r = await fetch(BASE + p); ok(r.ok, `Tải ${p}`, r.status);
    }
    for (const p of ['/js/depot.js', '/js/shared/post.mjs', '/css/post.css']) ok((await fetch(BASE + p)).status === 404, `Không còn tệp cũ ${p}`);
    const idx = await (await fetch(BASE + '/')).text(); ok(idx.includes('BẢO TÀNG') && idx.includes('BIẾN MẤT') && !/Bưu Điện|BƯU ĐIỆN/.test(idx), 'Trang chủ mang tên Bảo Tàng Biến Mất');
    for (const p of ['/giao-vien', '/play', '/trinh-chieu', '/tu-hoc']) { const t = await (await fetch(BASE + p)).text(); ok(/Bảo Tàng|BẢO TÀNG/.test(t) && !/Bưu Điện|post\.css/i.test(t), `Trang ${p} đúng tên trò chơi`); }
    const meta = await (await fetch(BASE + '/api/meta')).json();
    ok(G.TASK_KEYS.length === 9 && G.TASK_KEYS.every(t => meta.types[t]), 'Có đủ 9 dạng câu hỏi', Object.keys(meta.types));
    ok(Object.keys(meta.titles).length === 4 && Object.keys(meta.events).length === 5 && Object.keys(meta.difficulty).length === 3 && meta.rounds.length === 3 && Object.keys(meta.avatars).length === 8, 'Có 4 danh hiệu, 5 tình huống, 3 độ khó, 3 phòng, 8 nhân vật');
    ok(G.estimateSec() === 360, 'Thời lượng mặc định đúng 6 phút', G.estimateSec());

    console.log('2. Hiện vật: 9 dạng câu hỏi');
    const T = client(); const T2 = client();
    let r = await T.http('/api/sets'); ok(r.status === 401, 'Chưa đăng nhập không xem được bộ câu hỏi');
    r = await T.http('/api/auth/register', { method: 'POST', body: { name: 'Cô Lan', email: 'lan@truong.vn', password: 'matkhau123' } }); ok(r.status === 200, 'Đăng ký giáo viên');
    await T2.http('/api/auth/register', { method: 'POST', body: { name: 'Thầy Minh', email: 'minh@truong.vn', password: 'matkhau456' } });
    const pv = async (q) => (await T.http('/api/exhibit-preview', { method: 'POST', body: q })).data;
    let x = await pv({ type: 'single', data: { text: 'Thiết bị vào?', options: [{ text: 'Loa' }, { text: 'Micro' }, { text: 'Máy in' }], correct: 1 } });
    ok(x.ok && x.exhibit.items.length === 3 && x.exhibit.mode === 'pick' && x.answerText === 'Micro' && x.exhibit.styles.length === 3, 'Trắc nghiệm: mỗi phương án là một hiện vật');
    x = await pv({ type: 'multiple', data: { text: 'Thiết bị ra?', options: [{ text: 'Loa' }, { text: 'Micro' }, { text: 'Máy in' }], correct: [0, 2] } });
    ok(x.ok && x.exhibit.multi && x.exhibit.ans.length === 2, 'Nhiều đáp án');
    x = await pv({ type: 'truefalse', data: { text: 'Chuột là thiết bị ra', correct: false } }); ok(x.ok && x.exhibit.items.length === 1 && x.answerText === 'Sai', 'Đúng/Sai: nhận định trên hiện vật');
    x = await pv({ type: 'tfgroup', data: { statements: [{ text: 'A', correct: true }, { text: 'B', correct: false }] } }); ok(x.ok && x.exhibit.items.length === 2, 'Nhiều nhận định');
    x = await pv({ type: 'match', data: { pairs: [{ left: '2 + 2', right: '4' }, { left: '', image: 'https://example.com/a.png', right: 'Con mèo' }] } });
    ok(x.ok && x.exhibit.items[1].image && x.exhibit.styles[1] === 'frame', 'Nối cặp có hình ảnh → khung tranh', x.exhibit?.styles);
    x = await pv({ type: 'order', data: { items: ['Bật máy', 'Đăng nhập', 'Tắt máy'] } }); ok(x.ok && x.exhibit.mode === 'order', 'Sắp xếp');
    x = await pv({ type: 'fill', data: { text: 'Lệnh [print] in ra, [input] nhập vào', distractors: ['for'] } }); ok(x.ok && x.exhibit.items.length === 3 && x.exhibit.blanks === 2, 'Điền khuyết: 2 chỗ trống + từ gây nhiễu');
    x = await pv({ type: 'short', data: { text: 'Thủ đô Việt Nam?', accepted: ['Hà Nội', 'Ha Noi'] } }); ok(x.ok && x.exhibit.mode === 'short' && x.answerText.includes('Hà Nội'), 'Trả lời ngắn');
    x = await pv({ type: 'dragdrop', data: { categories: ['Vào', 'Ra'], items: [{ text: '```\nprint(1)\n```', cat: 1 }, { text: '$x^2$', cat: 0 }] } });
    ok(x.ok && x.exhibit.styles[0] === 'scroll' && x.exhibit.styles[1] === 'tablet', 'Phân loại: đoạn mã → cuộn giấy, công thức → bia đá', x.exhibit?.styles);
    x = await pv({ type: 'short', data: { text: 'Hỏi gì?' } }); ok(!x.ok, 'Từ chối trả lời ngắn không có đáp án');
    x = await pv({ type: 'fill', data: { text: 'Không có chỗ trống' } }); ok(!x.ok, 'Từ chối điền khuyết không có chỗ trống');

    console.log('3. Bộ câu hỏi mẫu & kiểm tra bộ');
    r = await T.http('/api/sets'); const sets = r.data; ok(sets.length === 2 && sets.every(s => s.count > 0), 'Tài khoản mới có 2 bộ câu hỏi mẫu', sets.length);
    const sTin = sets.find(s => /Tin học/.test(s.title));
    r = await T.http(`/api/sets/${sTin.id}/room-check?rounds=3&perRound=2&exhibits=6&difficulty=normal`); const chk = r.data;
    ok(chk.usable >= 9 && G.TASK_KEYS.every(k => chk.byType[k] > 0), 'Bộ Tin học đủ 9 dạng', JSON.stringify(chk.byType));
    ok(chk.plan.length === 3 && chk.plan.map(p => p.name).join('|') === 'Phòng Ký Ức|Phòng Gương Bí Ẩn|Phòng Hộp Bí Ẩn' && chk.plan.every(p => p.exhibits >= 4), 'Kế hoạch 3 phòng đúng tên, phòng nào cũng ≥ 4 hiện vật', JSON.stringify(chk.plan.map(p => [p.name, p.exhibits])));
    ok(chk.estimateSec === 360, 'Ước tính 6 phút', chk.estimateSec);
    r = await T2.http(`/api/sets/${sTin.id}`); ok(r.status >= 400 && !r.data.questions, 'Giáo viên khác không xem được bộ của cô Lan', r.status);
    r = await T.http(`/api/sets/${sTin.id}`); const qsTin = r.data.questions;

    console.log('4. Soạn, nhập Excel / CSV / Word');
    r = await T.http('/api/sets', { method: 'POST', body: { title: 'Bộ thử', subject: 'Tin học', grade: 'Lớp 6' } }); const myId = r.data.id; ok(myId, 'Tạo bộ mới');
    r = await T.http(`/api/sets/${myId}/questions`, { method: 'POST', body: { type: 'match', level: 1, points: 100, data: { text: 'Ghép thiết bị với công dụng', pairs: [{ left: 'Bàn phím', right: 'Nhập chữ' }, { left: 'Loa', right: 'Phát âm thanh' }, { left: 'Máy in', right: 'In giấy' }], explanation: 'Giải thích' } } });
    ok(r.status === 200 && r.data.id, 'Thêm câu hỏi thủ công');
    r = await T.http(`/api/sets/${myId}/questions`, { method: 'POST', body: { type: 'short', data: { text: 'x' } } }); ok(r.status >= 400, 'Từ chối câu hỏi thiếu đáp án');
    const word = 'Câu 1: Thiết bị nào là thiết bị vào?\nA. Chuột\nB. Loa\nC. Máy in\nĐáp án: A\nCâu 2: Ổ cứng lưu dữ liệu lâu dài.\nĐáp án: Đúng\nCâu 3: Đơn vị nhỏ nhất của thông tin là gì?\nĐáp án: Bit | bít\nVòng: 3\nCâu 4: Sắp xếp các bước\nDạng: Sắp xếp\nHiện vật: Bật máy; Đăng nhập; Mở phần mềm';
    r = await T.http('/api/import/parse', { method: 'POST', body: { text: word } });
    ok(r.data.questions.length === 4 && !r.data.errors.length && r.data.questions.map(q => q.type).join() === 'single,truefalse,short,order' && r.data.questions[2].data.round === 3, 'Dán từ Word: 4 câu đúng dạng', JSON.stringify(r.data).slice(0, 300));
    r = await T.http(`/api/sets/${myId}/questions/bulk`, { method: 'POST', body: { questions: r.data.questions } }); ok(r.data.added === 4, 'Thêm 4 câu từ Word');
    r = await T.http('/api/import/template'); ok(r.status === 200 && r.data.length > 3000 && /mau-nhap-bao-tang/.test(r.headers.get('content-disposition') || ''), 'Tải tệp Excel mẫu');
    const fd = new FormData(); fd.append('file', new Blob([r.data]), 'mau.xlsx');
    r = await T.http('/api/import/parse', { method: 'POST', body: fd });
    ok(r.data.questions.length === 9 && !r.data.errors.length, 'Nhập lại tệp Excel mẫu: 9 câu không lỗi', `${r.data.questions?.length} ${JSON.stringify(r.data.errors).slice(0, 200)}`);
    const csv = 'Dạng,Nội dung,Phương án / Nhóm,Hiện vật,Đáp án,Giải thích\nPhân loại,Thể của chất,Rắn; Lỏng; Khí,Nước đá => Rắn; Hơi nước => Khí; Sữa => Lỏng,,Ba thể\nTrả lời ngắn,Thủ đô Việt Nam?,,,Hà Nội | Ha Noi,\n';
    const fd2 = new FormData(); fd2.append('file', new Blob([csv], { type: 'text/csv' }), 'a.csv');
    r = await T.http('/api/import/parse', { method: 'POST', body: fd2 }); ok(r.data.questions.length === 2 && r.data.questions[0].data.items.length === 3 && r.data.questions[1].data.accepted.length === 2, 'Nhập CSV UTF-8 tiếng Việt', JSON.stringify(r.data).slice(0, 200));
    r = await T.http(`/api/sets/${myId}/questions/bulk`, { method: 'POST', body: { questions: r.data.questions } });

    console.log('5. Tạo phòng & vào phòng');
    r = await T.http('/api/rooms', { method: 'POST', body: { setId: sTin.id, settings: { rounds: 3, observeSec: 6, answerSec: 40, perRound: 2, exhibits: 6, difficulty: 'normal', events: true, className: '6A<script>' } } });
    const code = r.data.code; ok(/^\d{6}$/.test(code), 'Tạo phòng có mã 6 số', JSON.stringify(r.data).slice(0, 120));
    r = await T.http(`/api/rooms/${code}/info`); ok(r.data.url?.endsWith('/play?code=' + code) && r.data.qr?.startsWith('data:image/png'), 'Phòng có link và mã QR');
    r = await T2.http(`/api/rooms/${code}/info`); ok(r.status >= 400, 'Giáo viên khác không lấy được mã QR phòng');
    r = await T2.http('/api/rooms', { method: 'POST', body: { setId: sTin.id } }); ok(r.status >= 400, 'Giáo viên khác không tạo phòng từ bộ của cô Lan');
    const host = await connect({ extraHeaders: { cookie: T.cookie } }); sockets.push(host);
    const hostPhases = []; let hstate = null; const fx = []; host.on('phase', d => hostPhases.push(d)); host.on('state', d => { hstate = d; }); host.on('fx', d => fx.push(d));
    ok((await emit(host, 'host:join', code)).ok, 'Giáo viên mở màn trình chiếu');
    const intruder = await connect({ extraHeaders: { cookie: T2.cookie } }); sockets.push(intruder);
    ok(!!(await emit(intruder, 'host:join', code)).error, 'Giáo viên khác không điều khiển được phòng');
    const anon = await connect(); sockets.push(anon); ok(!!(await emit(anon, 'host:start')).error, 'Học sinh không bấm được nút của giáo viên');
    ok(!!(await emit(host, 'host:start')).error, 'Không bắt đầu khi chưa có học sinh');
    const kids = ['An', 'Bình', 'Chi', 'Dũng'].map(n => new Kid(n));
    for (const k of kids) { const j = await k.join(code); sockets.push(k.s); ok(j.ok, `${k.name} vào phòng`, JSON.stringify(j)); }
    const bad = new Kid(''); ok(!!(await bad.join(code)).error, 'Không vào được khi để trống tên'); sockets.push(bad.s);
    const late = new Kid('Muộn');
    await emit(host, 'host:lock', true); ok(!!(await late.join(code)).error, 'Phòng khóa thì không vào thêm được'); sockets.push(late.s);
    await emit(host, 'host:lock', false);
    await until(() => hstate?.connectedCount === 4, 3000);
    await until(() => kids.every(k => k.phase?.phase === 'lobby'), 3000);
    ok(!/[<>]/.test(kids[0].phase.className), 'Tên lớp được làm sạch', kids[0].phase.className);

    console.log('6. Buổi chơi');
    ok((await emit(host, 'host:start')).ok, 'Bắt đầu buổi chơi');
    await until(() => kids[0].phase?.phase === 'intro');
    ok(kids[0].phase.intro?.plan?.length === 3, 'Giới thiệu có kế hoạch 3 phòng');
    await sleep(900); ok((await emit(host, 'host:next')).ok, 'Giáo viên chuyển bước');
    const solve = solverOf(qsTin);
    let memPerfect = 0, memWrongSeen = 0, knowOk = 0, knowWrong = 0, unsolved = 0, early = 0, partial = 0;
    const layouts = [];
    for (let round = 1; round <= 3; round++) {
      ok(await until(() => kids.every(k => k.st?.round === round && k.st?.phase === 'observe'), 12000), `Phòng ${round}: mở cửa, quan sát`);
      const ho = hostPhases.filter(p => p.phase === 'observe').at(-1); ok(ho?.observe?.room?.exhibits?.length >= 4, `Phòng ${round}: màn chiếu có phòng trưng bày chuẩn`);
      layouts.push(kids.map(k => k.seen[round].join(',')));
      if (round === 1) {
        r = await kids[0].act('player:mem', { round: 1, answer: {} }); ok(!!r.error, 'Không nộp được khi đang quan sát');
      }
      if (round === 3) ok(hostPhases.some(p => p.phase === 'brief' && p.brief?.finalRoom) && fx.some(f => f.type === 'finalroom'), 'Phòng cuối cùng bất ngờ mở ra');
      ok(await until(() => kids.every(k => k.st?.phase === 'dark'), 15000), `Phòng ${round}: tắt đèn`);
      ok(await until(() => kids.every(k => k.st?.phase === 'task'), 10000), `Phòng ${round}: bật đèn, khôi phục bảo tàng`);
      const st0 = kids[0].st;
      ok(st0.mem.mode === G.ROUNDS[round - 1].key && st0.mem.k >= 1, `Phòng ${round}: thử thách ${st0.mem.mode}`, `${st0.mem.mode} k=${st0.mem.k}`);
      if (round === 1) {
        ok(st0.mem.slots.some(s => s.empty) && st0.mem.tray.length === st0.mem.slots.filter(s => s.empty).length, 'Hiện vật biến mất và nằm trong khay');
        r = await kids[0].act('player:know', { round: 1, ti: 0, answer: [0] }); ok(!!r.error, 'Phải hoàn thành ghi nhớ trước nhiệm vụ kiến thức');
        r = await kids[0].act('player:mem', { round: 2, answer: {} }); ok(!!r.error, 'Từ chối nộp sai phòng');
        ok((await emit(host, 'host:pause')).ok, 'Tạm dừng'); await until(() => kids[0].phase?.paused);
        r = await kids[0].act('player:mem', { round: 1, answer: kids[0].memAnswer() }); ok(!!r.error, 'Đang tạm dừng thì không nộp được');
        ok((await emit(host, 'host:resume')).ok, 'Tiếp tục'); await until(() => !kids[0].phase?.paused);
      }
      if (round === 2) ok(st0.mem.tray.length === 0 && st0.mem.slots.every(s => !s.empty && !s.box), 'Phòng Gương: mọi bệ đều có hiện vật (một số đã bị thay)');
      if (round === 3) ok(st0.mem.slots.some(s => s.box) && st0.mem.tray.length >= st0.mem.slots.filter(s => s.box).length, 'Phòng Hộp: hiện vật thành hộp bí ẩn, khay có cả hiện vật đánh lừa');
      for (const [ki, k] of kids.entries()) {
        // Bình (1) cố tình nhớ sai; Dũng (3) bỏ qua phòng 2
        if (ki === 3 && round === 2) continue;
        r = await k.act('player:mem', { round, answer: k.memAnswer(ki === 1) });
        if (!r.ok) { ok(false, 'Nộp ghi nhớ', r.error); continue; }
        if (r.hits === r.total) memPerfect++; else memWrongSeen++;
        if (ki === 0 && r.hits !== r.total) ok(false, `An nhớ đúng hết phòng ${round}`, `${r.hits}/${r.total}`);
        if (!r.solution) ok(false, 'Có lời giải ghi nhớ sau khi nộp');
        { const again = await k.act('player:mem', { round, answer: k.memAnswer() }); if (!again.error) ok(false, 'Không nộp ghi nhớ hai lần'); }
        await until(() => k.st?.mem?.done, 2000);
        for (const t of k.st.tasks) {
          const right = solve(t); if (right === undefined) { unsolved++; continue; }
          // Chi (2) trả lời sai câu đầu mỗi phòng
          const ans = ki === 2 && t.ti === 0 ? wrongOf(t, right) : right;
          r = await k.act('player:know', { round, ti: t.ti, answer: ans });
          if (!r.ok) { ok(false, 'Nộp kiến thức', `${t.mode} ${r.error}`); continue; }
          if (r.correct) knowOk++; else { knowWrong++; if (r.ratio > 0 && r.ratio < 1) partial++; }
          if (ans === right && !r.correct) ok(false, `Đáp án đúng được chấm đúng (${t.mode})`, `${JSON.stringify(ans)} ${r.ratio}`);
          if (!r.solution || r.answerText === undefined) ok(false, 'Có lời giải sau khi nộp');
        }
      }
      if (round === 1) {
        // rớt mạng rồi vào lại bằng khóa: giữ điểm và bài đã nộp
        const before = kids[0].self.score;
        const j = await kids[0].rejoin(); sockets.push(kids[0].s);
        ok(j.ok && j.playerId === kids[0].id, 'Kết nối lại giữ nguyên học sinh');
        await until(() => kids[0].st?.round === 1); ok(kids[0].self.score === before && before > 0 && (kids[0].st.mem?.done || kids[0].st.phase === 'reveal'), 'Kết nối lại giữ điểm và bài đã nộp', `${kids[0].self.score}/${before}`);
      }
      if (round === 2) {
        await until(() => hstate?.round_?.tasks?.length > 0, 2000);
        ok(hstate.round_.memProgress && hstate.round_.tasks.every(t => typeof t.progress.answered === 'number'), 'Màn chiếu theo dõi tiến độ ghi nhớ và từng câu hỏi');
        r = await emit(host, 'host:extend', 15); ok(r.ok, 'Thêm giờ');
        await sleep(300); await emit(host, 'host:next');
      } else {
        if (await until(() => kids.every(k => k.reveals.length >= round), 30000) && Date.now() < st0.until - 3000) early++;
      }
      ok(await until(() => kids.every(k => k.reveals.length >= round), 50000), `Phòng ${round}: bật đèn xem lại`);
      await until(() => kids[0].st?.phase === 'reveal', 3000);
      if (round === 1) ok(kids[0].st.mem.original?.length === kids[0].st.mem.slots.length, 'Xem lại có bố cục ban đầu');
      if (round < 3) { await until(() => hostPhases.at(-1)?.phase === 'reveal'); await sleep(900); await emit(host, 'host:next'); }
    }
    ok(unsolved === 0, 'Tra được đáp án mọi nhiệm vụ', unsolved);
    ok(kids.every(k => k.leak.length === 0), 'Không lộ bố cục gốc / đáp án trước khi nộp', kids.map(k => k.leak.slice(0, 3)).join('|'));
    ok(layouts.every(l => new Set(l).size > 1), 'Vị trí hiện vật xáo riêng cho từng bạn');
    ok(memPerfect > 0 && memWrongSeen > 0, 'Chấm ghi nhớ: đúng và sai', `${memPerfect}/${memWrongSeen}`);
    ok(knowOk > 0 && knowWrong > 0, 'Chấm kiến thức: đúng và sai', `${knowOk}/${knowWrong}`);
    ok(early > 0, 'Cả lớp làm xong thì mở đèn sớm');
    const rv = kids[1].reveals[0];
    ok(rv && rv.mem && typeof rv.mem.hits === 'number' && rv.tasks.length > 0 && 'memScore' in rv && 'knowScore' in rv, 'Xem lại cá nhân có điểm ghi nhớ và kiến thức riêng', JSON.stringify(rv).slice(0, 200));
    const hrev = hostPhases.find(p => p.phase === 'reveal')?.reveal;
    ok(hrev && hrev.mem && typeof hrev.mem.rate === 'number' && hrev.tasks.every(t => 'answerText' in t && 'stats' in t), 'Màn chiếu xem lại: tỉ lệ nhớ đúng, đáp án, thống kê', JSON.stringify(hrev?.mem).slice(0, 200));
    ok(fx.some(f => f.type === 'mem') && fx.some(f => f.type === 'know') && fx.some(f => f.type === 'event'), 'Màn chiếu nhận hiệu ứng nộp bài và tình huống', fx.filter(f => f.type === 'event').length);
    ok(kids[0].notices.some(n => n.kind === 'event'), 'Học sinh thấy tình huống bất ngờ', kids[0].notices.map(n => n.key || n.kind).join());
    ok(await until(() => hostPhases.at(-1)?.phase === 'awaken', 15000), 'Bảo tàng thức tỉnh');
    const aw = hostPhases.at(-1).awaken; ok(aw && aw.parade?.length >= 4 && typeof aw.memRate === 'number' && typeof aw.knowRate === 'number', 'Hiện vật diễu hành, tỉ lệ ghi nhớ và kiến thức của lớp');
    ok(kids.every(k => k.final), 'Học sinh nhận kết quả cá nhân');
    await sleep(900); await emit(host, 'host:next');
    ok(await until(() => hostPhases.at(-1)?.phase === 'results', 10000), 'Trao danh hiệu');
    const res = hostPhases.at(-1).results;
    ok(res.titles.length >= 3 && res.titles.every(t => t.player?.name), 'Có danh hiệu cho học sinh', res.titles.map(t => t.name + ':' + t.player?.name).join());
    const mem = res.titles.find(t => t.key === 'memory'); ok(mem && mem.player.memAcc >= 60, 'Siêu trí nhớ là bạn nhớ tốt', mem?.player?.name);
    ok(kids[0].final.memScore > kids[1].final.memScore && kids[0].final.knowScore > kids[2].final.knowScore, 'Điểm ghi nhớ và kiến thức tách riêng, chấm đúng', `${JSON.stringify(kids[0].final).slice(0, 160)}`);
    ok(kids[0].final.score === kids[0].final.memScore + kids[0].final.knowScore, 'Tổng điểm = ghi nhớ + kiến thức');
    ok(!JSON.stringify(res.board || []).includes('"studentCode"'), 'Bảng kết quả không lộ mã học sinh');
    await emit(host, 'host:finish');

    console.log('7. Báo cáo & quyền riêng tư');
    r = await T.http('/api/sessions'); const sess = r.data[0]; ok(sess && sess.players === 4, 'Lịch sử có buổi chơi 4 học sinh');
    r = await T.http(`/api/sessions/${sess.id}/report`); const rep = r.data;
    ok(rep.students.length === 4 && rep.students[0].name === 'An' && rep.summary.rounds === 3 && rep.summary.memRate > 0 && rep.summary.knowRate > 0, 'Báo cáo: học sinh, số phòng, tỉ lệ ghi nhớ / kiến thức', JSON.stringify(rep.summary));
    ok(rep.rooms.length === 3 && rep.questions.length > 0 && rep.detail.some(d => d.kind === 'Ghi nhớ') && rep.detail.some(d => d.kind === 'Kiến thức' && d.answer), 'Báo cáo: theo phòng, theo câu, chi tiết bài làm');
    const bR = rep.students.find(s => s.name === 'Bình'); const aR = rep.students.find(s => s.name === 'An');
    ok(aR.memAcc === 100 && bR.memAcc < 100 && aR.memScore > bR.memScore && aR.knowScore > 0, 'Báo cáo đúng điểm ghi nhớ và kiến thức', JSON.stringify([aR, bR]).slice(0, 300));
    for (const f of ['xlsx', 'csv', 'pdf']) { const e = await T.http(`/api/sessions/${sess.id}/export.${f}`); ok(e.status === 200 && e.data.length > 500, `Xuất ${f.toUpperCase()}`, e.status); }
    r = await T2.http(`/api/sessions/${sess.id}/report`); ok(r.status >= 400 && !r.data.students, 'Giáo viên khác không xem được báo cáo', r.status);
    r = await client().http(`/api/sessions/${sess.id}/export.csv`); ok(r.status === 401, 'Chưa đăng nhập không tải được báo cáo');

    console.log('8. Bắt buộc mã học sinh, mời rời phòng, kết thúc sớm');
    r = await T.http('/api/rooms', { method: 'POST', body: { setId: myId, settings: { requireStudentCode: true, rounds: 1 } } }); const code2 = r.data.code;
    const e1 = new Kid('Em'); ok(!!(await e1.join(code2)).error, 'Thiếu mã học sinh thì không vào được'); sockets.push(e1.s);
    const e2 = new Kid('Em Hai'); ok((await e2.join(code2, { studentCode: 'HS02' })).ok, 'Có mã học sinh thì vào được'); sockets.push(e2.s);
    const e3 = new Kid('Em Ba'); await e3.join(code2, { studentCode: 'HS03' }); sockets.push(e3.s);
    const h2 = await connect({ extraHeaders: { cookie: T.cookie } }); sockets.push(h2); await emit(h2, 'host:join', code2);
    await emit(h2, 'host:kick', e2.id); ok(await until(() => e2.kicked, 3000), 'Giáo viên mời học sinh rời phòng');
    await emit(h2, 'host:start'); await until(() => e3.phase?.phase === 'intro'); await sleep(900);
    r = await emit(h2, 'host:end'); ok(r.ok && await until(() => e3.phase?.phase === 'awaken' && e3.final, 4000), 'Kết thúc sớm vẫn có bảo tàng thức tỉnh và kết quả');

    console.log('9. Tự luyện');
    r = await T.http(`/api/sets/${myId}/practice`, { method: 'POST', body: { enabled: true } }); const pcode = (r.data.url || '').split('ma=')[1];
    ok(pcode, 'Bật link tự học');
    r = await client().http(`/api/practice/${pcode}`); ok(r.data.count === 7 && r.data.exhibits >= 12, 'Trang tự học thấy số câu và số hiện vật', JSON.stringify(r.data));
    const solo = new Kid('Tự học'); solo.s = await connect(); solo.wire(); sockets.push(solo.s);
    r = await emit(solo.s, 'solo:join', { practiceCode: pcode, name: 'Tự học' }); ok(r.ok, 'Vào phòng tự học');
    r = await emit(solo.s, 'solo:start'); ok(!r?.error, 'Bắt đầu tự học');
    const qsMy = (await T.http(`/api/sets/${myId}`)).data.questions; const solveMy = solverOf(qsMy);
    let soloOk = 0, soloN = 0;
    for (let round = 1; round <= 3; round++) {
      if (!(await until(() => solo.st?.round === round && solo.st?.phase === 'task', 40000))) break;
      r = await solo.act('player:mem', { round, answer: solo.memAnswer() }); if (r.ok && r.hits === r.total) soloOk++; soloN++;
      await until(() => solo.st?.mem?.done, 2000);
      for (const t of solo.st.tasks) { r = await solo.act('player:know', { round, ti: t.ti, answer: solveMy(t) }); soloN++; if (r.correct) soloOk++; }
    }
    ok(soloN >= 5 && soloOk === soloN, 'Tự học: làm đúng toàn bộ', `${soloOk}/${soloN}`);
    ok(await until(() => solo.final, 40000), 'Tự học: có kết quả cuối');
    ok(await until(() => solo.phase?.phase === 'results', 30000), 'Tự học: trao danh hiệu'); await sleep(300);
    r = await T.http(`/api/sets/${myId}/practice-attempts`); ok(r.data.length === 1 && r.data[0].name === 'Tự học' && r.data[0].total > 0, 'Thầy cô thấy lượt tự học', JSON.stringify(r.data));
    r = await T.http(`/api/sets/${myId}/practice`, { method: 'POST', body: { enabled: false } });
    r = await client().http(`/api/practice/${pcode}`); ok(r.status >= 400, 'Tắt link thì không vào tự học được');

    console.log('10. Xóa buổi chơi');
    await T2.http(`/api/sessions/${sess.id}`, { method: 'DELETE' }); r = await T.http(`/api/sessions/${sess.id}/report`); ok(r.status === 200 && r.data.students, 'Giáo viên khác không xóa được');
    r = await T.http(`/api/sessions/${sess.id}`, { method: 'DELETE' }); ok(r.status === 200, 'Xóa buổi chơi');
    r = await T.http(`/api/sessions/${sess.id}/report`); ok(r.status >= 400 && !r.data.students, 'Báo cáo đã xóa');
  } catch (e) { fail++; console.error(e); }
  finally {
    for (const s of sockets) try { s.close(); } catch { }
    srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
    if (/TypeError|ReferenceError|SyntaxError|RangeError|Error:/.test(log)) { console.log('--- nhật ký máy chủ có lỗi ---\n' + log.split('\n').filter(l => /Error|    at /.test(l)).slice(0, 20).join('\n')); }
    console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
    process.exit(fail ? 1 : 0);
  }
}
const solverOf = solver;
main();
