# TDLiD 홈페이지 — 구조 개선 안내 (2026-12-23)

## 1. 새 구조 한눈에 보기

```
페이지(*.html, *_m.html)
 ├─ <script src="js/tdl-core.js" defer>   ← 공통 기능 전부 (브라우저가 한 번 받으면 캐시)
 ├─ #header-placeholder  ← components/header(_m).html
 ├─ #footer-placeholder  ← components/footer(_m).html   (모바일 BGM 포함)
 └─ #bgm-placeholder     ← components/bgm.html (PC, 없으면 자동 생성)
```

| 기능 | 예전 | 지금 |
|---|---|---|
| Firebase | 모든 PC 페이지가 `<head>`에서 app+auth+database 3개를 동기 로드 (첫 화면 차단) | 필요할 때만 app+database 로드, auth 제외 |
| DB 연결 | 공지/뉴스/팝업을 `.on()` 실시간 구독 → 방문자가 페이지를 열어두는 동안 연결 유지 | 1회 조회 후 10초간 안 쓰면 `goOffline()` |
| WhatsApp 번호 | 페이지마다 조회 (일부 모바일 페이지는 Firebase가 없어 항상 실패) | 브라우저당 1시간에 1번 조회, 모든 `wa.me` 링크에 자동 반영 |
| 헤더/푸터 | 페이지마다 다른 로더 코드 14벌 (스크립트 실행 여부도 제각각) | `TDL.layout()` 하나, 병렬 로드 + 세션 캐시 |
| Tailwind CDN | 전 페이지 로드 (약 125KB + 실행 중 CSS 생성) | 제거 (e-egg 페이지만 유지) |
| 방문 기록 | 페이지 열자마자 ipapi 호출 | 한가할 때 실행, 위치는 24시간 캐시, 봇 제외 |

## 2. 꼭 기억할 규칙

1. **components/*.html 을 고치면 `js/tdl-core.js` 맨 위 `VER` 값을 바꾸세요** (예: `'2026.12.23.2'` → `'2027.01.05.1'`).
   이 값은 푸터 맨 아래에 `v2026.12.23.2 · build a1b2c3d · 2026-12-23 10:40` 형태로 표시됩니다.
   `build` 뒤 7자리는 GitHub 에 마지막으로 올린 커밋(자동), 누르면 해당 커밋 페이지가 열립니다.
   헤더/푸터는 세션 동안 브라우저에 저장되므로, 바꾸지 않으면 이미 접속 중인 방문자는 이전 헤더를 봅니다.
2. 새 페이지를 만들 때는 기존 페이지처럼 `js/tdl-core.js` 를 넣고 `TDL.layout()` 을 호출하면 헤더·푸터·메뉴·WhatsApp 이 모두 붙습니다.
3. DB 사용은 `TDL.read(경로)`, `TDL.query(경로, r => r.orderByChild(...).equalTo(...))`, `TDL.push(경로, 값)` 를 쓰세요.
   직접 `firebase.database()` 를 부르면 자동 연결 해제가 적용되지 않습니다.

## 3. 배포 순서

1. 기존 폴더를 통째로 백업 (예: `TEI_homepage_hybrid_v4_20261223`).
2. 이 패키지의 파일을 같은 경로에 덮어쓰기 (새 이미지·`js/` 폴더 포함).
3. **Firebase 콘솔 → Realtime Database → 규칙** 에 `firebase-rules.json` 내용을 붙여넣고 게시.
   (`.indexOn` 이 없으면 뉴스/공지 조회가 서버에서 걸러지지 않고 경고가 뜸)
4. `cleanup-archive.ps1` 을 실행해 목록 확인 → `$DryRun = $false` 로 바꿔 실제 이동 (삭제 아님, 저장소 밖으로 이동).
5. `git add -A` → `git commit` → `git push`.
6. 배포 후 확인: 메인(PC/모바일) · 메뉴 열기 · 🛡️ → 관리자 로그인 · 문의 접수 → 관리자 Inquiries · 음악 버튼.

## 4. 이후에 하면 좋은 것 (이번에 하지 않음)

- 이미 GitHub 에 올라간 DB 백업 JSON 은 커밋 기록에 남아 있음 → 노출됐다고 보고 관리자 비밀번호 변경, 필요 시 기록 정리(`git filter-repo`).
- technology/solutions 페이지 제품 사진(장당 300~550KB)을 썸네일 + 원본 2단계로 나누면 해당 페이지가 추가로 약 2MB 가벼워짐.
- 방문 기록(`visits`)이 계속 쌓이므로 1년 이상 지난 기록은 주기적으로 정리 권장.
