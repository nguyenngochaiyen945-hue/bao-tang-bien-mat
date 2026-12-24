// Thiết bị học sinh – Bảo Tàng Biến Mất: vào phòng không cần tài khoản, chọn nhân vật du khách.
// Mỗi phòng trưng bày: quan sát (vị trí hiện vật riêng của em) → tắt đèn → khôi phục bảo tàng bằng trí nhớ
// (kéo thả / chạm: đặt lại hiện vật biến mất, tìm hiện vật bị thay đổi, đặt đúng hiện vật vào hộp bí ẩn) → nhiệm vụ kiến thức
// (trắc nghiệm, đúng/sai, nối cặp, phân loại, sắp xếp, điền khuyết, trả lời ngắn) → phản hồi ngay → bật đèn xem lại.
// Máy chủ chấm; lời giải chỉ gửi về sau khi em đã nộp. Không ai bị loại. Mất mạng tự kết nối lại, bài đã nộp vẫn còn.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as G from './shared/gallery.mjs';
import { $, $$, esc, api, toast, renderMath, icon, rich, mediaHtml } from './common.js';
import { sfx, playMusic, ensureAudio, audioSettings, setMuted, setVolume, setCalm, speak } from './audio.js';
import { avatarSvg, COLORS, exhibitHtml, emptyPedestal, mysteryBox, guideSvg, statueSvg } from './art.js';
import { MuseumStage } from './museum.js';

const qs = new URLSearchParams(location.search);
let code = qs.get('code') || ''; const practice = qs.get('tuhoc') || qs.get('practice') || '';
let sock = null, myKey = null, me = null, ph = null, offset = 0, finalData = null, revealData = null, scene = null;
let stn = null, lastTick = -1, roundSig = '', sending = false;
// bản nháp của em trong phòng hiện tại (giữ nguyên khi có hiệu ứng bất ngờ hoặc kết nối lại)
let draft = null; const resetDraft = () => { draft = { place: {}, pick: new Set(), fill: {}, sel: null, tasks: {}, fb: null, seenFb: new Set(), memFbSeen: false }; }; resetDraft();
const keyFor = (c) => `bm_key_${c}`;
const serverNow = () => Date.now() + offset;
const MEM_HELP = {
  restore: 'Chạm một hiện vật trong khay rồi chạm vào bệ trống (hoặc kéo thả) để đặt lại đúng vị trí.',
  change: 'Chạm vào những hiện vật đã bị thay đổi so với lúc quan sát.',
  boxes: 'Chạm một hiện vật trong khay rồi chạm vào hộp bí ẩn (hoặc kéo thả). Cẩn thận: khay có cả hiện vật đánh lừa!',
};

