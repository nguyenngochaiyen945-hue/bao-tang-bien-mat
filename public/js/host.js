// Màn hình trình chiếu – Bảo Tàng Biến Mất: đại sảnh bảo tàng toàn màn hình, hướng dẫn viên Cú Nhớ Dai dẫn chương trình
// (giọng đọc tiếng Việt nếu máy có). Khi quan sát: phòng trưng bày “chuẩn” sáng đèn (mỗi học sinh có bố cục riêng trên máy mình).
// Khi học sinh đang khôi phục: màn lớn chỉ hiện tiến độ cả lớp – KHÔNG lộ hiện vật biến mất / đáp án.
// Bật đèn xem lại mới hiện tỉ lệ nhớ đúng, hiện vật khó nhớ, đáp án, nhầm lẫn thường gặp (ẩn danh). Cuối buổi: bảo tàng thức tỉnh, diễu hành, danh hiệu.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as G from './shared/gallery.mjs';
import { $, $$, esc, api, toast, icon, copyText, rich, renderMath, confirmBox } from './common.js';
import { sfx, playMusic, audioSettings, setMuted, setVolume, ensureAudio, speak, stopSpeak, setVoice, hasVoice } from './audio.js';
import { avatarSvg, COLORS, exhibitHtml } from './art.js';
import { MuseumStage } from './museum.js';

const code = new URLSearchParams(location.search).get('code');
if (!code) location.href = '/giao-vien';
let st = null, ph = null, offset = 0, info = null, roster = [], timerInt = null, lastTick = -1, sideSig = '';
const serverNow = () => Date.now() + offset;
const nameOf = (id) => st?.players.find(p => p.id === id)?.name || roster.find(p => p.id === id)?.name || '';
const MEM_ICON = { restore: 'refresh', change: 'eye', boxes: 'box' };

const stage = new MuseumStage($('#stageCanvas'), { mode: 'host' });
function guideRead(text, bubble = true, mood = 'talk') {
  const t = G.speakable(text); if (!t) return;
  if (bubble) stage.say(t.length > 150 ? t.slice(0, 147).replace(/\s+\S*$/, '') + '…' : t, Math.min(9000, 1600 + t.length * 55), mood);
  if (st?.settings?.voice !== false) speak(t);
}

