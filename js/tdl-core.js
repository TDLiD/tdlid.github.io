/* ═══════════════════════════════════════════════════════════════════
   TDLiD — tdl-core.js  (공통 런타임 · 모든 공개 페이지가 공유, 브라우저 캐시됨)
   ───────────────────────────────────────────────────────────────────
   이 파일 하나가 예전에 페이지마다 복사돼 있던 코드를 대신합니다.
     · Firebase: 필요할 때만 로드(app + database, auth 제외) → 첫 화면을 막지 않음
     · DB 사용 후 10초간 쓰지 않으면 자동 연결 해제(goOffline)
       → 방문자가 페이지를 열어둬도 Realtime DB 동시접속(Spark 요금제 100개)을 점유하지 않음
     · WhatsApp 번호: 세션당 1회만 조회(30분 캐시) 후 모든 링크에 반영
     · 헤더/푸터/BGM 컴포넌트: 병렬 로드 + 세션 캐시 + 스크립트 실행을 한 곳에서 처리
     · 방문 기록: 브라우저가 한가할 때 실행, 위치 조회(ipapi)는 24시간 캐시, 봇은 제외
   컴포넌트(components/*.html)를 수정했다면 아래 VER 값을 바꿔야
   이미 사이트를 보고 있던 방문자에게도 즉시 반영됩니다.
═══════════════════════════════════════════════════════════════════ */
(function (w, d) {
    'use strict';
    if (w.TDL) return;

    // 사이트 버전 — components/*.html 또는 이 파일을 고칠 때 올려 주세요 (헤더·푸터 캐시도 이 값으로 갱신됨)
    const VER = '2026.12.23.3';
    const REPO = 'TDLiD/tdlid.github.io';      // 푸터에 표시할 GitHub 저장소 (배포된 최신 커밋 정보)
    const PAGE = location.pathname.split('/').pop() || 'index.html';
    const MOBILE = /_m\.html$/.test(PAGE);
    const FB_BASE = 'https://www.gstatic.com/firebasejs/9.17.1/';
    const CONFIG = {
        apiKey: "AIzaSyDwF8_Q9S1-naaAgyfMWhFYJ2u_be3wsBs",
        authDomain: "tdlid-107669.firebaseapp.com",
        databaseURL: "https://tdlid-107669-default-rtdb.firebaseio.com",
        projectId: "tdlid-107669",
        storageBucket: "tdlid-107669.firebasestorage.app",
        messagingSenderId: "604782345004",
        appId: "1:604782345004:web:029aeaa81f4d11c2254a89"
    };
    const idle = w.requestIdleCallback ? (f, t) => w.requestIdleCallback(f, { timeout: t || 3000 }) : (f) => setTimeout(f, 1200);

    /* ── small storage helpers (never throw: private mode / quota) ── */
    const store = {
        get(area, k, maxAge) { try { const o = JSON.parse(w[area].getItem(k)); if (o && (!maxAge || Date.now() - o.t < maxAge)) return o.v; } catch (e) { } return null; },
        set(area, k, v) { try { w[area].setItem(k, JSON.stringify({ t: Date.now(), v })); } catch (e) { } }
    };

    /* ── script loader (each URL loaded once) ── */
    const loaded = {};
    function loadScript(src) {
        if (!loaded[src]) loaded[src] = new Promise((res, rej) => {
            const s = d.createElement('script'); s.src = src; s.async = false;
            s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('Script load failed: ' + src)); };
            d.head.appendChild(s);
        });
        return loaded[src];
    }

    /* ── Firebase Realtime DB: lazy + auto-disconnect ── */
    let dbP = null, idleT = null, busy = 0;
    function db() {
        if (!dbP) {
            dbP = loadScript(FB_BASE + 'firebase-app-compat.js')
                .then(() => loadScript(FB_BASE + 'firebase-database-compat.js'))
                .then(() => { if (!firebase.apps.length) firebase.initializeApp(CONFIG); return firebase.database(); });
            dbP.catch(() => { dbP = null; });          // 실패하면 다음 호출 때 다시 시도
        }
        return dbP;
    }
    function use(fn) {
        busy++; clearTimeout(idleT);
        return db().then(x => { x.goOnline(); return fn(x); }).finally(() => {
            if (--busy === 0) idleT = setTimeout(() => { try { firebase.database().goOffline(); } catch (e) { } }, 10000);
        });
    }
    const read = (path, last) => use(x => (last ? x.ref(path).limitToLast(last) : x.ref(path)).once('value'));
    const push = (path, value) => use(x => x.ref(path).push(value));
    // 조건 조회 예: TDL.query('notices', r => r.orderByChild('category').equalTo('news'))
    //  → 필요한 항목만 내려받음 (DB 규칙에 ".indexOn": ["category"] 가 있어야 서버에서 걸러짐)
    const query = (path, build) => use(x => build(x.ref(path)).once('value'));

    /* ── WhatsApp number (admin → siteSettings/whatsapp): 브라우저당 1시간에 1회만 조회
          → 회사소개·제품 같은 정적 페이지는 두 번째 방문부터 Firebase SDK 자체를 내려받지 않음 ── */
    let waP = null;
    function whatsapp() {
        if (waP) return waP;
        const c = store.get('localStorage', 'tdl:wa', 3600e3);
        if (c !== null) return (waP = Promise.resolve(c));
        return (waP = read('siteSettings/whatsapp')
            .then(s => { const n = String(s.val() || '').replace(/\D/g, ''); store.set('localStorage', 'tdl:wa', n); return n; })
            .catch(() => { waP = null; return ''; }));
    }
    function applyWhatsApp(root) {
        return whatsapp().then(n => {
            if (!n) return n;
            const url = 'https://wa.me/' + n;
            (root || d).querySelectorAll('a[href*="wa.me/"]').forEach(a => { a.href = url; });
            (root || d).querySelectorAll('[onclick*="wa.me/"]').forEach(el => el.setAttribute('onclick', "window.open('" + url + "','_blank')"));
            return n;
        });
    }

    /* ── Components: header / footer / bgm ── */
    const COMPS = MOBILE
        ? [['header_m', 'header-placeholder'], ['footer_m', 'footer-placeholder']]
        : [['header', 'header-placeholder'], ['footer', 'footer-placeholder'], ['bgm', 'bgm-placeholder']];
    function fetchComp(name) {
        const k = 'tdl:c:' + VER + ':' + name;
        try { const h = sessionStorage.getItem(k); if (h) return Promise.resolve(h); } catch (e) { }
        return fetch('components/' + name + '.html').then(r => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.text(); })
            .then(h => { try { sessionStorage.setItem(k, h); } catch (e) { } return h; });
    }
    function inject(el, html) {
        el.innerHTML = html;
        el.querySelectorAll('script').forEach(old => {               // innerHTML 로 넣은 <script> 는 실행되지 않으므로 새로 만들어 실행
            const s = d.createElement('script');
            if (old.src) s.src = old.src; else s.text = old.text;
            old.replaceWith(s);
        });
    }
    let layoutP = null;
    function layout(opts) {
        if (layoutP) return layoutP;
        const skip = (opts && opts.skip) || [];
        layoutP = Promise.all(COMPS.filter(c => !skip.includes(c[0])).map(([name, id]) =>
            fetchComp(name).then(h => [id, h]).catch(e => { console.warn('[TDL] component', e.message); return null; })
        )).then(list => {
            list.forEach(it => {
                if (!it) return;
                let el = d.getElementById(it[0]);
                if (!el) { el = d.createElement('div'); el.id = it[0]; d.body.appendChild(el); }
                inject(el, it[1]);
            });
            idle(() => applyWhatsApp(), 4000);
            d.dispatchEvent(new Event('tdl:layout'));
        });
        return layoutP;
    }

    /* ── Visit log (index pages): idle-time, geo cached 24 h, bots skipped ── */
    const osOf = ua => /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'macOS' : 'Unknown';
    const browserOf = ua => /Edg/.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : 'Others';
    function sid() { try { let s = sessionStorage.getItem('session_id'); if (!s) { s = 's_' + Math.random().toString(36).slice(2, 11); sessionStorage.setItem('session_id', s); } return s; } catch (e) { return 's_none'; } }
    async function geo() {
        const c = store.get('localStorage', 'tdl:geo', 864e5);
        if (c) return c;
        let g = { ip: '0.0.0.0', country: 'Unknown', city: 'Unknown' }, ok = false;
        if (!/^(localhost|127\.|\[::1\])/.test(location.hostname)) {
            try {
                const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 3000);
                const j = await (await fetch('https://ipapi.co/json/', { signal: ctl.signal })).json(); clearTimeout(to);
                if (j && j.ip) { g = { ip: j.ip, country: j.country_name, city: j.city }; ok = true; }
            } catch (e) { }
        }
        if (ok) store.set('localStorage', 'tdl:geo', g);       // 실패한 결과는 저장하지 않음 → 다음 방문 때 다시 시도
        return g;
    }
    function logVisit() {
        const ua = navigator.userAgent;
        if (navigator.webdriver || /bot|crawl|spider|slurp|lighthouse|headless/i.test(ua)) return;
        idle(async () => {
            try {
                const g = await geo(), now = new Date();
                await push('visits', {
                    timestamp: now.getTime(), timeStr: now.toLocaleString(), page: PAGE,
                    ip: g.ip, country: g.country, city: g.city,
                    device: /iPhone|iPad|iPod|Android/i.test(ua) ? 'Mobile' : 'PC',
                    os: osOf(ua), browser: browserOf(ua), sid: sid(), referrer: d.referrer || 'Direct'
                });
            } catch (e) { console.warn('[TDL] visit log skipped:', e && e.message); }
        }, 5000);
    }

    /* ── Version / build info (footer) ──
       GitHub API 로 main 브랜치 최신 커밋(= 지금 배포된 버전)을 조회, 30분 캐시.
       비로그인 API 한도(IP당 시간당 60회) 때문에 캐시 필수. 실패하면 사이트 버전만 표시 */
    function build() {
        const c = store.get('localStorage', 'tdl:build', 30 * 60e3);
        if (c) return Promise.resolve(c);
        return fetch('https://api.github.com/repos/' + REPO + '/commits/main', { headers: { Accept: 'application/vnd.github+json' } })
            .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then(j => {
                const b = { sha: j.sha.slice(0, 7), date: j.commit.committer.date, msg: (j.commit.message || '').split('\n')[0], url: j.html_url };
                store.set('localStorage', 'tdl:build', b); return b;
            }).catch(() => null);
    }
    function showVersion(el) {
        if (!el) return;
        const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
        el.textContent = 'v' + VER;
        el.title = 'Site version ' + VER;
        idle(() => build().then(b => {
            if (!b) return;
            const d = new Date(b.date), pad = n => String(n).padStart(2, '0');
            const when = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
            el.innerHTML = 'v' + esc(VER) + ' · <a href="' + esc(b.url) + '" target="_blank" rel="noopener">build ' + esc(b.sha) + '</a> · ' + esc(when);
            el.title = 'Deployed commit ' + b.sha + ' (' + when + ')\n' + b.msg;
        }), 4000);
    }

    w.TDL = { VER, PAGE, MOBILE, idle, store, loadScript, db, use, read, push, query, whatsapp, applyWhatsApp, layout, logVisit, build, showVersion };
})(window, document);
