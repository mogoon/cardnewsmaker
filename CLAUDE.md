# CLAUDE.md

이 파일은 Claude Code가 이 리포에서 작업할 때 참고하는 안내서다.

## Project Overview

인스타그램 카드뉴스 제작 웹앱. [OpenCut classic](https://github.com/opencut-app/opencut-classic)(MIT, 보관된 저장소)을 포크해 편집기 왼쪽 첫 탭에 **카드뉴스** 모드를 더했다. 서비스 주소는 https://cuepoint.cc (예전 `grooveplay.net/cardnews`는 여기로 301).

편집·렌더링·인코딩·자막 인식은 모두 브라우저에서 돌고, 프로젝트는 브라우저(IndexedDB/OPFS)에 저장된다. 서버(Cloudflare Worker)는 AI API 중계만 한다.

## Tech Stack

- Next.js 16 + React 19 (`apps/web`), Zustand, Tailwind, Radix
- 렌더링 코어: `opencut-wasm` (npm 패키지, Rust 빌드 불필요)
- 영상 내보내기: mediabunny (WebCodecs, MP4/WebM)
- AI: Claude(글, tool use로 JSON 강제) · Gemini `gemini-2.5-flash-image`(배경)
- 배포: Cloudflare Workers via `@opennextjs/cloudflare`, Worker 이름 `cardnews`
- 패키지 매니저: bun 1.2.18 (전역 설치 없음 → `npx -y bun@1.2.18 ...`)

## Project Structure

- `apps/web/src/cardnews/` — 카드뉴스 기능 전부 (패널 UI, 스토어, 타임라인 삽입, 배경 렌더, PNG ZIP, 프롬프트)
- `apps/web/src/app/api/cardnews/{text,image}/route.ts` — Claude·Gemini 중계
- `apps/web/src/components/editor/panels/assets/` — 탭 등록 (`assets-panel-store.tsx`, `index.tsx`)
- 그 밖의 `apps/web/src/` — OpenCut 원본 편집기
- `deploy/grooveplay-cardnews-retired/` — grooveplay.net 쪽 nginx 블록과 옛 PWA 해제용 `sw.js`

## Commands

```sh
npx -y bun@1.2.18 install
npx -y bun@1.2.18 run dev:web                 # 로컬 개발
cd apps/web && npx tsc --noEmit                # 타입 검사 (빌드에선 꺼져 있음)
cd apps/web && npx -y bun@1.2.18 x opennextjs-cloudflare build
cd apps/web && npx -y bun@1.2.18 x opennextjs-cloudflare deploy
```

## Notes for Claude

- `tsc`에는 OpenCut 원본에서 온 에러가 남아 있다(`actions/keybindings/persistence.ts`, `services/storage/migrations/*`, `stickers/providers`, `__tests__`). 새 코드에서 에러가 늘지 않았는지만 확인할 것. 그래서 `next.config.ts`에 `ignoreBuildErrors: true`가 있다.
- `next.config.ts`에 `withContentCollections` 같은 래퍼를 다시 넣지 말 것 — OpenNext가 config를 Worker에 번들하면서 fdir 의존성 때문에 빌드가 깨진다.
- Worker 크기 제한(유료 10MB gzip, 현재 약 3.3MB)을 의식할 것. 서버 쪽 의존성 추가는 신중히.
- 정식 주소는 cuepoint.cc 하나로 유지 — 프로젝트가 출처(origin)별 IndexedDB에 저장되므로 도메인을 늘리면 사용자 데이터가 갈린다.
- 텍스트 요소 좌표는 캔버스 중심 기준 px, 글자 크기는 `fontSize × 캔버스높이 / 90` px (`FONT_SIZE_SCALE_REFERENCE`). 이미지는 contain으로 그려지므로 배경은 캔버스 크기 PNG로 미리 만들어 넣는다(`cardnews/background.ts`).
- 타임라인 변경은 Command(`InsertElementCommand`, `AddTrackCommand`, `AddMediaAssetCommand` …)를 `BatchCommand`로 묶어 되돌리기 한 번에 취소되게 한다.
- AI 키: Worker secret(`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) 또는 사용자가 패널에 입력한 키(헤더 `x-anthropic-key`/`x-gemini-key`로 전달). 키를 URL 쿼리에 넣지 말 것.
- 서버 측 기능(DB, 계정, 서버 렌더링)이 필요해지면 그때 DigitalOcean 서버나 별도 API를 검토한다. 지금은 브라우저 처리가 원칙.
