# 카드뉴스 메이커

AI로 인스타그램 카드뉴스를 만들고, 영상 편집기에서 다듬어 PNG 묶음이나 MP4/WebM으로 내보내는 웹앱입니다.

**서비스:** https://cuepoint.cc (예전 주소 `grooveplay.net/cardnews`는 여기로 301 리다이렉트)

[OpenCut classic](https://github.com/opencut-app/opencut-classic)(MIT, 보관된 저장소)을 포크해서 카드뉴스 기능을 더했습니다. 편집, 렌더링, 인코딩은 모두 브라우저에서 돌아가고, 프로젝트는 브라우저(IndexedDB/OPFS)에 저장됩니다. 서버는 AI API 호출만 중계합니다.

## 카드뉴스 기능 (`apps/web/src/cardnews/`)

**카드 화면** (`/cards/[id]`, 프로젝트 목록의 "카드뉴스 만들기"): 슬라이드 썸네일, 큰 미리보기, 카드 편집, PNG·ZIP 바로 저장. "영상으로 편집"을 누르면 편집기로 넘어가며 카드를 타임라인에 배치(이미 있으면 교체)합니다. 미리보기는 OpenCut 렌더러로 그려서 영상 편집기 결과와 같습니다.

덱(슬라이드·스타일·배경 이미지·캡션)은 프로젝트별로 IndexedDB `cardnews`에 저장되고, 프로젝트를 지우거나 복제하면 함께 지워지거나 복사됩니다.

편집기 왼쪽 첫 탭 **카드뉴스**:

- **AI 생성**: 주제·장수·톤 → Claude가 제목/본문/해시태그/캡션 작성, 선택하면 Gemini가 배경 이미지 생성
- **슬라이드 편집**: 순서, 배경/글자 색, 배경 이미지 업로드·재생성
- **타임라인에 배치**: 배경은 메인 트랙, 제목·본문·뱃지·페이지 번호는 편집 가능한 텍스트 요소로 들어감 (한 번에 되돌리기 가능)
- **카드 PNG ZIP 내보내기**: 메인 트랙 요소마다 한 장씩
- 영상은 오른쪽 위 **Export**(mediabunny, MP4/WebM)

| 파일 | 역할 |
|---|---|
| `components/assets-view.tsx` | 패널 UI |
| `store.ts` | 패널 상태 (배경 이미지 빼고 localStorage에 저장) |
| `insert.ts` | 슬라이드 → 타임라인 요소 |
| `background.ts` | 배경 PNG 렌더링 (cover 크롭 + 어둡게) |
| `export.ts` | 카드별 PNG ZIP |
| `api.ts`, `prompts.ts` | AI 호출, 프롬프트 |
| `apps/web/src/app/api/cardnews/` | Claude·Gemini 중계 라우트 |

## 개발

```sh
bun install            # bun이 없으면: npx bun@1.2.18 install
cp apps/web/.env.example apps/web/.env.local
bun run dev:web        # http://localhost:3000
```

AI 키는 `.env.local`에 넣거나, 패널의 **API 키** 칸에 입력합니다(브라우저에만 저장, 요청 때 서버를 거쳐 전달).

타입 검사는 빌드에서 꺼져 있습니다(원본에 이미 있던 타입 에러 때문). 따로 실행하세요:

```sh
cd apps/web && npx tsc --noEmit
```

## 배포 (Cloudflare Workers)

```sh
cd apps/web
bun x opennextjs-cloudflare build
bun x opennextjs-cloudflare deploy     # Worker "cardnews", 도메인 cuepoint.cc
```

서버 쪽 AI 키(선택):

```sh
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put GEMINI_API_KEY
```

키를 넣지 않으면 사용자가 패널에 자기 키를 입력해야 합니다.

**주의:** 서버 키를 넣으면 사이트를 여는 누구나 그 키로 AI를 호출할 수 있습니다(계정 요금). 그래서 서버 키는 같은 사이트에서 온 브라우저 요청에만 쓰고, `/api/cardnews/*`는 IP당 분당 30회로 제한합니다(`wrangler.jsonc`의 `CARDNEWS_AI_LIMITER`, `src/cardnews/server-guard.ts`). 헤더를 위조하는 스크립트까지 막지는 못하므로, 비용 노출이 곤란하면 서버 키를 비워 두세요.

## 예전 주소 정리

`grooveplay.net/cardnews`(DigitalOcean nginx)는 cuepoint.cc로 리다이렉트합니다. 옛 PWA가 캐시로 계속 뜨지 않도록 `/cardnews/sw.js`만 남겨 서비스워커를 해제합니다. 파일은 `deploy/grooveplay-cardnews-retired/`에 있습니다.

## 라이선스

MIT. OpenCut 원본 저작권 표시는 `LICENSE`에 있습니다.
