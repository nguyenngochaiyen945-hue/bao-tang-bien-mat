// Báo cáo kết quả Bảo Tàng Biến Mất: từng học sinh (điểm ghi nhớ và điểm kiến thức tách riêng, tỉ lệ nhớ đúng, tỉ lệ hiểu đúng),
// từng phòng trưng bày (tỉ lệ nhớ đúng, hiện vật khó nhớ), từng câu hỏi (tỉ lệ đúng, nhầm lẫn phổ biến), từng bài làm;
// xuất Excel / CSV / PDF
'use strict';
const path = require('path');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');
const { db } = require('./db');
const G = require('../public/js/shared/gallery.mjs');
const Q = require('./questions');

const plain = (s) => G.plain(s);
const js = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const taskName = (t) => G.TASKS[t]?.name || Q.TYPES[t] || t;
const MODE_NAME = { restore: 'Khôi phục vị trí', change: 'Tìm hiện vật bị thay đổi', boxes: 'Mở hộp bí ẩn' };

// câu trả lời (theo thứ tự gốc) → chữ để giáo viên đọc
function fmtAnswer(e, a) {
  if (!e) return '';
  const txt = (i) => plain(e.items[i]?.text || '').slice(0, 50) || '(hình ảnh)';
  try {
    switch (e.mode) {
      case 'pick': return (a || []).map(txt).join(' + ');
      case 'tf': return e.labels[a] || '';
      case 'tfmulti': case 'match': case 'classify': return (a || []).map((v, i) => `${txt(i)} → ${e.labels[v] || '?'}`).join('; ');
      case 'order': return (a || []).map(txt).join(' → ');
      case 'fill': return (a || []).map((v, b) => `【${b + 1}】 ${txt(v)}`).join('  ');
      case 'short': return String(a || '');
    }
  } catch { }
  return '';
}

