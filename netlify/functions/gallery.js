// 사진첩(갤러리) Netlify Function — 모든 방문자에게 공통으로 보이도록 서버(Netlify Blobs)에 저장
// GET  : 등록된 전체 사진 목록 반환 (최신순)
// POST : body.action === 'save'   -> 사진 추가/수정
//        body.action === 'delete' -> 사진 삭제
//
// 관리자 전용 부분(POST)은 요청 헤더의 관리자 비밀번호를 서버에서 확인합니다(환경변수 ADMIN_PASSWORD).

const { getStore } = require('@netlify/blobs');

const crypto = require('crypto');

// 관리자 인증: 요청 헤더 x-admin-password 가 넷리파이 환경변수 ADMIN_PASSWORD 와 같을 때만 통과.
// 환경변수가 없으면 모든 요청을 거절합니다(안전하게 막는 쪽으로 동작).
function isAdmin(event) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  let given = (event.headers && event.headers['x-admin-password']) || '';
  try { given = decodeURIComponent(given); } catch (e) { /* 그대로 사용 */ }
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const UNAUTHORIZED = { statusCode: 401, body: JSON.stringify({ error: '관리자 인증이 필요합니다.' }) };


function getGalleryStore() {
  return getStore({
    name: 'gallery',
    siteID: process.env.NETLIFY_SITE_ID || '420d83b5-e8a4-41aa-b2ea-39ec9de81169',
    token: process.env.NETLIFY_AUTH_TOKEN,
  });
}

exports.handler = async (event) => {
  const store = getGalleryStore();

  if (event.httpMethod === 'GET') {
    try {
      const { blobs } = await store.list();
      const items = [];
      for (const b of blobs) {
        const data = await store.get(b.key, { type: 'json' });
        if (data) items.push(data);
      }
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return { statusCode: 200, body: JSON.stringify({ items }) };
    } catch (err) {
      console.error('gallery GET error:', err);
      return { statusCode: 500, body: JSON.stringify({ error: '사진첩을 불러오지 못했습니다.' }) };
    }
  }

  if (event.httpMethod === 'POST') {
    if (!isAdmin(event)) return UNAUTHORIZED;
    try {
      const payload = JSON.parse(event.body || '{}');

      if (payload.action === 'delete') {
        const { id } = payload;
        if (!id) return { statusCode: 400, body: JSON.stringify({ error: '잘못된 요청입니다.' }) };
        await store.delete(String(id));
        return { statusCode: 200, body: JSON.stringify({ ok: true }) };
      }

      // 기본 동작: 저장(추가 또는 수정)
      const { id, title, category, desc, image } = payload;
      if (!title) {
        return { statusCode: 400, body: JSON.stringify({ error: '사진 제목이 필요합니다.' }) };
      }
      const itemId = id ? String(id) : String(Date.now());
      const existing = id ? await store.get(itemId, { type: 'json' }) : null;
      const data = {
        id: itemId,
        title,
        category: category || '농장',
        desc: desc || '',
        image: image || existing?.image || '',
        createdAt: existing?.createdAt || Date.now(),
      };
      await store.setJSON(itemId, data);
      return { statusCode: 200, body: JSON.stringify({ ok: true, id: itemId }) };
    } catch (err) {
      console.error('gallery POST error:', err);
      return { statusCode: 500, body: JSON.stringify({ error: '저장에 실패했습니다.' }) };
    }
  }

  return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
};