// ================= Kết nối & điều khiển âm thanh =================
const soundIco = () => { $('#bSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIco();
const voiceIco = () => { $('#bVoice').innerHTML = icon('mic'); $('#bVoice').classList.toggle('off', !audioSettings.voice); $('#bVoice').title = audioSettings.voice ? 'Giọng hướng dẫn viên: bật' : 'Giọng hướng dẫn viên: tắt'; }; voiceIco();
$('#bSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIco(); if (audioSettings.muted) stopSpeak(); };
$('#bVoice').onclick = () => { setVoice(!audioSettings.voice); voiceIco(); if (audioSettings.voice && !hasVoice()) toast('Máy này chưa có giọng đọc tiếng Việt – Cú Nhớ Dai sẽ nói bằng bong bóng chữ.', ''); };
$('#bVol').value = audioSettings.music; $('#bVol').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
$('#bFull').innerHTML = icon('full'); $('#bFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
document.addEventListener('pointerdown', () => { ensureAudio(); if (ph) musicFor(ph); }, { once: true });

const socket = io({ transports: ['websocket', 'polling'] });
socket.on('connect', () => socket.emit('host:join', code, (r) => { if (r?.error) { toast(r.error, 'err'); setTimeout(() => { location.href = '/giao-vien'; }, 2000); } }));
socket.on('disconnect', () => toast('Mất kết nối máy chủ – đang kết nối lại…', 'err'));
api(`/api/rooms/${code}/info`).then(r => { info = r; $('#qrImg').src = r.qr; $('#qrBig').src = r.qr; $('#joinHost').textContent = r.url.replace(/^https?:\/\//, '').replace(/\?.*/, ''); $('#bigCode').textContent = r.code; $('#qrCode2').textContent = r.code; $('#tCode').textContent = r.code; }).catch(e => toast(e.message, 'err'));
$('#bQrBig').onclick = () => $('#qrFull').classList.remove('hidden');
$('#qrFull').onclick = () => $('#qrFull').classList.add('hidden');
$('#bCopy').onclick = () => { if (info) copyText(info.url).then(() => toast('Đã sao chép đường link', 'ok')); };

socket.on('state', (s) => {
  const prevN = st?.players.length || 0; st = s;
  $('#tPlayers').textContent = s.connectedCount;
  const mt = s.players.reduce((a, p) => a + p.memHit, 0); $('#tMem').textContent = mt;
  if (s.players.length > prevN && s.phase === 'lobby') sfx.pop();
  renderLobby(); renderControls();
  stage.setPlayers(s.players.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, connected: p.connected })));
  if (['task'].includes(s.phase) && s.round_) renderSide(s.round_);
});
socket.on('roster', (l) => { roster = l; renderLobby(); });
socket.on('phase', (p) => { const prev = ph; ph = p; offset = p.serverNow - Date.now(); onPhase(p, prev); });
socket.on('fx', (e) => {
  stage.fx(e);
  if (e.type === 'event') { feed(e.line, 'event'); eventSfx(e.key); setTimeout(() => guideRead(e.line, e.key !== 'tease', e.key === 'tease' ? 'shock' : 'talk'), 300); }
  else if (e.type === 'finalroom') { feed(e.line, 'event'); sfx.secret(); playMusic('final'); }
  else if (e.type === 'mem' && e.perfect) sfx.place();
});
function eventSfx(k) { ({ flicker: sfx.lightsOff, statue: sfx.move, flip: sfx.flip, boxes: sfx.box, tease: sfx.tease }[k] || sfx.magic)(); }

// ================= Giai đoạn =================
function musicFor(p) {
  if (p.paused) return playMusic('lobby');
  const last = p.round === p.total && p.total > 1;
  const m = { lobby: 'lobby', intro: 'lobby', brief: last ? 'final' : 'lobby', observe: 'observe', dark: null, task: last ? 'final' : 'task', reveal: 'observe', awaken: 'awaken', results: 'results', ended: 'results' }[p.phase];
  playMusic(m === undefined ? null : m);
}
function onPhase(p, prev) {
  const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  document.body.dataset.phase = p.phase; document.body.dataset.round = p.roundKey || '';
  $('#tPhase').textContent = p.paused ? 'Tạm dừng' : (G.PHASES[p.phase] || p.name || '');
  $('#tRound').textContent = p.total && p.round && ['brief', 'observe', 'dark', 'task', 'reveal'].includes(p.phase) ? `Phòng ${Math.min(p.round, p.total)}/${p.total} · ${p.roundName || ''}` : '';
  ['lobby', 'intro', 'side', 'results'].forEach(id => $('#' + id).classList.add('hidden'));
  const sideOn = ['observe', 'task', 'reveal'].includes(p.phase);
  stage.setSide(sideOn ? Math.min(460, innerWidth * 0.32) : 0);
  if (changed) {
    if (p.phase === 'observe' && p.observe?.room) stage.setRoom(p.observe.room.exhibits, p.round);
    if (p.phase === 'reveal' && p.reveal?.room && !stage.exhibits.length) stage.setRoom(p.reveal.room.exhibits, p.round);
    stage.setPhase(p.phase, { finalRoom: p.brief?.finalRoom, parade: p.awaken?.parade || p.results?.parade });
  }
  musicFor(p);
  clearInterval(timerInt); lastTick = -1;
  const tick = () => {
    const l = p.until && !p.paused ? Math.max(0, Math.ceil((p.until - serverNow()) / 1000)) : null;
    const show = l != null && !['ended'].includes(p.phase);
    $('#tTimerBox').classList.toggle('hidden', !show); $('#tTimer').textContent = l ?? '';
    $('#tTimerBox').classList.toggle('low', show && l <= 10 && ['task', 'observe'].includes(p.phase));
    if (show && l <= 5 && l > 0 && l !== lastTick && ['task', 'observe'].includes(p.phase)) { lastTick = l; sfx.tick(); }
    if (p.phase === 'observe' && $('#obsTimer')) $('#obsTimer').textContent = l ?? '';
  };
  tick(); timerInt = setInterval(tick, 250);
  renderControls();
  if (p.paused) stage.say('Tạm dừng một chút nhé, các nhà thám hiểm!', 3000);
  switch (p.phase) {
    case 'lobby': $('#lobby').classList.remove('hidden'); renderLobby(); if (changed) stage.say('Chào mừng đến Bảo Tàng Biến Mất! Quét mã QR, chọn nhân vật và vào tham quan nhé.', 6000); break;
    case 'intro': showIntro(p); if (changed) { sfx.door(); setTimeout(() => guideRead(G.MC_LINES.intro), 900); } break;
    case 'brief': if (changed) {
      sfx.door(); stage.showTitle(`Phòng ${p.round}: ${p.brief?.name || p.roundName}`, p.brief?.desc || '', 3400);
      if (p.brief?.finalRoom) setTimeout(() => { sfx.secret(); guideRead(p.brief.finalRoom.line, true, 'shock'); }, 900);
      else setTimeout(() => guideRead(p.brief?.line || ''), 600);
    } break;
    case 'observe': $('#side').classList.remove('hidden'); showObserve(p); if (changed) { sfx.lightsOn(); guideRead(p.observe?.line || 'Quan sát thật kỹ nhé!'); } break;
    case 'dark': if (changed) { sfx.lightsOff(); stage.say('Tắt đèn!', 2600, 'shock'); stage.showTitle('TẮT ĐÈN!', 'Có điều gì đó đang thay đổi…', 2800); } break;
    case 'task': $('#side').classList.remove('hidden'); sideSig = ''; if (st?.round_) renderSide(st.round_); else if (p.host) renderSide(p.host); if (changed) { sfx.lightsOn(); guideRead(p.task?.line || 'Khôi phục bảo tàng nào!'); } break;
    case 'reveal': $('#side').classList.remove('hidden'); if (p.reveal) { showReveal(p.reveal); if (changed) { sfx.lightsOn(); readReveal(p.reveal); } } break;
    case 'awaken': if (changed) { sfx.awaken(); stage.showTitle('BẢO TÀNG THỨC TỈNH!', p.awaken?.classTitle || '', 4200); setTimeout(() => { guideRead(p.awaken?.line || G.MC_LINES.awaken, true, 'happy'); sfx.applause(3); }, 1800); } break;
    case 'results': case 'ended': showResults(p.results); if (changed && p.phase === 'results') { sfx.victory(); setTimeout(() => sfx.applause(2.5), 900); readTitles(p.results); } break;
  }
}
function showIntro(p) {
  const plan = (p.intro?.plan || []).map(x => `<div class="pl-step r-${esc(x.key)}">${icon(MEM_ICON[x.key] || 'star')}<b>Phòng ${x.round}</b><span>${esc(x.name)}</span><small>${esc(x.mem)} · ${x.questions} câu hỏi</small></div>`).join('');
  $('#intro').classList.remove('hidden');
  $('#intro').innerHTML = `<div class="panel mu-panel intro-panel"><h2>Thử thách siêu trí nhớ</h2>
    <div class="rules4"><div>${icon('eye')}<b>Quan sát</b> các hiện vật kiến thức trong phòng trưng bày</div><div>${icon('moon')}<b>Tắt đèn!</b> Hiện vật biến mất, bị thay đổi hoặc thành hộp bí ẩn</div><div>${icon('refresh')}<b>Khôi phục</b> bảo tàng bằng trí nhớ: kéo thả hoặc chạm</div><div>${icon('book')}<b>Kiến thức</b>: trả lời câu hỏi về hiện vật để lấy điểm hiểu bài</div></div>
    <p class="center">Điểm <b>ghi nhớ</b> và điểm <b>kiến thức</b> tính riêng. Không ai bị loại. Mỗi bạn một phòng trưng bày riêng, vị trí hiện vật khác nhau.</p>
    ${plan ? `<div class="plan-row">${plan}</div>` : ''}</div>`;
}
function sideHead(name, round, sub) { return `<div class="side-head"><b>${esc(name)} · Phòng ${round}</b><span>${esc(sub)}</span></div>`; }
function showObserve(p) {
  const info = G.roundInfo((p.round || 1) - 1);
  $('#side').innerHTML = sideHead(p.roundName, p.round, info.desc) + `<div class="obs-big">${icon('eye')}<b id="obsTimer"></b><span>giây để ghi nhớ</span></div>
    <div class="side-note">Mỗi bạn có một phòng trưng bày với <b>vị trí riêng</b> trên máy của mình. Hãy nhìn màn hình của em, nhớ kỹ <b>hiện vật nào ở bệ số mấy</b>!</div>
    <div class="side-note mem-what">${icon(MEM_ICON[info.key] || 'star')} Sau khi tắt đèn: <b>${esc(info.mem)}</b>.</div>`;
}
// bảng bên phải khi đang khôi phục: tiến độ cả lớp (không lộ đáp án)
function renderSide(h) {
  if (ph?.phase !== 'task') return;
  const sig = JSON.stringify([h.round, h.doneP, h.memProgress, h.tasks.map(t => t.progress)]);
  if (sig === sideSig) return; sideSig = sig;
  const conn = Math.max(1, st?.connectedCount || 1); const mp = h.memProgress;
  $('#side').innerHTML = sideHead(h.name, h.round, h.mem) + `
    <div class="ship-card mem-card"><div class="sc-top"><span class="task-chip">${icon(MEM_ICON[h.key] || 'star')} Ghi nhớ</span><small>${mp.done}/${conn} bạn đã nộp</small></div>
      <div class="st-prog"><i style="width:${Math.round(mp.done / conn * 100)}%"></i></div></div>
    <div class="side-list">${h.tasks.map((t, i) => `<div class="ship-card"><div class="sc-top"><span class="task-chip">${esc(t.task)}</span><small>Câu ${i + 1}</small></div>
      <div class="sc-q rich">${rich(t.prompt || '')}</div>
      <div class="sc-prog"><div><b>${t.progress.answered}</b><small>bạn đã trả lời</small></div></div><div class="st-prog"><i style="width:${Math.round(t.progress.answered / conn * 100)}%"></i></div></div>`).join('')}</div>
    <div class="side-foot">${icon('users')} <b>${h.doneP}</b>/${conn} bạn đã hoàn thành phòng này</div>`;
  renderMath($('#side'));
}
const MODE_TXT = { restore: 'khôi phục đúng vị trí', change: 'tìm đúng hiện vật bị thay đổi', boxes: 'đặt đúng hiện vật vào hộp' };
function showReveal(r) {
  const m = r.mem || {};
  $('#side').innerHTML = sideHead(r.name, r.round, 'Bật đèn – cùng xem lại') + `
    <div class="ship-card mem-card"><div class="sc-top"><span class="task-chip">${icon(MEM_ICON[m.mode] || 'star')} Ghi nhớ</span><b class="rate ${m.rate >= 70 ? 'good' : m.rate >= 40 ? 'mid' : 'low'}">${m.rate}%</b></div>
      <small>Cả lớp ${MODE_TXT[m.mode] || ''}: ${m.hits}/${m.total} hiện vật · ${m.perfect} bạn nhớ trọn vẹn</small>
      ${(m.hard || []).length ? `<div class="hard-row"><small>Hiện vật hay bị quên:</small>${m.hard.map(h => `<div class="hard-it">${exhibitHtml(h.item, { cls: 'mini' })}<i>${h.n} lần</i></div>`).join('')}</div>` : ''}</div>
    <div class="side-list">${(r.tasks || []).map((t, i) => `<div class="ship-card tally"><div class="sc-top"><span class="task-chip">${esc(t.task)}</span><b class="rate ${t.stats.rate >= 70 ? 'good' : t.stats.rate >= 40 ? 'mid' : 'low'}">${t.stats.rate}%</b></div>
      <div class="sc-q rich small">${rich(t.prompt || '')}</div>
      <div class="ans-line">${icon('check')} <span class="rich">${rich(t.answerText || '', { inline: true })}</span></div>
      ${(t.confused || []).length ? `<div class="conf-line">Hay nhầm: ${t.confused.map(c => `${esc(c.label)} (${c.n})`).join('; ')}</div>` : ''}
      ${t.explanation ? `<div class="rv-exp">${icon('book')} <span class="rich">${rich(t.explanation)}</span></div>` : ''}</div>`).join('')}</div>`;
  renderMath($('#side'));
}
function readReveal(r) {
  const m = r.mem || {}; const lines = m.rate >= 70 ? G.MC_LINES.good : G.MC_LINES.bad;
  let msg = `${G.MC_LINES.reveal} Cả lớp nhớ đúng ${m.rate || 0} phần trăm hiện vật. ${m.rate >= 70 ? lines[r.round % lines.length] : 'Cùng xem lại vị trí ban đầu nhé!'}`;
  const worst = (r.tasks || []).slice().sort((a, b) => a.stats.rate - b.stats.rate)[0];
  if (worst && worst.stats.attempted && worst.stats.rate < 60) msg += ` Câu ${G.speakable(worst.prompt).slice(0, 60)}: đáp án là ${G.speakable(worst.answerText).slice(0, 80)}.`;
  setTimeout(() => guideRead(msg), 1000);
}
function showResults(r) {
  if (!r) return;
  $('#results').classList.remove('hidden');
  const who = (p) => p ? `<div class="who">${avatarSvg(p.avatar, 66, COLORS[p.color ?? 0])}<b>${esc(p.name)}</b><small>Ghi nhớ ${p.memScore} · Kiến thức ${p.knowScore}</small></div>` : '<div class="who"><small>Chưa có</small></div>';
  $('#results').innerHTML = `<div class="panel mu-panel res-panel"><small class="muted">Danh hiệu của bảo tàng${r.className ? ` – lớp ${esc(r.className)}` : ''}</small><h2>${esc(r.classTitle)}</h2>
    <div class="big-rate two"><div><b>${r.memRate}%</b><span>ghi nhớ đúng</span></div><div><b>${r.knowRate}%</b><span>hiểu kiến thức</span></div><div><b>${r.players}</b><span>nhà thám hiểm</span></div></div>
    <div class="titles4">${r.titles.map((t, i) => `<div class="t4" style="--d:${i * 0.35}s">${icon('trophy')}<h3>${esc(t.name)}</h3>${who(t.player)}<p>${esc(t.desc)}</p></div>`).join('')}</div>
    <div class="res-cols"><div><h3>Bảng vàng bảo tàng</h3>${(r.board || []).slice(0, 8).map((p, i) => `<div class="rteam" style="--tc:${COLORS[p.color ?? 0]}"><b>${i + 1}</b>${avatarSvg(p.avatar, 26, COLORS[p.color ?? 0])}<span>${esc(p.name)}</span><i>${p.memScore} + ${p.knowScore}</i><em>${p.score}</em></div>`).join('') || '<p class="muted">Chưa có điểm</p>'}</div>
    <div><h3>Cùng ôn lại</h3>${(r.hard || []).slice(0, 4).map(m => `<div class="miss"><b class="rich">${rich(m.prompt || '', { inline: true })}</b><span class="rich">Đáp án: ${rich(m.answerText || '', { inline: true })}</span><i>${m.rate}%</i></div>`).join('') || '<p class="muted">Cả lớp đều nắm vững kiến thức!</p>'}</div></div></div>`;
  renderMath($('#results'));
}
function readTitles(r) {
  if (!r) return;
  const parts = r.titles.map(t => `${t.name}: ${t.player ? t.player.name : ''}`);
  setTimeout(() => guideRead(`Xin chúc mừng các nhà thám hiểm! ${parts.join('. ')}.`, true, 'happy'), 1400);
}
function renderLobby() {
  if (!st || st.phase !== 'lobby') return;
  const list = st.players;
  $('#plTitle').textContent = list.length ? `${list.length} nhà thám hiểm đã vào bảo tàng` : 'Đang chờ các nhà thám hiểm…';
  $('#estTxt').textContent = `${st.total} phòng · khoảng ${Math.round(st.estimateSec / 60)} phút`;
  $('#plist').innerHTML = list.map(p => `<button class="pl ${p.connected ? '' : 'off'}" data-id="${p.id}">${avatarSvg(p.avatar, 40, COLORS[p.color ?? 0])}<span>${esc(p.name)}</span></button>`).join('');
  $$('#plist .pl').forEach(b => b.onclick = async () => { if (await confirmBox(`Mời ${nameOf(+b.dataset.id)} ra khỏi phòng?`, 'Mời ra')) socket.emit('host:kick', +b.dataset.id); });
}
function feed(text, kind = '') {
  const f = $('#feed'); const top = f.firstElementChild;
  if (top && top.dataset.t === text && !top.classList.contains('out')) { const n = (+top.dataset.n || 1) + 1; top.dataset.n = n; top.textContent = `${text} ×${n}`; return; }
  const el = document.createElement('div'); el.className = 'feed-item ' + kind; el.textContent = text; el.dataset.t = text;
  f.prepend(el); while (f.children.length > 3) f.lastChild.remove();
  setTimeout(() => el.classList.add('out'), 5200); setTimeout(() => el.remove(), 6000);
}
function renderControls() {
  if (!st) return; const p = st.phase; const live = ['intro', 'brief', 'observe', 'dark', 'task', 'reveal', 'awaken'].includes(p);
  $('#cStart').classList.toggle('hidden', p !== 'lobby'); $('#cStart').disabled = st.players.length < 1 || st.usableCount < 1;
  $('#cStart').title = st.players.length < 1 ? 'Chưa có học sinh nào trong phòng' : st.usableCount < 1 ? 'Bộ câu hỏi chưa có hiện vật dùng được' : '';
  $('#cLock').textContent = st.locked ? 'Mở khóa phòng' : 'Khóa phòng';
  $('#cLock').classList.toggle('hidden', ['results', 'ended'].includes(p));
  $('#cPause').classList.toggle('hidden', !['brief', 'observe', 'dark', 'task', 'reveal', 'awaken'].includes(p)); $('#cPause').textContent = st.paused ? 'Tiếp tục' : 'Tạm dừng';
  $('#cNext').classList.toggle('hidden', !live && p !== 'results');
  $('#cNext').textContent = { results: 'Kết thúc buổi chơi', intro: 'Bỏ qua giới thiệu', brief: 'Mở cửa ngay', observe: 'Tắt đèn ngay', dark: 'Bật đèn', task: 'Kết thúc phòng này', reveal: 'Phòng tiếp theo', awaken: 'Trao danh hiệu' }[p] || 'Bỏ qua bước này';
  $('#cExtend').classList.toggle('hidden', !['task', 'observe'].includes(p) || st.paused);
  $('#cBoard').classList.toggle('hidden', p === 'lobby' || p === 'ended'); $('#cBoard').textContent = st.leaderboardVisible ? 'Ẩn xếp hạng trên máy HS' : 'Hiện xếp hạng trên máy HS';
  $('#cEnd').classList.toggle('hidden', !live || p === 'awaken');
  $('#cReport').classList.toggle('hidden', !['results', 'ended'].includes(p));
}
const Hx = (ev, arg) => new Promise(res => socket.emit(ev, arg, (r) => { if (r?.error) toast(r.error, 'err'); res(r); }));
$('#cStart').onclick = () => { ensureAudio(); Hx('host:start'); };
$('#cLock').onclick = () => Hx('host:lock', !st?.locked);
$('#cPause').onclick = () => Hx(st?.paused ? 'host:resume' : 'host:pause');
$('#cNext').onclick = () => Hx('host:next');
$('#cExtend').onclick = () => Hx('host:extend', 15);
$('#cBoard').onclick = () => Hx('host:leaderboard', !st?.leaderboardVisible);
$('#cEnd').onclick = async () => { if (await confirmBox('Kết thúc sớm? Điểm các em đã có được giữ nguyên, các phòng còn lại sẽ bỏ qua và bảo tàng thức tỉnh ngay.', 'Kết thúc')) Hx('host:end'); };
$('#cReport').onclick = () => { if (st?.sessionId) window.open(`/giao-vien#bao-cao/${st.sessionId}`, '_blank'); };
// tự ẩn bớt thanh điều khiển khi không dùng chuột
let idleT = null; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 6000); };
['pointermove', 'keydown'].forEach(e => addEventListener(e, wake)); wake();