function buildReport(sessionId, teacherId) {
  const s = db.prepare('SELECT * FROM game_sessions WHERE id=? AND teacher_id=?').get(sessionId, teacherId);
  if (!s) return null;
  const settings = js(s.settings, {});
  const questions = js(s.questions_snapshot, []);
  const players = db.prepare('SELECT * FROM session_players WHERE session_id=? ORDER BY knowledge DESC, gold DESC, name').all(sessionId);
  const answers = db.prepare('SELECT * FROM answers WHERE session_id=? ORDER BY created_at').all(sessionId);
  const info = js(s.case_info || '{}', {}) || {};
  const titlesOf = new Map(); (info.titles || []).forEach(t => { if (!t.player) return; const a = titlesOf.get(t.player) || []; a.push(t.name); titlesOf.set(t.player, a); });
  const history = info.history || [];

  const students = players.map(p => {
    const d = js(p.race_detail || '{}', {}) || {};
    const look = js(p.hero || '{}', {}) || {};
    const memHit = p.gold || 0, memTotal = p.energy || 0, knowN = p.answered || 0, knowOk = p.correct || 0;
    return {
      id: p.id, name: p.name, studentCode: p.student_code, avatar: look.avatar || '', avatarName: G.AVATARS[look.avatar]?.name || '',
      score: Math.round(p.knowledge || 0), memScore: p.coins || 0, knowScore: p.popped || 0,
      memHit, memTotal, memAcc: memTotal ? Math.round(memHit / memTotal * 100) : 0,
      knowOk, knowN, knowAcc: knowN ? Math.round((d.knowRatio || 0) / knowN * 100) : 0,
      restore: d.modeHit?.restore || 0, change: d.modeHit?.change || 0, boxes: d.modeHit?.boxes || 0,
      perfectRooms: d.perfectRooms || 0, bestStreak: p.best_streak || 0, titles: titlesOf.get(p.name) || [],
    };
  }).sort((a, b) => b.score - a.score || b.memHit - a.memHit).map((r, i) => ({ ...r, rank: i + 1 }));

  const rooms = history.map(h => ({ round: h.round, name: h.name || '', mode: MODE_NAME[h.mem?.mode] || '', event: h.event ? (G.EVENTS[h.event]?.name || h.event) : '',
    memRate: h.mem?.rate || 0, hits: h.mem?.hits || 0, total: h.mem?.total || 0, perfect: h.mem?.perfect || 0,
    hard: (h.mem?.hard || []).map(x => `${x.text || '(hình ảnh)'} (${x.n})`).join('; '),
    items: (h.tasks || []).map(t => `#${t.qi + 1} (${t.stats.rate}%)`).join(', ') }));
  const qs = [];
  for (const h of history) for (const t of h.tasks || []) {
    qs.push({ number: t.qi + 1, round: h.round, roomName: h.name || '', task: taskName(t.type), prompt: plain(t.prompt), answer: t.answerText || '',
      attempted: t.stats.attempted, full: t.stats.full, none: t.stats.none, rate: t.stats.rate,
      confused: (t.confused || []).map(c => `${c.label} (${c.n})`).join('; '), explanation: plain(t.explanation || '') });
  }
  const confusions = qs.filter(q => q.attempted && (q.rate < 70 || q.confused)).sort((a, b) => a.rate - b.rate).slice(0, 15);
  const pname = new Map(players.map(p => [p.id, p.name]));
  const exCache = new Map(); const exOf = (qi) => { if (!exCache.has(qi)) { const q = questions[qi]; exCache.set(qi, q && !G.exhibitIssue(q) ? G.toExhibit(q) : null); } return exCache.get(qi); };
  const detail = answers.map(a => {
    if (a.q_index < 0) { const m = js(a.answer, {}) || {}; return { player: pname.get(a.player_id) || '', round: String(a.round).replace(/^m/, ''), kind: 'Ghi nhớ', content: MODE_NAME[m.mode] || '', answer: `${m.hits || 0}/${m.total || 0} hiện vật`, correct: '', ratio: Math.round((a.ratio || 0) * 100), points: a.points || 0 }; }
    const e = exOf(a.q_index); const q = questions[a.q_index];
    return { player: pname.get(a.player_id) || '', round: String(a.round).replace(/^v/, '').split('.')[0], kind: 'Kiến thức', content: `#${a.q_index + 1} ${plain(e ? e.prompt : q?.data?.text || '').slice(0, 110)}`,
      answer: fmtAnswer(e, js(a.answer, null)), correct: e ? G.answerText(e) : '', ratio: Math.round((a.ratio || 0) * 100), points: a.points || 0 };
  });
  const sum = (k) => students.reduce((a, b) => a + (b[k] || 0), 0);
  const memRate = sum('memTotal') ? Math.round(sum('memHit') / sum('memTotal') * 100) : 0;
  const knowRate = students.length && sum('knowN') ? Math.round(students.reduce((a, b) => a + b.knowAcc * b.knowN, 0) / sum('knowN')) : 0;
  return {
    session: { id: s.id, code: s.code, title: s.set_title, created_at: s.created_at, started_at: s.started_at, ended_at: s.ended_at, status: s.status, minutes: settings.minutes },
    summary: { players: players.length, rounds: history.length, questions: qs.length, memRate, knowRate, rate: Math.round((memRate + knowRate) / 2),
      memHit: sum('memHit'), memTotal: sum('memTotal'), knowOk: sum('knowOk'), knowN: sum('knowN'),
      avgScore: students.length ? Math.round(sum('score') / students.length) : 0, avgMem: students.length ? Math.round(sum('memScore') / students.length) : 0, avgKnow: students.length ? Math.round(sum('knowScore') / students.length) : 0 },
    students, rooms, questions: qs, confusions,
    game: { finished: s.status === 'ended' || !!info.summary, classTitle: info.summary ? info.summary.classTitle : '', titles: info.titles || [],
      settings: { minutes: settings.minutes, rounds: settings.rounds, observeSec: settings.observeSec, answerSec: settings.answerSec, perRound: settings.perRound, exhibits: settings.exhibits,
        difficulty: G.DIFFICULTY[settings.difficulty]?.name || 'Vừa', levels: (settings.levels || []).map(l => Q.LEVELS[l]), className: settings.className || '' } },
    detail,
  };
}

const fmtDate = (t) => t ? new Date(t).toLocaleString('vi-VN', { timeZone: process.env.TZ_DISPLAY || 'Asia/Ho_Chi_Minh' }) : '';

