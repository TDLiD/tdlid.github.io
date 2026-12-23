/* ═══════════════════════════════════════════════════════════════════
   Daily Indonesia EV news → Firebase notices (GitHub Actions: daily_news.yml)
   개선 사항
   · 중복 방지: 기사 URL 해시를 키로 사용 → 같은 기사가 매일 다시 쌓이지 않음
     (예전: 매 실행마다 news_<timestamp> 새 키로 3건 추가 → 같은 기사 반복 누적)
   · 자동 수집 뉴스는 최신 MAX_AUTO 건만 유지 → notices 크기가 무한히 커지지 않음
     (관리자가 직접 쓴 글은 content 가 HTML 이라 삭제 대상이 아님)
═══════════════════════════════════════════════════════════════════ */
const admin = require('firebase-admin');
const axios = require('axios');
const crypto = require('crypto');

const MAX_AUTO = 60;          // 자동 수집 뉴스 보관 개수
const PER_RUN = 3;            // 1회 실행 시 추가할 최대 건수

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    databaseURL: "https://tdlid-107669-default-rtdb.firebaseio.com"
});
const db = admin.database();

const isAuto = n => n && n.category === 'news' && typeof n.content === 'string' && /^https?:\/\//.test(n.content.trim());

async function fetchNews() {
    const keywords = [
        '"electric motorcycle" Indonesia',
        '"EV battery" Indonesia',
        '"motor listrik" Indonesia',
        'Gesits OR "Alva One"',
        '"battery factory" Indonesia'
    ];
    const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(keywords.join(' OR '))}&sortBy=publishedAt&language=en&pageSize=20&apiKey=${process.env.NEWS_API_KEY}`;
    const { data } = await axios.get(url, { timeout: 20000 });
    const articles = (data.articles || []).filter(a => a && a.url && a.title && a.title !== '[Removed]');
    if (!articles.length) { console.log('No new articles.'); return; }

    // 1) 추가 — 이미 있는 기사(URL 동일)는 건너뜀
    let added = 0;
    for (const a of articles) {
        if (added >= PER_RUN) break;
        const key = 'news_' + crypto.createHash('sha1').update(a.url).digest('hex').slice(0, 16);
        const ref = db.ref(`notices/${key}`);
        if ((await ref.once('value')).exists()) continue;
        const ts = a.publishedAt ? Date.parse(a.publishedAt) || Date.now() : Date.now();
        await ref.set({ category: 'news', content: a.url, title: a.title, date: new Date(ts).toISOString().split('T')[0], timestamp: ts });
        added++;
        console.log('Added:', a.title);
    }

    // 2) 정리 — 자동 수집 뉴스는 최신 MAX_AUTO 건만 남김
    const snap = await db.ref('notices').orderByChild('category').equalTo('news').once('value');
    const auto = [];
    snap.forEach(ch => { const v = ch.val(); if (isAuto(v)) auto.push({ key: ch.key, ts: v.timestamp || 0, url: v.content.trim() }); });
    auto.sort((x, y) => y.ts - x.ts);
    const seen = new Set(), remove = {};
    auto.forEach((n, i) => {                     // 오래된 것 + 같은 URL 중복(예전 방식으로 쌓인 것) 삭제
        if (i >= MAX_AUTO || seen.has(n.url)) remove[n.key] = null;
        seen.add(n.url);
    });
    const cnt = Object.keys(remove).length;
    if (cnt) { await db.ref('notices').update(remove); console.log(`Pruned ${cnt} old/duplicate auto-news.`); }
    console.log(`Done. added=${added}, kept=${Math.min(auto.length - cnt, MAX_AUTO)}`);
}

fetchNews().then(() => process.exit(0)).catch(err => { console.error('Update failed:', err.message || err); process.exit(1); });
