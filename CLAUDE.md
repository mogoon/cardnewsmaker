# CLAUDE.md

이 파일은 Claude Code가 이 리포에서 작업할 때 참고하는 안내서다.

## Project Overview

인스타그램 카드뉴스 제작 PWA. 단일 HTML 파일(`card-news-maker.html`)에 UI/로직이 모두 인라인되어 있고, 서비스워커로 오프라인 캐싱한다. 빌드 단계 없음.

## Tech Stack

- 단일 HTML + 인라인 JS/CSS
- 외부 CDN: html2canvas 1.4.1, JSZip 3.10.1, Google Fonts (Noto Sans KR / DM Serif Display)
- Anthropic API 호출 (`api.anthropic.com`) — 서비스워커에서 캐시 우회
- PWA scope `/cardnews/`

## Project Structure

- `card-news-maker.html` — 앱 전체
- `manifest.json` — PWA 매니페스트 (scope/start_url `/cardnews/`)
- `sw.js` — 서비스워커 (캐시명 `cardnews-v16`, 네트워크 우선/캐시 폴백)
- `icon-192.png`, `icon-512.png`

## Notes for Claude

- 빌드/배포 스크립트 없음 — 정적 호스팅에 그대로 업로드.
- `sw.js` 수정 시 `CACHE_NAME` 버전을 올려야 클라이언트가 새 파일을 받음.
- `api.anthropic.com` 요청은 서비스워커가 절대 캐시하지 않음(`fetch` 핸들에서 return).
- manifest의 scope가 `/cardnews/`라 배포 경로가 달라지면 함께 수정 필요.
- 서버 없이 클라이언트 단독 동작이 원칙 — 새 기능도 정적 파일(HTML/JS/SW)로만 유지하고 백엔드 컴포넌트를 도입하지 말 것.
