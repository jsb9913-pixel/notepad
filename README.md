# 📝 내 메모장 (My Notepad)

에버노트 스타일의 개인 메모장입니다. Express + Turso(libSQL)로 만들어졌고, Render Blueprint **무료 플랜**으로 배포할 수 있습니다.

## ✨ 기능

- 📓 **노트북** — 노트를 폴더처럼 정리 (추가/이름변경/삭제)
- 📄 **리치 텍스트 노트** — 굵게/기울임/제목/목록/인용/링크/구분선
- 🏷️ **태그** — 콤마로 구분해 입력, 태그별 필터
- 🔍 **검색** — 제목·본문 전체 검색
- 💾 **자동 저장** — 입력 0.8초 후 자동 저장 (페이지 이탈 시에도 저장)
- 🗑️ **휴지통** — 삭제한 노트 복원 또는 영구 삭제
- 🔒 **비밀번호 로그인** — `APP_PASSWORD` 설정 시 활성화 (HttpOnly 쿠키 세션)
- 📱 반응형 레이아웃

## 🛠️ 기술 스택

| 구분       | 사용 기술                       |
| ---------- | ------------------------------- |
| 백엔드     | Node.js + Express               |
| 데이터베이스 | Turso (libSQL) — `@libsql/client` |
| 프론트엔드 | Vanilla JS SPA (빌드 불필요)    |
| 배포       | Render Blueprint (`render.yaml`) |

## 🚀 로컬 실행

```bash
npm install
npm run dev      # 또는 npm start
```

`.env` 파일에 Turso 접속 정보가 필요합니다 (`.env.example` 참고):

```
TURSO_URL=libsql://your-db.turso.io
TURSO_TOKEN=your-token
APP_PASSWORD=원하는비밀번호
```

→ 브라우저에서 http://localhost:3000 접속 (로그인 화면 → 비밀번호 입력)

> 첫 실행 시 테이블과 기본 노트북("내 노트")이 자동 생성됩니다.

## ☁️ Render 배포 (무료 플랜)

1. 이 저장소를 GitHub에 푸시합니다.
2. [Render Dashboard](https://dashboard.render.com) → **New** → **Blueprint** 선택
3. 저장소를 연결하면 `render.yaml`이 자동 인식됩니다. (`plan: free`)
4. 배포 중 환경변수를 입력하라는 화면이 나옵니다 (보안상 코드에 포함하지 않음):
   - `TURSO_URL`
   - `TURSO_TOKEN`
   - `APP_PASSWORD` — 로그인 비밀번호 (비워두면 인증 없이 공개됨)
5. **Apply** → 자동으로 빌드·배포됩니다.

> ⚠️ **무료 플랜 참고**
> - 15분간 요청이 없으면 서비스가 잠자기(sleep) 상태가 되고, 다음 접속 시 깨어나는 데 수십 초가 걸립니다.
> - 데이터는 외부 Turso DB에 저장되므로 서비스가 잠자거나 재시작해도 **유지**됩니다.

## 📁 구조

```
notepad/
├── server.js        # Express 서버 + REST API
├── db.js            # Turso 클라이언트 + 스키마 초기화
├── render.yaml      # Render Blueprint (무료 플랜)
├── public/
│   ├── index.html   # 3분할 레이아웃 (노트북 | 노트목록 | 에디터)
│   ├── styles.css
│   └── app.js       # SPA 로직
├── .env             # DB 접속정보 (git 제외)
└── .env.example
```

## 🔌 API 요약

| 메서드 | 경로                          | 설명                              |
| ------ | ----------------------------- | --------------------------------- |
| GET    | `/api/notebooks`              | 노트북 목록 (노트 수 포함)        |
| POST   | `/api/notebooks`              | 노트북 생성                       |
| PUT    | `/api/notebooks/:id`          | 노트북 이름 변경                  |
| DELETE | `/api/notebooks/:id`          | 노트북 삭제 (노트는 휴지통으로)   |
| GET    | `/api/notes`                  | 노트 목록 (`?notebook` `?q` `?tag` `?trashed`) |
| GET    | `/api/notes/:id`              | 노트 단건 조회                    |
| POST   | `/api/notes`                  | 노트 생성                         |
| PUT    | `/api/notes/:id`              | 노트 수정 (부분 업데이트)         |
| DELETE | `/api/notes/:id`              | 휴지통 이동 (`?permanent=1` 영구삭제) |
| GET    | `/api/tags`                   | 태그 목록 (사용 횟수 포함)        |

## 🔒 인증

- `APP_PASSWORD` 환경변수를 설정하면 비밀번호 로그인이 켜집니다.
- 로그인 성공 시 **HttpOnly 쿠키**(30일)로 세션이 유지되며, 비밀번호 없이는 토큰을 위조할 수 없습니다(HMAC 서명).
- 비밀번호 비교는 타이밍 공격에 안전한 방식(`crypto.timingSafeEqual`)을 사용합니다.
- `APP_PASSWORD`를 **비워두면** 인증이 꺼져 누구나 접근할 수 있습니다.
- 단일 사용자용이므로 아이디 구분 없이 비밀번호 하나만 사용합니다.
