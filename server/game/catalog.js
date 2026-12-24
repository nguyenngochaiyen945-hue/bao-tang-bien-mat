// Danh mục trò chơi: nhân vật tham quan và thiết lập mặc định của phòng
'use strict';
const G = require('../../public/js/shared/gallery.mjs');

const LOOKS = {
  avatars: Object.fromEntries(Object.entries(G.AVATARS).map(([k, v]) => [k, v.name])),
  colors: ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'],
};
function sanitizeLook(l) {
  l = l && typeof l === 'object' ? l : {};
  const idx = (v, n, d) => { v = Math.floor(+v); return Number.isFinite(v) ? Math.max(0, Math.min(n - 1, v)) : d; };
  return { avatar: Object.prototype.hasOwnProperty.call(G.AVATARS, l.avatar) ? l.avatar : 'khao', color: idx(l.color, LOOKS.colors.length, 0) };
}

const DEFAULT_SETTINGS = {
  minutes: 6,                // thời lượng dự kiến
  rounds: 3,                 // số phòng trưng bày (vòng): mỗi vòng mở cửa 4 s → quan sát → tắt đèn 4 s → khôi phục → xem lại 10 s
  observeSec: 12,            // thời gian quan sát mỗi phòng
  answerSec: 45,             // thời gian làm nhiệm vụ (ghi nhớ + kiến thức) mỗi phòng
  perRound: 2,               // số câu hỏi (nhóm hiện vật) mỗi phòng
  exhibits: 6,               // số bệ trưng bày mỗi phòng (4–8)
  difficulty: 'normal',      // easy / normal / hard: số hiện vật biến mất / thay đổi / hóa hộp
  levels: [],                // giới hạn mức độ (rỗng = mọi mức độ)
  events: true,              // tình huống bất ngờ (chỉ giải trí)
  className: '',
  voice: true,               // hướng dẫn viên nói bằng giọng tiếng Việt trên màn chiếu
  showLeaderboard: true,
  requireStudentCode: false,
};

module.exports = { LOOKS, sanitizeLook, DEFAULT_SETTINGS };
