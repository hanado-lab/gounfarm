// 품종별 별점(당도·단맛·신맛) Netlify Function — 전체 방문자에게 공통 적용
// GET  : 현재 별점 반환 (저장된 값이 없으면 기본값)
// POST : 관리자 전용. body { ratings: { 품종: { brix, sweet, sour } } } — 각 값은 1~5 정수

const { getStore } = require('@netlify/blobs');
const crypto = require('crypto');

function getSettingsStore() {
  return getStore({
    name: 'site-settings',
    siteID: process.env.NETLIFY_SITE_ID || '420d83b5-e8a4-41aa-b2ea-39ec9de81169',
    token: process.env.NETLIFY_AUTH_TOKEN,
  });
}

// 관리자 인증: 요청 헤더 x-admin-password 가 환경변수 ADMIN_PASSWORD 와 같을 때만 통과
function isAdmin(event) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  let given = (event.headers && event.headers['x-admin-password']) || '';
  try { given = decodeURIComponent(given); } catch (e) { /* 그대로 사용 */ }
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const RATINGS_KEY = 'variety-ratings';
const PRODUCT_KEYS = ['nogji', 'hwanggeum', 'redhyang', 'hallabong'];
const METRICS = ['brix', 'sweet', 'sour']; // 당도, 단맛, 신맛

function defaultRatings() {
  return {
    nogji:     { brix: 3, sweet: 3, sour: 4 },
    hwanggeum: { brix: 4, sweet: 4, sour: 3 },
    redhyang:  { brix: 5, sweet: 4, sour: 2 },
    hallabong: { brix: 4, sweet: 5, sour: 2 },
  };
}

function isStar(v) {
  return Number.isInteger(v) && v >= 1 && v <= 5;
}

// 저장된 값에 빠지거나 잘못된 항목이 있으면 기본값으로 채워서 항상 완전한 형태로 반환
function merge(stored) {
  const d = defaultRatings();
  if (!stored || typeof stored !== 'object') return d;
  PRODUCT_KEYS.forEach(k => {
    METRICS.forEach(m => {
      const v = stored[k] && stored[k][m];
      if (isStar(v)) d[k][m] = v;
    });
  });
  return d;
}

exports.handler = async (event) => {
  const store = getSettingsStore();

  if (event.httpMethod === 'GET') {
    let stored = null;
    try { stored = await store.get(RATINGS_KEY, { type: 'json' }); } catch (err) { stored = null; }
    return { statusCode: 200, body: JSON.stringify({ ratings: merge(stored) }) };
  }

  if (event.httpMethod === 'POST') {
    if (!isAdmin(event)) {
      return { statusCode: 401, body: JSON.stringify({ error: '관리자 인증이 필요합니다.' }) };
    }
    try {
      const { ratings } = JSON.parse(event.body || '{}');
      if (!ratings || typeof ratings !== 'object') {
        return { statusCode: 400, body: JSON.stringify({ error: '잘못된 별점 데이터입니다.' }) };
      }
      const clean = {};
      for (const k of PRODUCT_KEYS) {
        clean[k] = {};
        for (const m of METRICS) {
          const v = ratings[k] && ratings[k][m];
          if (!isStar(v)) {
            return { statusCode: 400, body: JSON.stringify({ error: '별점은 1~5점 사이의 정수만 입력할 수 있습니다.' }) };
          }
          clean[k][m] = v;
        }
      }
      await store.setJSON(RATINGS_KEY, clean);
      return { statusCode: 200, body: JSON.stringify({ ok: true, ratings: clean }) };
    } catch (err) {
      console.error('ratings POST error:', err);
      return { statusCode: 500, body: JSON.stringify({ error: '저장에 실패했습니다.' }) };
    }
  }

  return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
};
