// 관리자 로그인 확인 Netlify Function
// POST + 헤더 x-admin-password : 넷리파이 환경변수 ADMIN_PASSWORD 와 일치하면 200, 아니면 401
// 환경변수가 아직 설정되지 않았으면 503 (관리자 기능을 안전하게 잠가 둠)

const crypto = require('crypto');

function isAdmin(event) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  let given = (event.headers && event.headers['x-admin-password']) || '';
  try { given = decodeURIComponent(given); } catch (e) { /* 그대로 사용 */ }
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }
  if (!process.env.ADMIN_PASSWORD) {
    return { statusCode: 503, body: JSON.stringify({ error: 'ADMIN_PASSWORD 환경변수가 설정되지 않았습니다.' }) };
  }
  if (isAdmin(event)) {
    return { statusCode: 200, body: JSON.stringify({ ok: true }) };
  }
  // 비밀번호를 연속으로 시도하는 것을 늦추기 위해 실패 시 잠깐 대기
  await new Promise(resolve => setTimeout(resolve, 800));
  return { statusCode: 401, body: JSON.stringify({ error: '비밀번호가 올바르지 않습니다.' }) };
};