const soundIcon = () => { $('#btnSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIcon();
$('#btnSettings').innerHTML = icon('settings');
$('#btnSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIcon(); };
$('#btnSettings').onclick = openSettings;
$('#sheetX').onclick = () => $('#sheet').classList.add('hidden');

// ================= Tham gia =================
$('#inCode').value = code;
$('#btnCode').onclick = checkCode;
$('#inCode').addEventListener('keydown', e => { if (e.key === 'Enter') checkCode(); });
let roomInfo = null; let look = JSON.parse(localStorage.getItem('bm_look') || 'null') || { avatar: G.AVATAR_KEYS[Math.floor(Math.random() * G.AVATAR_KEYS.length)], color: Math.floor(Math.random() * COLORS.length) };
if (!G.AVATARS[look.avatar]) look.avatar = G.AVATAR_KEYS[0];
async function checkCode() {
  ensureAudio();
  code = $('#inCode').value.replace(/\D/g, '');
  if (code.length !== 6) return toast('Mã phòng gồm 6 chữ số', 'err');
  const r = await api(`/api/public/room/${code}`).catch(() => ({}));
  if (!r.exists) return toast('Không tìm thấy phòng. Kiểm tra lại mã nhé.', 'err');
  history.replaceState(null, '', `/play?code=${code}`);
  if (localStorage.getItem(keyFor(code))) return connect({ key: localStorage.getItem(keyFor(code)) });
  if (r.locked) return toast('Phòng đã khóa. Nhờ thầy cô mở khóa nhé.', 'err');
  roomInfo = r; showProfile();
}
function showProfile() {
  $('#stepCode').classList.add('hidden'); $('#stepHero').classList.remove('hidden');
  $('#roomTitle').textContent = roomInfo?.title || '';
  if (roomInfo?.requireStudentCode) { $('#codeLbl').textContent = 'Mã học sinh (bắt buộc)'; $('#inSid').placeholder = 'Nhập mã học sinh'; }
  $('#inName').value = $('#inName').value || localStorage.getItem('bm_name') || '';
  renderLook();
}
function renderLook() {
  $('#avGrid').innerHTML = G.AVATAR_KEYS.map(k => `<button type="button" class="av ${look.avatar === k ? 'on' : ''}" data-a="${k}">${avatarSvg(k, 58, COLORS[look.color])}<span>${esc(G.AVATARS[k].name)}</span><small>${esc(G.AVATARS[k].role || '')}</small></button>`).join('');
  $('#colGrid').innerHTML = COLORS.map((c, i) => `<button type="button" class="${look.color === i ? 'on' : ''}" data-c="${i}" style="background:${c}" aria-label="Màu ${i + 1}"></button>`).join('');
  $$('#avGrid .av').forEach(b => b.onclick = () => { look.avatar = b.dataset.a; sfx.select(); renderLook(); });
  $$('#colGrid button').forEach(b => b.onclick = () => { look.color = +b.dataset.c; sfx.select(); renderLook(); });
}
if (practice) api(`/api/practice/${encodeURIComponent(practice)}`).then(p => { roomInfo = { title: `Tự luyện: ${p.title}` }; showProfile(); }).catch(e => toast(e.message, 'err'));
else if (code.length === 6) checkCode();
$('#btnJoin').onclick = () => {
  ensureAudio();
  const name = $('#inName').value.trim(); if (!name) return toast('Em hãy nhập tên hoặc biệt danh nhé', 'err');
  if (roomInfo?.requireStudentCode && !$('#inSid').value.trim()) return toast('Em hãy nhập mã học sinh', 'err');
  localStorage.setItem('bm_name', name); localStorage.setItem('bm_look', JSON.stringify(look));
  if (practice) return connect({ solo: true, name, look, studentCode: $('#inSid').value.trim() });
  connect({ name, studentCode: $('#inSid').value.trim(), look });
};

function connect(data) {
  if (sock) sock.disconnect();
  sock = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  let first = true;
  sock.on('connect', () => {
    if (data.solo) {
      if (!first) { showOverlay(`<div class="panel mu-panel center"><h2>Mất kết nối</h2><p>Buổi tự luyện đã dừng. Em hãy bắt đầu lại nhé.</p><button class="btn neon" onclick="location.reload()">Chơi lại</button></div>`); return; }
      sock.emit('solo:join', { practiceCode: practice, name: data.name, look: data.look, studentCode: data.studentCode }, (r) => { if (r.error) { toast(r.error, 'err'); return; } myKey = r.key; enterGame(); setTimeout(() => sock.emit('solo:start', null, () => { }), 600); });
      first = false; return;
    }
    const payload = first ? { code, ...data } : { code, key: myKey };
    sock.emit('player:join', payload, (r) => {
      if (r.error) { if (data.key && first) { localStorage.removeItem(keyFor(code)); location.reload(); return; } toast(r.error, 'err'); return; }
      myKey = r.key; localStorage.setItem(keyFor(code), r.key); if (first) enterGame(); else toast('Đã kết nối lại – điểm và bài làm của em vẫn còn nguyên', 'ok');
      first = false;
    });
  });
  sock.on('disconnect', () => { if (ph?.phase !== 'ended') toast('Mất kết nối… đang thử kết nối lại', 'err'); });
  sock.on('kicked', (d) => { localStorage.removeItem(keyFor(code)); showOverlay(`<div class="panel mu-panel center"><h2>Đã rời phòng</h2><p>${esc(d.reason)}</p><button class="btn neon" onclick="location.href='/play'">Tham gia lại</button></div>`); sock.disconnect(); });
  sock.on('phase', onPhase);
  sock.on('self', onSelf);
  sock.on('notice', onNotice);
  sock.on('reveal', (d) => { revealData = d; if (ph?.phase === 'reveal') renderStation(); });
  sock.on('final', (d) => { finalData = d; if (ph && ['awaken', 'results', 'ended'].includes(ph.phase)) phaseView(ph, false); });
}
function enterGame() {
  $('#joinView').classList.add('hidden'); $('#gameView').classList.remove('hidden'); playMusic('lobby');
  if (!scene) scene = new MuseumStage($('#sceneCanvas'), { mode: 'player' });
}

// ================= Dữ liệu cá nhân =================
function onSelf(s) {
  if (s.serverNow) offset = s.serverNow - Date.now();
  const first = !me; me = s; stn = s.station; renderStats();
  if (first && ph?.phase === 'lobby') showOverlay(lobbyHtml(), 'lobby');
  if (stn) { const sig = stn.round; if (sig !== roundSig) { roundSig = sig; resetDraft(); revealData = null; } }
  if (stn && ph && ['observe', 'task', 'reveal'].includes(ph.phase)) renderStation();
}
function renderStats() {
  if (!me) return;
  $('#hStats').innerHTML = `<span class="chip-s mem" title="Điểm ghi nhớ">${icon('eye')}<b>${me.memScore}</b></span><span class="chip-s know" title="Điểm kiến thức">${icon('book')}<b>${me.knowScore}</b></span>${me.streak >= 2 ? `<span class="chip-s hot" title="Chuỗi đúng">${icon('bolt')}<b>${me.streak}</b></span>` : ''}`;
}

// ================= Giai đoạn =================
let timerTick = null;
function onPhase(p) {
  if (p.serverNow) offset = p.serverNow - Date.now();
  const prev = ph; ph = p; const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  phaseView(p, changed);
}
function phaseView(p, changed) {
  document.body.dataset.phase = p.phase; document.body.dataset.round = p.roundKey || '';
  const inRoom = ['brief', 'observe', 'dark', 'task', 'reveal'].includes(p.phase);
  $('#hRound').textContent = p.total && p.round && inRoom ? `Phòng ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#hPhase').textContent = p.paused ? 'Tạm dừng' : (inRoom && p.roundName ? p.roundName : (G.PHASES[p.phase] || p.name || ''));
  clearInterval(timerTick); lastTick = -1;
  const span = p.phase === 'task' ? Math.max(15000, (stn?.until || p.until) - (p.task ? serverNow() : 0)) : 0; if (p.phase === 'task' && changed) phaseView.span = span || 45000;
  const tt = () => {
    const until = p.phase === 'task' && stn?.until ? stn.until : p.until;
    const l = until && !p.paused ? Math.max(0, Math.ceil((until - serverNow()) / 1000)) : null;
    const show = l != null && ['intro', 'brief', 'observe', 'task', 'reveal'].includes(p.phase);
    $('#hTimer').textContent = show ? `${l}s` : ''; $('#hTimer').classList.toggle('low', show && l <= 10 && ['task', 'observe'].includes(p.phase));
    if (show && l <= 5 && l > 0 && l !== lastTick && ['task', 'observe'].includes(p.phase)) { lastTick = l; sfx.tick(); }
    const bar = $('#tBar'); if (bar && until) { const tot = p.phase === 'observe' ? (p.until - (phaseView.obsAt || p.until - 12000)) : (phaseView.span || 45000); bar.style.width = `${Math.max(0, Math.min(100, (until - serverNow()) / tot * 100))}%`; }
    const ob = $('#obsNum'); if (ob) ob.textContent = l ?? '';
  };
  if (p.phase === 'observe' && changed) phaseView.obsAt = serverNow();
  tt(); timerTick = setInterval(tt, 250);
  const showScene = ['lobby', 'intro', 'brief', 'dark', 'awaken', 'results', 'ended'].includes(p.phase);
  $('#scene').classList.toggle('hidden', !showScene);
  if (scene && changed) { scene.setPhase(p.phase, { finalRoom: p.brief?.finalRoom, parade: p.awaken?.parade || p.results?.parade }); if (p.phase === 'brief') scene.showTitle(`Phòng ${p.round}`, p.roundName, 3000); }
  $('#station').classList.toggle('hidden', !['observe', 'task', 'reveal'].includes(p.phase) || p.paused);
  if (p.paused) { showOverlay(`<div class="panel mu-panel center"><h2>${icon('pause')} Tạm dừng</h2><p>Thầy cô đang tạm dừng chuyến tham quan. Bài làm và điểm của em vẫn được giữ nguyên.</p></div>`, 'pause'); playMusic('lobby'); return; }
  const last = p.round === p.total && p.total > 1;
  switch (p.phase) {
    case 'lobby': showOverlay(lobbyHtml(), 'lobby'); playMusic('lobby'); break;
    case 'intro': if (changed) sfx.door(); showOverlay(introHtml(p), 'intro'); playMusic('lobby'); break;
    case 'brief': playMusic(last ? 'final' : 'lobby'); if (changed) { sfx.door(); vibrate(25); if (p.brief?.finalRoom) setTimeout(() => { sfx.secret(); burst('gold', `<b>${esc(G.FINAL_ROOM.name.toUpperCase())}!</b><small>${esc(p.brief.finalRoom.line)}</small>`); }, 700); } showOverlay(briefHtml(p), 'brief'); break;
    case 'observe': hideOverlay(); playMusic('observe'); if (changed) { sfx.lightsOn(); vibrate(20); } renderStation(); break;
    case 'dark': playMusic(null); if (changed) { sfx.lightsOff(); vibrate([40, 30, 40]); } showOverlay(`<div class="dark-card"><div class="owl-lamp">${guideSvg(110, 'shock')}</div><h2>TẮT ĐÈN!</h2><p>Có điều gì đó đang thay đổi trong phòng trưng bày…</p><small>${esc(stn?.memText || '')}</small></div>`, 'dark'); break;
    case 'task': hideOverlay(); playMusic(last ? 'final' : 'task'); if (changed) { sfx.lightsOn(); vibrate([30, 40, 30]); } renderStation(); break;
    case 'reveal': hideOverlay(); playMusic('observe'); if (changed) sfx.lightsOn(); renderStation(); break;
    case 'awaken': playMusic('awaken'); if (changed) { sfx.awaken(); vibrate([50, 50, 50, 50, 120]); } showAwaken(p); break;
    case 'results': case 'ended': if (changed && p.phase === 'results') { sfx.victory(); setTimeout(() => sfx.applause(2), 800); } playMusic('results'); if (finalData) showFinal(); else showOverlay(`<div class="panel mu-panel center"><h2>Đang tổng kết…</h2></div>`, 'final'); break;
  }
}
function lobbyHtml() {
  const m = me;
  return `<div class="panel mu-panel center lobby-card"><div class="me-av">${m ? avatarSvg(m.look.avatar, 92, COLORS[m.look.color ?? 0]) : ''}</div>
    <h2>${m ? esc(m.name) : ''}</h2><p class="muted">${m ? esc(G.AVATARS[m.look.avatar]?.name || '') + ' · ' + esc(G.AVATARS[m.look.avatar]?.role || '') : ''}</p>
    <p>Em đã vào bảo tàng! Chờ thầy cô mở cửa nhé.</p>
    <button class="btn ghost sm" id="btnLook">Đổi nhân vật</button>
    <p class="muted small">Mẹo: khi quan sát, hãy nhớ <b>hiện vật nào ở bệ số mấy</b>.</p></div>`;
}
document.addEventListener('click', (e) => { if (e.target.closest('#btnLook')) openLook(); });
function openLook() {
  $('#sheet').classList.remove('hidden');
  const draw = () => {
    $('#sheetBody').innerHTML = `<h2>Chọn nhân vật</h2><div class="av-grid">${G.AVATAR_KEYS.map(k => `<button type="button" class="av ${me?.look.avatar === k ? 'on' : ''}" data-a="${k}">${avatarSvg(k, 54, COLORS[me?.look.color ?? 0])}<span>${esc(G.AVATARS[k].name)}</span></button>`).join('')}</div>
      <div class="sw">${COLORS.map((c, i) => `<button type="button" class="${me?.look.color === i ? 'on' : ''}" data-c="${i}" style="background:${c}" aria-label="Màu ${i + 1}"></button>`).join('')}</div>`;
    $$('#sheetBody .av').forEach(b => b.onclick = () => setLook({ avatar: b.dataset.a, color: me.look.color }));
    $$('#sheetBody .sw button').forEach(b => b.onclick = () => setLook({ avatar: me.look.avatar, color: +b.dataset.c }));
  };
  const setLook = (l) => sock.emit('player:look', l, (r) => { if (r?.error) return toast(r.error, 'err'); me.look = l; localStorage.setItem('bm_look', JSON.stringify(l)); sfx.select(); draw(); if (ph?.phase === 'lobby') showOverlay(lobbyHtml(), 'lobby'); });
  draw();
}
function introHtml(p) {
  const plan = (p.intro?.plan || []).map(x => `<div class="pl-step r-${esc(x.key)}"><b>${x.round}</b><span>${esc(x.name)}</span><small>${esc(x.mem)}</small></div>`).join('');
  return `<div class="panel mu-panel center intro-card"><div class="owl-mini">${guideSvg(80, 'happy')}</div><h2>Chào nhà thám hiểm!</h2><p>${esc(G.MC_LINES.intro)}</p>
    <div class="plan-row">${plan}</div><p class="muted small">Điểm <b>ghi nhớ</b> và điểm <b>kiến thức</b> tính riêng. Không ai bị loại!</p></div>`;
}
function briefHtml(p) {
  const b = p.brief || {};
  return `<div class="panel mu-panel center brief-card r-${esc(b.key || '')}"><small class="muted">Phòng ${b.round || p.round}/${p.total}</small><h2>${esc(b.name || p.roundName)}</h2><p>${esc(b.desc || '')}</p>
    <div class="mem-what">${icon({ restore: 'refresh', change: 'eye', boxes: 'box' }[b.key] || 'star')} Sau khi tắt đèn: <b>${esc(b.mem || '')}</b></div><p class="muted small">Chuẩn bị quan sát thật kỹ nhé!</p></div>`;
}

// ================= Phòng trưng bày của em =================
function renderStation() {
  const box = $('#station'); if (!stn || !ph) return;
  if (ph.phase === 'observe' && stn.phase === 'observe') return renderObserve(box);
  if (ph.phase === 'task' && stn.phase === 'task') return renderTask(box);
  if (ph.phase === 'reveal' && stn.phase === 'reveal') return renderReveal(box);
}
const gridCls = (n) => `ex-grid n${n}`;
function renderObserve(box) {
  box.innerHTML = `<div class="st-head obs"><div class="obs-t">${icon('eye')}<b>Quan sát &amp; ghi nhớ!</b><span><b id="obsNum"></b> giây</span></div><div class="t-bar"><i id="tBar"></i></div></div>
    <div class="${gridCls(stn.slots.length)} observe">${stn.slots.map((it, i) => `<div class="slot" style="--d:${i * 0.09}s">${exhibitHtml(it, { salt: stn.round, num: i + 1 })}</div>`).join('')}</div>
    <p class="st-tip">${icon('star')} ${esc(stn.memText)} – nhớ kỹ <b>vị trí</b> của từng hiện vật!</p>`;
  renderMath(box);
}
// ----- nhiệm vụ ghi nhớ -----
function renderTask(box) {
  const m = stn.mem;
  if (!m.done) return renderMem(box);
  // đã nộp ghi nhớ: phản hồi + nhiệm vụ kiến thức lần lượt
  const next = stn.tasks.find(t => !t.done);
  const fbT = draft.fb != null ? stn.tasks.find(t => t.ti === draft.fb) : null;
  if (!draft.memFbSeen) return renderMemFeedback(box, m, true);
  if (fbT) return renderTaskFeedback(box, fbT, !!next);
  if (next) return renderKnow(box, next);
  box.innerHTML = `<div class="st-head">${headHtml('Hoàn thành!')}</div><div class="panel mu-panel center done-card"><div class="owl-mini">${guideSvg(90, 'happy')}</div><h2>Em đã khôi phục xong phòng này!</h2>
    <p>Ghi nhớ: <b>${m.result.hits}/${m.result.total}</b> hiện vật · Kiến thức: <b>${stn.tasks.filter(t => t.result?.ratio >= 1).length}/${stn.tasks.length}</b> câu đúng</p><p class="muted">Chờ các bạn khác một chút, sắp bật đèn xem lại…</p></div>`;
}
function headHtml(title) { return `<div class="st-top"><b>${esc(title)}</b><small>${esc(stn.name)} · Phòng ${stn.round}/${stn.total}</small></div><div class="t-bar"><i id="tBar"></i></div>`; }
function renderMem(box) {
  const m = stn.mem; const placedIds = new Set(Object.keys(m.mode === 'restore' ? draft.place : {}).filter(id => draft.place[id] != null));
  const usedIds = new Set(Object.values(draft.fill));
  let slots, tray = '';
  if (m.mode === 'restore') {
    const bySlot = {}; for (const [id, s] of Object.entries(draft.place)) if (s != null) bySlot[s] = id;
    slots = m.slots.map((x, i) => {
      if (!x.empty) return `<div class="slot fixed">${exhibitHtml(x, { salt: stn.round, num: i + 1 })}</div>`;
      const id = bySlot[i]; const t = id && m.tray.find(t => t.id === id);
      return `<div class="slot drop ${t ? 'filled' : ''} ${draft.sel && !t ? 'want' : ''}" data-slot="${i}">${t ? exhibitHtml(t, { salt: stn.round, num: i + 1, cls: 'placed' }) : emptyPedestal(i + 1)}</div>`;
    });
    tray = m.tray.filter(t => !placedIds.has(t.id)).map(t => `<div class="tok ${draft.sel === t.id ? 'sel' : ''}" data-id="${t.id}">${exhibitHtml(t, { salt: stn.round })}</div>`).join('');
  } else if (m.mode === 'change') {
    slots = m.slots.map((x, i) => `<div class="slot pickable ${draft.pick.has(i) ? 'picked' : ''}" data-pick="${i}">${exhibitHtml(x, { salt: stn.round, num: i + 1 })}${draft.pick.has(i) ? `<span class="pick-mark">${icon('eye')} Đã đổi!</span>` : ''}</div>`);
  } else {
    slots = m.slots.map((x, i) => {
      if (!x.box) return `<div class="slot fixed">${exhibitHtml(x, { salt: stn.round, num: i + 1 })}</div>`;
      const id = draft.fill[i]; const t = id && m.tray.find(t => t.id === id);
      return `<div class="slot drop ${t ? 'filled' : ''} ${draft.sel && !t ? 'want' : ''}" data-slot="${i}">${t ? exhibitHtml(t, { salt: stn.round, num: i + 1, cls: 'placed' }) : mysteryBox(x.box)}</div>`;
    });
    tray = m.tray.filter(t => !usedIds.has(t.id)).map(t => `<div class="tok ${draft.sel === t.id ? 'sel' : ''}" data-id="${t.id}">${exhibitHtml(t, { salt: stn.round })}</div>`).join('');
  }
  const need = m.k; const have = m.mode === 'restore' ? placedIds.size : m.mode === 'change' ? draft.pick.size : usedIds.size;
  box.innerHTML = `<div class="st-head">${headHtml(m.mode === 'restore' ? 'Khôi phục hiện vật biến mất' : m.mode === 'change' ? 'Tìm hiện vật bị thay đổi' : 'Mở hộp bí ẩn')}</div>
    <p class="st-tip">${esc(MEM_HELP[m.mode])}</p>
    <div class="${gridCls(m.slots.length)} task">${slots.join('')}</div>
    ${m.mode !== 'change' ? `<div class="tray-wrap"><small>Khay hiện vật ${m.mode === 'boxes' ? '(có hiện vật đánh lừa)' : ''}</small><div class="tray">${tray || '<span class="muted small">Đã đặt hết hiện vật!</span>'}</div></div>` : ''}
    <div class="st-act"><span class="cnt">${m.mode === 'change' ? `Đã chọn <b>${have}</b>/${need}` : `Đã đặt <b>${have}</b>/${need}`}</span>
      ${have ? '<button class="btn ghost sm" id="mReset">Làm lại</button>' : ''}<button class="btn neon lg" id="mSend" ${have ? '' : 'disabled'}>${icon('check')} Nộp – kiểm tra trí nhớ</button></div>`;
  renderMath(box);
  // chạm để chọn / đặt
  $$('.tok', box).forEach(el => bindDrag(el, el.dataset.id));
  $$('.slot.drop', box).forEach(el => el.onclick = () => {
    const s = +el.dataset.slot;
    if (el.classList.contains('filled')) { unplace(s); return; }
    if (draft.sel) place(draft.sel, s); else { el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400); toast('Chọn một hiện vật trong khay trước nhé', ''); }
  });
  $$('.slot.pickable', box).forEach(el => el.onclick = () => {
    const i = +el.dataset.pick;
    if (draft.pick.has(i)) draft.pick.delete(i); else { if (draft.pick.size >= need) return toast(`Chỉ có ${need} hiện vật bị thay đổi thôi – bỏ chọn bớt nhé`, ''); draft.pick.add(i); }
    sfx.select(); vibrate(10); renderStation();
  });
  $('#mReset') && ($('#mReset').onclick = () => { draft.place = {}; draft.fill = {}; draft.pick.clear(); draft.sel = null; renderStation(); });
  $('#mSend').onclick = sendMem;
}
function place(id, slot) {
  const m = stn.mem;
  if (m.mode === 'restore') { for (const k of Object.keys(draft.place)) if (draft.place[k] === slot) delete draft.place[k]; draft.place[id] = slot; }
  else { for (const k of Object.keys(draft.fill)) if (draft.fill[k] === id) delete draft.fill[k]; draft.fill[slot] = id; }
  draft.sel = null; sfx.place(); vibrate(15); renderStation();
}
function unplace(slot) {
  const m = stn.mem;
  if (m.mode === 'restore') { for (const k of Object.keys(draft.place)) if (draft.place[k] === slot) delete draft.place[k]; } else delete draft.fill[slot];
  sfx.grab(); renderStation();
}
// kéo thả bằng ngón tay / chuột; nhấc lên nhẹ = chọn
function bindDrag(el, id) {
  el.onpointerdown = (e) => {
    if (e.button > 0) return; e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY; let ghost = null, over = null;
    const move = (ev) => {
      if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) { ghost = el.cloneNode(true); ghost.classList.add('ghost'); document.body.appendChild(ghost); el.classList.add('lift'); sfx.grab(); }
      if (!ghost) return;
      ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
      ghost.style.display = 'none'; const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.slot.drop'); ghost.style.display = '';
      if (t !== over) { over?.classList.remove('over'); over = t; over?.classList.add('over'); if (t) vibrate(6); }
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (ghost) { ghost.remove(); el.classList.remove('lift'); over?.classList.remove('over'); if (over) place(id, +over.dataset.slot); return; }
      draft.sel = draft.sel === id ? null : id; sfx.select(); renderStation();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
}
function sendMem() {
  if (sending) return; const m = stn.mem;
  const answer = m.mode === 'restore' ? { place: draft.place } : m.mode === 'change' ? { slots: [...draft.pick] } : { fill: draft.fill };
  const have = m.mode === 'restore' ? Object.keys(draft.place).length : m.mode === 'change' ? draft.pick.size : Object.keys(draft.fill).length;
  if (have < m.k && !confirm(`Em mới ${m.mode === 'change' ? 'chọn' : 'đặt'} ${have}/${m.k}. Vẫn nộp chứ?`)) return;
  sending = true;
  sock.emit('player:mem', { round: stn.round, answer }, (r) => {
    sending = false;
    if (r?.error) return toast(r.error, 'err');
    draft.memResult = r; draft.memFbSeen = false;
    if (r.hits === r.total) { sfx.unlock(); setTimeout(() => sfx.correct(), 350); vibrate([30, 30, 60]); burst('gold', `<b>${esc(r.message)}</b><small>+${r.points} điểm ghi nhớ</small>`); }
    else if (r.hits) { sfx.partial(); vibrate(40); } else { sfx.wrong(); vibrate([60, 40, 60]); }
    if (!stn.mem.done) { stn.mem.done = true; stn.mem.result = { hits: r.hits, total: r.total, points: r.points, solution: r.solution }; }
    renderStation();
  });
}
// phản hồi ghi nhớ: bệ đúng / sai, vị trí đúng
function renderMemFeedback(box, m, withNext) {
  const res = m.result || draft.memResult || {}; const sol = res.solution || {}; const det = res.detail || [];
  const okSlot = new Set(det.filter(d => d.ok).map(d => d.slot)); const r = draft.memResult;
  let slots;
  if (m.mode === 'restore') {
    slots = m.slots.map((x, i) => { if (!x.empty) return `<div class="slot fixed dim">${exhibitHtml(x, { salt: stn.round, num: i + 1 })}</div>`;
      const id = Object.keys(sol.place || {}).find(k => sol.place[k] === i); const t = m.tray.find(t => t.id === id);
      const mine = Object.keys(draft.place).find(k => draft.place[k] === i);
      const ok = det.length ? okSlot.has(i) || det.some(d => d.slot === i && d.ok) : (mine && mine === id);
      return `<div class="slot ${ok ? 'good' : 'bad'}">${t ? exhibitHtml(t, { salt: stn.round, num: i + 1 }) : ''}<span class="fb-mark">${icon(ok ? 'check' : 'x')}</span></div>`; });
  } else if (m.mode === 'change') {
    const ch = new Set(sol.changed || []);
    slots = m.slots.map((x, i) => { const picked = draft.pick.has(i); const isCh = ch.has(i); const cls = isCh ? (picked ? 'good' : 'missed') : (picked ? 'bad' : 'fixed dim');
      return `<div class="slot ${cls}">${exhibitHtml(isCh && sol.original?.[i] ? sol.original[i] : x, { salt: stn.round, num: i + 1 })}${isCh ? `<span class="fb-mark">${icon(picked ? 'check' : 'eye')}</span><small class="was">Ban đầu</small>` : picked ? `<span class="fb-mark">${icon('x')}</span>` : ''}</div>`; });
  } else {
    slots = m.slots.map((x, i) => { if (!x.box) return `<div class="slot fixed dim">${exhibitHtml(x, { salt: stn.round, num: i + 1 })}</div>`;
      const id = sol.fill?.[i]; const t = m.tray.find(t => t.id === id); const ok = draft.fill[i] && draft.fill[i] === id;
      return `<div class="slot ${ok ? 'good' : 'bad'}">${t ? exhibitHtml(t, { salt: stn.round, num: i + 1 }) : ''}<span class="fb-mark">${icon(ok ? 'check' : 'x')}</span></div>`; });
  }
  const hits = r ? r.hits : res.hits, total = r ? r.total : res.total;
  box.innerHTML = `<div class="st-head">${headHtml('Kết quả ghi nhớ')}</div>
    <div class="fb-banner ${hits === total ? 'good' : hits ? 'mid' : 'bad'}"><b>${hits}/${total}</b><span>${esc(r?.message || (hits === total ? 'Trí nhớ siêu đẳng!' : 'Xem lại vị trí đúng nhé!'))}</span><em>+${r ? r.points : res.points || 0} điểm ghi nhớ</em></div>
    <div class="${gridCls(m.slots.length)} fb">${slots.join('')}</div>
    ${withNext ? `<div class="st-act"><button class="btn neon lg" id="goKnow">${icon('book')} Tiếp: nhiệm vụ kiến thức (${stn.tasks.length})</button></div>` : ''}`;
  renderMath(box);
  $('#goKnow') && ($('#goKnow').onclick = () => { draft.memFbSeen = true; sfx.page(); renderStation(); });
}
// ----- nhiệm vụ kiến thức -----
function tdraft(t) { if (!draft.tasks[t.ti]) draft.tasks[t.ti] = { pick: [], labels: t.items.map(() => -1), order: [], fill: Array(t.blanks || 0).fill(-1), text: '', tf: -1 }; return draft.tasks[t.ti]; }
function renderKnow(box, t) {
  const d = tdraft(t); const n = stn.tasks.length; const idx = stn.tasks.indexOf(t) + 1;
  const cards = (sel, attr = 'data-i') => t.items.map((it, i) => `<button type="button" class="kcard ${sel(i) ? 'on' : ''}" ${attr}="${i}">${exhibitHtml(it, { salt: stn.round + t.ti })}</button>`).join('');
  let body = '';
  switch (t.mode) {
    case 'pick': body = `<div class="kgrid">${cards(i => d.pick.includes(i))}</div>${t.multi ? '<p class="st-tip">Có thể chọn nhiều hiện vật.</p>' : ''}`; break;
    case 'tf': body = `<div class="kone">${exhibitHtml(t.items[0], { salt: stn.round })}</div><div class="tf-row">${t.labels.map((l, v) => `<button type="button" class="btn tf ${d.tf === v ? 'on' : ''} ${v ? 'red' : 'green'}" data-tf="${v}">${esc(l)}</button>`).join('')}</div>`; break;
    case 'tfmulti': body = t.items.map((it, i) => `<div class="lrow">${exhibitHtml(it, { salt: stn.round + i, cls: 'mini' })}<div class="chips">${t.labels.map((l, v) => `<button type="button" class="chip ${d.labels[i] === v ? 'on' : ''} ${v ? 'no' : 'yes'}" data-r="${i}" data-v="${v}">${esc(l)}</button>`).join('')}</div></div>`).join(''); break;
    case 'match': case 'classify': body = t.items.map((it, i) => `<div class="lrow">${exhibitHtml(it, { salt: stn.round + i, cls: 'mini' })}<div class="chips">${t.labels.map((l, v) => `<button type="button" class="chip ${d.labels[i] === v ? 'on' : ''}" data-r="${i}" data-v="${v}"><span class="rich">${rich(l, { inline: true })}</span></button>`).join('')}</div></div>`).join(''); break;
    case 'order': body = `<p class="st-tip">Chạm lần lượt các hiện vật theo đúng thứ tự. Chạm vào hàng trên để bỏ ra.</p>
      <div class="order-line">${d.order.map((v, k) => `<button type="button" class="ord" data-o="${k}"><b>${k + 1}</b>${exhibitHtml(t.items[v], { salt: stn.round + v, cls: 'mini' })}</button>`).join('') || '<span class="muted small">Chưa chọn hiện vật nào</span>'}</div>
      <div class="kgrid">${t.items.map((it, i) => d.order.includes(i) ? '' : `<button type="button" class="kcard" data-i="${i}">${exhibitHtml(it, { salt: stn.round + i })}</button>`).join('')}</div>`; break;
    case 'fill': body = Array.from({ length: t.blanks }, (_, b) => `<div class="lrow"><b class="blank-n">【${b + 1}】</b><div class="chips">${t.items.map((it, v) => `<button type="button" class="chip ${d.fill[b] === v ? 'on' : ''}" data-b="${b}" data-v="${v}"><span class="rich">${rich(it.text, { inline: true })}</span></button>`).join('')}</div></div>`).join(''); break;
    case 'short': body = `<input class="input big-input short-in" id="kShort" maxlength="200" placeholder="Nhập câu trả lời của em" value="${esc(d.text)}" autocomplete="off">`; break;
  }
  const ready = { pick: d.pick.length > 0, tf: d.tf >= 0, tfmulti: d.labels.every(v => v >= 0), match: d.labels.every(v => v >= 0), classify: d.labels.every(v => v >= 0), order: d.order.length === t.items.length, fill: d.fill.every(v => v >= 0), short: d.text.trim().length > 0 }[t.mode];
  box.innerHTML = `<div class="st-head">${headHtml(`Kiến thức ${idx}/${n} · ${t.task}`)}</div>
    <div class="kq panel mu-panel"><div class="rich kprompt">${rich(t.prompt)}</div>${t.media ? mediaHtml(t.media) : ''}<small class="muted">${t.pts} điểm kiến thức · trả lời một lần</small></div>
    <div class="kbody k-${t.mode}">${body}</div>
    <div class="st-act"><button class="btn neon lg" id="kSend" ${ready ? '' : 'disabled'}>${icon('check')} Nộp câu trả lời</button></div>`;
  renderMath(box);
  const re = () => { sfx.select(); vibrate(8); renderStation(); };
  $$('.kcard', box).forEach(b => b.onclick = () => { const i = +b.dataset.i; if (t.mode === 'order') d.order.push(i); else if (t.multi) d.pick = d.pick.includes(i) ? d.pick.filter(x => x !== i) : [...d.pick, i]; else d.pick = [i]; re(); });
  $$('.ord', box).forEach(b => b.onclick = () => { d.order.splice(+b.dataset.o, 1); re(); });
  $$('[data-tf]', box).forEach(b => b.onclick = () => { d.tf = +b.dataset.tf; re(); });
  $$('.chip[data-r]', box).forEach(b => b.onclick = () => { d.labels[+b.dataset.r] = +b.dataset.v; re(); });
  $$('.chip[data-b]', box).forEach(b => b.onclick = () => { d.fill[+b.dataset.b] = +b.dataset.v; re(); });
  const si = $('#kShort'); if (si) { si.oninput = () => { d.text = si.value; $('#kSend').disabled = !si.value.trim(); }; si.onkeydown = (e) => { if (e.key === 'Enter' && si.value.trim()) sendKnow(t); }; }
  $('#kSend').onclick = () => sendKnow(t);
}
function sendKnow(t) {
  if (sending) return; const d = tdraft(t);
  const answer = { pick: d.pick, tf: d.tf, tfmulti: d.labels, match: d.labels, classify: d.labels, order: d.order, fill: d.fill, short: d.text.trim() }[t.mode];
  sending = true;
  sock.emit('player:know', { round: stn.round, ti: t.ti, answer }, (r) => {
    sending = false;
    if (r?.error) return toast(r.error, 'err');
    d.res = r; draft.fb = t.ti;
    if (r.correct) { sfx.correct(); vibrate(30); } else if (r.ratio > 0) { sfx.partial(); vibrate(30); } else { sfx.wrong(); vibrate([60, 40, 60]); }
    t.done = true; t.result = { ratio: r.ratio, points: r.points }; t.solution = r.solution; t.explanation = r.explanation; t.answerText = r.answerText;
    renderStation();
  });
}
function renderTaskFeedback(box, t, hasNext) {
  const d = tdraft(t); const r = d.res || { ratio: t.result?.ratio || 0, points: t.result?.points || 0, message: '' }; const sol = t.solution || {};
  const ok = r.ratio >= 1, mid = r.ratio > 0 && !ok;
  let solHtml = '';
  if (sol.mode === 'pick') solHtml = `<div class="kgrid sol">${t.items.map((it, i) => `<div class="kcard ${sol.pick.includes(i) ? 'right' : d.pick.includes(i) ? 'wrong' : 'dim'}">${exhibitHtml(it, { salt: stn.round + t.ti })}</div>`).join('')}</div>`;
  else if (sol.mode === 'order') solHtml = `<div class="order-line sol">${sol.order.map((v, k) => `<div class="ord right"><b>${k + 1}</b>${exhibitHtml(t.items[v], { salt: stn.round + v, cls: 'mini' })}</div>`).join('')}</div>`;
  else if (sol.mode === 'tfmulti' || sol.mode === 'match' || sol.mode === 'classify') { const vals = sol.values || sol.labels; solHtml = t.items.map((it, i) => `<div class="lrow ${d.labels[i] === vals[i] ? 'right' : 'wrong'}">${exhibitHtml(it, { salt: stn.round + i, cls: 'mini' })}<span class="ans-chip rich">${icon(d.labels[i] === vals[i] ? 'check' : 'x')} ${rich(t.labels[vals[i]] || '', { inline: true })}</span></div>`).join(''); }
  box.innerHTML = `<div class="st-head">${headHtml('Kết quả kiến thức')}</div>
    <div class="fb-banner ${ok ? 'good' : mid ? 'mid' : 'bad'}"><b>${ok ? 'Đúng!' : mid ? `${Math.round(r.ratio * 100)}%` : 'Chưa đúng'}</b><span>${esc(r.message || '')}</span><em>+${r.points} điểm kiến thức</em></div>
    <div class="kq panel mu-panel"><div class="rich kprompt small">${rich(t.prompt)}</div><div class="ans-line">${icon('check')} Đáp án: <span class="rich">${rich(t.answerText || '', { inline: true })}</span></div>
      ${t.explanation ? `<div class="rv-exp">${icon('book')} <span class="rich">${rich(t.explanation)}</span></div>` : ''}</div>
    ${solHtml}
    <div class="st-act"><button class="btn neon lg" id="kNext">${hasNext ? 'Câu tiếp theo' : 'Xong phòng này'}</button></div>`;
  renderMath(box);
  $('#kNext').onclick = () => { draft.fb = null; sfx.page(); renderStation(); };
}
// ----- bật đèn xem lại -----
function renderReveal(box) {
  const m = stn.mem; const rv = revealData;
  const orig = m.original || [];
  box.innerHTML = `<div class="st-head"><div class="st-top"><b>${icon('star')} Bật đèn – xem lại</b><small>${esc(stn.name)} · Phòng ${stn.round}/${stn.total}</small></div></div>
    <div class="rv-scores"><div class="mem"><b>${rv ? rv.mem.hits : m.result?.hits ?? 0}/${rv ? rv.mem.total : m.k}</b><small>hiện vật nhớ đúng</small></div><div class="know"><b>${stn.tasks.filter(t => t.result?.ratio >= 1).length}/${stn.tasks.length}</b><small>câu kiến thức đúng</small></div><div><b>${me?.score ?? 0}</b><small>tổng điểm</small></div></div>
    <h3 class="rv-h">Bảo tàng ban đầu của em</h3>
    <div class="${gridCls(orig.length)} reveal">${orig.map((it, i) => `<div class="slot ${isChangedSlot(m, i) ? 'hl' : ''}" style="--d:${i * 0.07}s">${exhibitHtml(it, { salt: stn.round, num: i + 1 })}</div>`).join('')}</div>
    <div class="rv-tasks">${stn.tasks.map((t, i) => `<div class="rv-t ${t.result?.ratio >= 1 ? 'ok' : t.result?.none ? 'none' : 'no'}"><b>${i + 1}</b><span class="rich">${rich(G.plain(t.prompt).slice(0, 110), { inline: true })}</span><i class="rich">${rich(t.answerText || '', { inline: true })}</i></div>`).join('')}</div>
    ${ph.leaderboard ? `<div class="mini-board">${ph.leaderboard.map(l => `<span>${l.rank}. ${esc(l.name)} <b>${l.score}</b></span>`).join('')}</div>` : ''}
    <p class="muted small center">Phòng tiếp theo sắp mở…</p>`;
  renderMath(box);
}
function isChangedSlot(m, i) { const s = m.slots[i]; return !!(s && (s.empty || s.box)) || !!(m.result?.solution?.changed || []).includes(i); }

// ================= Tình huống bất ngờ (chỉ hiệu ứng – bài làm của em không bao giờ mất) =================
function onNotice(n) {
  if (n.kind !== 'event') return;
  toast(n.text, 'ok');
  const b = document.body; const fx = { flicker: 'ev-flicker', statue: 'ev-statue', flip: 'ev-flip', boxes: 'ev-boxes', tease: 'ev-tease' }[n.key];
  ({ flicker: sfx.lightsOff, statue: sfx.move, flip: sfx.flip, boxes: sfx.box, tease: sfx.tease }[n.key] || sfx.magic)();
  if (n.key === 'statue' || n.key === 'tease') { const s = document.createElement('div'); s.className = 'ev-sprite ' + n.key; s.innerHTML = statueSvg(90, n.key === 'tease') + (n.key === 'tease' ? `<div class="ev-owl">${guideSvg(70, 'shock')}</div>` : ''); document.body.appendChild(s); setTimeout(() => s.remove(), 4200); }
  if (fx) { b.classList.add(fx); vibrate([30, 30, 30]); setTimeout(() => b.classList.remove(fx), n.key === 'flicker' ? 3200 : 2600); }
}

// ================= Bảo tàng thức tỉnh & kết quả =================
function showAwaken(p) {
  const d = finalData; const a = p.awaken || {};
  showOverlay(`<div class="awaken-card"><b class="aw-t">BẢO TÀNG THỨC TỈNH!</b><span>${esc(a.classTitle || '')}</span>
    <div class="aw-rates"><div><b>${a.memRate ?? 0}%</b><small>cả lớp nhớ đúng</small></div><div><b>${a.knowRate ?? 0}%</b><small>cả lớp hiểu bài</small></div></div>
    ${d ? `<div class="aw-me">${avatarSvg(d.avatar, 56, COLORS[d.color ?? 0])}<span>Em: <b>${d.memScore}</b> ghi nhớ · <b>${d.knowScore}</b> kiến thức</span></div>` : ''}</div>`, 'awaken');
  if (scene) scene.setPlayers([{ id: me?.id || 1, name: me?.name || '', avatar: me?.look.avatar, connected: true }]);
}
function showFinal() {
  const d = finalData; if (!d) return;
  showOverlay(`<div class="panel mu-panel center final-card"><div class="me-av">${avatarSvg(d.avatar, 100, COLORS[d.color ?? 0])}</div>
    <h2>${esc(d.name)}</h2>${d.titles.length ? `<div class="my-titles">${d.titles.map(t => `<span>${icon('trophy')} ${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="fin-scores"><div class="mem"><b>${d.memScore}</b><small>Điểm ghi nhớ · ${d.memAcc}%</small></div><div class="know"><b>${d.knowScore}</b><small>Điểm kiến thức · ${d.knowAcc}%</small></div></div>
    <div class="fin-total">Tổng điểm <b>${d.score}</b>${d.rank ? ` · hạng ${d.rank}/${d.players}` : ''}</div>
    <div class="fin-rounds">${(d.rounds || []).map(r => `<div><b>${esc(r.name)}</b><span>Nhớ ${r.memHit}/${r.memTotal}</span><span>Hiểu ${r.know}%</span></div>`).join('')}</div>
    <p class="muted">Danh hiệu của lớp: <b>${esc(d.classTitle)}</b> (${d.classRate}%)</p>
    ${practice ? '<button class="btn neon" onclick="location.reload()">Luyện lại</button>' : ''}</div>`, 'final');
}
function burst(kind, html) { const b = $('#burst'); b.className = 'burst ' + kind; b.innerHTML = html; void b.offsetWidth; b.classList.add('show'); clearTimeout(burst.t); burst.t = setTimeout(() => b.classList.add('hidden'), 2600); }
function showOverlay(html, cls = '') { const o = $('#ov'); o.className = 'overlay ' + cls; o.innerHTML = html; o.classList.remove('hidden'); o.scrollTop = 0; }
function hideOverlay() { $('#ov').classList.add('hidden'); }
function vibrate(ms) { try { if (!audioSettings.calm) navigator.vibrate?.(ms); } catch { /* bỏ qua */ } }
function openSettings() {
  const s = audioSettings; $('#sheet').classList.remove('hidden');
  $('#sheetBody').innerHTML = `<h2>Cài đặt</h2>
    <label class="f">Âm lượng nhạc nền</label><input type="range" min="0" max="1" step="0.05" value="${s.music}" id="stMusic">
    <label class="f">Âm lượng hiệu ứng</label><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" id="stSfx">
    <label class="tog"><input type="checkbox" id="stCalm" ${s.calm ? 'checked' : ''}> Giảm hiệu ứng nhấp nháy và rung</label>`;
  $('#stMusic').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
  $('#stSfx').oninput = (e) => { ensureAudio(); setVolume('sfx', +e.target.value); sfx.select(); };
  $('#stCalm').onchange = (e) => { setCalm(e.target.checked); document.body.classList.toggle('calm', e.target.checked); };
}
document.body.classList.toggle('calm', !!audioSettings.calm);
void speak;