function studentsTable(r) {
  return [['Hạng', 'Họ tên', 'Mã HS', 'Nhân vật', 'Tổng điểm', 'Điểm ghi nhớ', 'Điểm kiến thức', 'Hiện vật nhớ đúng', 'Tổng hiện vật cần nhớ', 'Tỉ lệ ghi nhớ (%)', 'Câu đúng hoàn toàn', 'Số câu kiến thức', 'Tỉ lệ kiến thức (%)', 'Khôi phục vị trí đúng', 'Tìm đúng thay đổi', 'Mở đúng hộp bí ẩn', 'Phòng nhớ trọn vẹn', 'Chuỗi đúng dài nhất', 'Danh hiệu'],
    ...r.students.map(p => [p.rank, p.name, p.studentCode, p.avatarName, p.score, p.memScore, p.knowScore, p.memHit, p.memTotal, p.memAcc, p.knowOk, p.knowN, p.knowAcc, p.restore, p.change, p.boxes, p.perfectRooms, p.bestStreak, p.titles.join(', ')])];
}

function toXlsx(r) {
  const wb = XLSX.utils.book_new(); const g = r.game;
  const info = [['BÁO CÁO KẾT QUẢ – BẢO TÀNG BIẾN MẤT – THỬ THÁCH SIÊU TRÍ NHỚ'], [], ['Bộ câu hỏi', r.session.title], ['Mã phòng', r.session.code], ['Lớp', g.settings.className], ['Thời gian', fmtDate(r.session.started_at || r.session.created_at)],
    ['Số học sinh', r.summary.players], ['Số phòng trưng bày', r.summary.rounds], ['Số câu hỏi đã dùng', r.summary.questions], ['Độ khó', g.settings.difficulty], ['Thời gian quan sát / trả lời (giây)', `${g.settings.observeSec} / ${g.settings.answerSec}`],
    ['Tỉ lệ ghi nhớ đúng của lớp (%)', r.summary.memRate], ['Tỉ lệ hiểu kiến thức của lớp (%)', r.summary.knowRate], ['Điểm trung bình (ghi nhớ / kiến thức / tổng)', `${r.summary.avgMem} / ${r.summary.avgKnow} / ${r.summary.avgScore}`], ['Danh hiệu tập thể', g.classTitle],
    [], ['Danh hiệu', 'Học sinh'], ...g.titles.map(t => [t.name, t.player]),
    [], ['Kiến thức lớp còn nhầm lẫn', 'Đáp án đúng', 'Hay nhầm', 'Tỉ lệ đúng (%)', 'Giải thích'], ...r.confusions.map(c => [`#${c.number} ${c.prompt}`, c.answer, c.confused, c.rate, c.explanation])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Tổng quan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(studentsTable(r)), 'Học sinh');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Phòng', 'Tên phòng', 'Thử thách ghi nhớ', 'Tỉ lệ nhớ đúng (%)', 'Hiện vật nhớ đúng', 'Tổng hiện vật', 'Học sinh nhớ trọn vẹn', 'Hiện vật khó nhớ (số lần quên)', 'Câu hỏi (tỉ lệ đúng)', 'Tình huống bất ngờ (giải trí)'],
    ...r.rooms.map(x => [x.round, x.name, x.mode, x.memRate, x.hits, x.total, x.perfect, x.hard, x.items, x.event])]), 'Phòng trưng bày');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Số', 'Phòng', 'Dạng', 'Câu hỏi', 'Đáp án đúng', 'Số bài', 'Đúng hoàn toàn', 'Chưa làm', 'Tỉ lệ đúng (%)', 'Nhầm lẫn phổ biến', 'Giải thích'],
    ...r.questions.map(c => [c.number, `${c.round} – ${c.roomName}`, c.task, c.prompt, c.answer, c.attempted, c.full, c.none, c.rate, c.confused, c.explanation])]), 'Câu hỏi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Học sinh', 'Phòng', 'Loại', 'Nội dung', 'Bài làm', 'Đáp án đúng', 'Đúng (%)', 'Điểm'],
    ...r.detail.map(d => [d.player, d.round, d.kind, d.content, d.answer, d.correct, d.ratio, d.points])]), 'Chi tiết bài làm');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function toCsv(r) {
  const rows = studentsTable(r);
  const esc = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map(row => row.map(esc).join(',')).join('\r\n');
}

