// 사이트 정보 Netlify Function — 문의 전화·입금 계좌·구매안내(발송/배송비/FAQ)·주문 알림 문자 번호
// GET  : 공개 정보 반환 { info }. 관리자 헤더가 맞으면 비공개 정보(notifyPhones)도 함께 반환
// POST : 관리자 전용. body { info, notifyPhones } 를 검증 후 저장

const { getStore } = require('@netlify/blobs');
const crypto = require('crypto');

function getSettingsStore() {
  return getStore({
    name: 'site-settings',
    siteID: process.env.NETLIFY_SITE_ID || '420d83b5-e8a4-41aa-b2ea-39ec9de81169',
    token: process.env.NETLIFY_AUTH_TOKEN,
  });
}

function isAdmin(event) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  let given = (event.headers && event.headers['x-admin-password']) || '';
  try { given = decodeURIComponent(given); } catch (e) { /* 그대로 사용 */ }
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const INFO_KEY = 'site-info';

function defaultInfo() {
  return {
    phone: '010-9880-2835',
    bank: '농협',
    account: '977-02-064447',
    holder: '김상자',
    orderInfo: {
      shipping: '오후 2시 이전 주문 시 당일 선과 · 익일 발송',
      fee: '(무료)',
    },
    faqs: [
      { q: '당도가 표기와 다르면 어떻게 하나요?', a: '수령 후 사진과 함께 전화(010-9880-2835)로 알려주시면 확인 후 재발송 또는 안내해 드립니다.' },
      { q: '가정용(못난이) 감귤은 뭐가 다른가요?', a: '맛은 선물용과 같지만 크기가 고르지 않거나 점이 있는 상품입니다. 알뜰하게 드시기 좋습니다.' },
    ],
    notifyPhones: [], // 비공개. 비어 있으면 솔라피 발신번호(SOLAPI_SENDER)로 발송
  };
}

async function readStored(store) {
  try {
    return await store.get(INFO_KEY, { type: 'json' });
  } catch (err) {
    return null;
  }
}

function merge(stored) {
  const d = defaultInfo();
  if (!stored || typeof stored !== 'object') return d;
  return {
    phone: stored.phone || d.phone,
    bank: stored.bank || d.bank,
    account: stored.account || d.account,
    holder: stored.holder || d.holder,
    orderInfo: { ...d.orderInfo, ...(stored.orderInfo || {}) },
    faqs: Array.isArray(stored.faqs) ? stored.faqs : d.faqs,
    notifyPhones: Array.isArray(stored.notifyPhones) ? stored.notifyPhones : [],
  };
}

function publicPart(info) {
  const { notifyPhones, ...rest } = info;
  return rest;
}

function clip(v, n) {
  return String(v == null ? '' : v).trim().slice(0, n);
}

// 입력값 검증 + 정리. 문제가 있으면 { error } 반환
function sanitize(body) {
  const input = (body && body.info) || {};
  const phone = clip(input.phone, 30);
  const bank = clip(input.bank, 20);
  const account = clip(input.account, 40);
  const holder = clip(input.holder, 20);
  const shipping = clip((input.orderInfo || {}).shipping, 120);
  const fee = clip((input.orderInfo || {}).fee, 120);

  const missing = [];
  if (!phone) missing.push('문의 전화번호');
  if (!bank) missing.push('은행');
  if (!account) missing.push('계좌번호');
  if (!holder) missing.push('예금주');
  if (!shipping) missing.push('발송 안내');
  if (!fee) missing.push('배송비 안내');
  if (missing.length) return { error: `${missing.join(', ')}을(를) 입력해 주세요.` };

  const faqs = (Array.isArray(input.faqs) ? input.faqs : [])
    .slice(0, 20)
    .map(f => ({ q: clip(f && f.q, 100), a: clip(f && f.a, 1000) }))
    .filter(f => f.q && f.a);

  const rawPhones = Array.isArray(body.notifyPhones) ? body.notifyPhones : [];
  const notifyPhones = [];
  for (const raw of rawPhones.slice(0, 10)) {
    if (notifyPhones.length >= 3) break; // 중복을 제거한 뒤 최대 3개까지
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) continue;
    if (!/^01\d{8,9}$/.test(digits)) {
      return { error: `문자 받을 번호 형식이 올바르지 않습니다: ${String(raw).slice(0, 20)}` };
    }
    if (!notifyPhones.includes(digits)) notifyPhones.push(digits);
  }

  return {
    value: { phone, bank, account, holder, orderInfo: { shipping, fee }, faqs, notifyPhones },
  };
}

exports.handler = async (event) => {
  const store = getSettingsStore();

  if (event.httpMethod === 'GET') {
    const info = merge(await readStored(store));
    const result = { info: publicPart(info) };
    if (isAdmin(event)) result.notifyPhones = info.notifyPhones;
    return { statusCode: 200, body: JSON.stringify(result) };
  }

  if (event.httpMethod === 'POST') {
    if (!isAdmin(event)) {
      return { statusCode: 401, body: JSON.stringify({ error: '관리자 인증이 필요합니다.' }) };
    }
    try {
      const body = JSON.parse(event.body || '{}');
      const result = sanitize(body);
      if (result.error) {
        return { statusCode: 400, body: JSON.stringify({ error: result.error }) };
      }
      await store.setJSON(INFO_KEY, { ...result.value, updatedAt: Date.now() });
      return {
        statusCode: 200,
        body: JSON.stringify({ ok: true, info: publicPart(result.value), notifyPhones: result.value.notifyPhones }),
      };
    } catch (err) {
      console.error('site-info POST error:', err);
      return { statusCode: 500, body: JSON.stringify({ error: '저장에 실패했습니다.' }) };
    }
  }

  return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
};