function toPdf(r, res) {
  const fonts = path.join(__dirname, '..', 'fonts');
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Báo cáo Bảo Tàng Biến Mất' } });
  doc.registerFont('R', path.join(fonts, 'DejaVuSans.ttf'));
  doc.registerFont('B', path.join(fonts, 'DejaVuSans-Bold.ttf'));
  doc.pipe(res);
  const W = doc.page.width - 80; const g = r.game;
  doc.font('B').fontSize(16).fillColor('#6d28d9').text('BÁO CÁO KẾT QUẢ – BẢO TÀNG BIẾN MẤT', { align: 'center' });
  doc.moveDown(0.3).font('R').fontSize(10).fillColor('#333')
    .text(`Bộ câu hỏi: ${r.session.title}   •   Mã phòng: ${r.session.code}${g.settings.className ? '   •   Lớp: ' + g.settings.className : ''}`, { align: 'center' })
    .text(`Thời gian: ${fmtDate(r.session.started_at || r.session.created_at)}`, { align: 'center' });
  doc.moveDown(0.8);
  const box = (label, val, x, y) => { doc.roundedRect(x, y, 120, 46, 6).fillAndStroke('#f5f3ff', '#c4b5fd'); doc.fillColor('#6d28d9').font('B').fontSize(16).text(val, x, y + 6, { width: 120, align: 'center' }); doc.font('R').fontSize(8).fillColor('#555').text(label, x, y + 29, { width: 120, align: 'center' }); };
  const y0 = doc.y;
  box('Học sinh / Phòng', `${r.summary.players} / ${r.summary.rounds}`, 40, y0); box('Ghi nhớ đúng', r.summary.memRate + '%', 170, y0); box('Hiểu kiến thức', r.summary.knowRate + '%', 300, y0); box('Điểm trung bình', String(r.summary.avgScore), 430, y0);
  doc.y = y0 + 60;
  const table = (headers, widths, rows) => {
    const draw = (cells, bold, fill) => {
      const y = doc.y; const h = Math.max(16, ...cells.map((c2, i) => doc.font(bold ? 'B' : 'R').fontSize(8).heightOfString(String(c2), { width: widths[i] - 6 }) + 6));
      if (y + h > doc.page.height - 50) { doc.addPage(); return draw(cells, bold, fill); }
      if (fill) doc.rect(40, y, W, h).fill(fill);
      let x = 40; cells.forEach((c2, i) => { doc.fillColor('#222').font(bold ? 'B' : 'R').fontSize(8).text(String(c2), x + 3, y + 3, { width: widths[i] - 6 }); x += widths[i]; });
      doc.y = y + h; return null;
    };
    draw(headers, true, '#ede9fe'); rows.forEach((r2, i) => draw(r2, false, i % 2 ? '#f5f3ff' : null));
  };
  const head = (t) => { doc.font('B').fontSize(12).fillColor('#222').text(t, 40); doc.moveDown(0.3); };
  if (g.titles.length) { head('Danh hiệu'); table(['Danh hiệu', 'Học sinh'], [200, 315], g.titles.map(t => [t.name, t.player])); doc.moveDown(0.8); }
  if (r.confusions.length) { head('Kiến thức lớp còn nhầm lẫn'); table(['Câu hỏi', 'Đáp án đúng', 'Hay nhầm', 'Đúng'], [190, 130, 140, 55], r.confusions.map(c => [c.prompt.slice(0, 160), c.answer.slice(0, 160), c.confused, c.rate + '%'])); doc.moveDown(0.8); }
  head('Kết quả từng học sinh');
  table(['#', 'Họ tên', 'Tổng', 'Ghi nhớ', 'Kiến thức', 'Nhớ đúng', 'Hiểu đúng', 'Danh hiệu'], [24, 130, 42, 50, 55, 55, 55, 104],
    r.students.map(p => [p.rank, p.name, p.score, p.memScore, p.knowScore, `${p.memHit}/${p.memTotal}`, p.knowAcc + '%', p.titles.join(', ')]));
  doc.moveDown(0.8); head('Từng phòng trưng bày');
  table(['Phòng', 'Thử thách', 'Nhớ đúng', 'Hiện vật khó nhớ', 'Câu hỏi'], [80, 100, 50, 150, 135], r.rooms.map(x => [`${x.round}. ${x.name}`, x.mode, x.memRate + '%', x.hard, x.items]));
  doc.moveDown(0.8); head('Thống kê từng câu hỏi');
  table(['#', 'Phòng', 'Dạng', 'Câu hỏi', 'Đúng'], [24, 36, 100, 310, 45], r.questions.map(c => [c.number, c.round, c.task, c.prompt.slice(0, 220), c.rate + '%']));
  doc.end();
}

module.exports = { buildReport, toXlsx, toCsv, toPdf };
