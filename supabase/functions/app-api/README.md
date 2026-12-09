# App API

참여자 앱이 부르는 서버. 계약은 `docs/04_API명세서.md` §2.

| 파일 | 역할 |
|---|---|
| `src/app.ts` | 주소별 처리 (Hono). 플랫폼과 무관 |
| `src/validate.ts` | 요청 모양 검사 |
| `src/adapters/db.ts` | DB 접근 (DB 함수 `api.*`만 부름). 데이터 규칙은 `supabase/migrations/*_app_api.sql` |
| `src/adapters/storage.ts` | 사진 저장소 (S3 호환 서명 URL) |
| `index.ts` | Supabase Edge Function(Deno) 입구 |
| `src/node.ts` | Node 서버 입구 (로컬 개발, 국내 클라우드 이전 시) |

## 환경 변수

| 이름 | 내용 |
|---|---|
| `SUPABASE_DB_URL` 또는 `APP_DB_URL` | PostgreSQL 주소 (Supabase는 자동으로 들어옴) |
| `PUBLIC_BASE_URL` | 이 서버의 바깥 주소 (예: `https://<ref>.supabase.co/functions/v1/app-api`) |
| `GUARDIAN_PAGE_URL` | 보호자 동의 페이지가 있는 주소 (관리자 웹). 없으면 이 서버의 `/g/<토큰>` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | 사진 저장소. Supabase: 대시보드 Storage → S3 연결 정보. 없으면 메모리(개발용) |

## 로컬에서 돌리기

```bash
# PostgreSQL에 스키마와 예시 데이터 넣기
PGURL=postgres://postgres@localhost:54329/jigurobge_test supabase/tests/local_db.sh

npm install
APP_DB_URL=postgres://postgres@localhost:54329/jigurobge_test PUBLIC_BASE_URL=http://localhost:8787 npm start
TEST_DB_URL=postgres://postgres@localhost:54329/jigurobge_test npm test   # 계약 테스트
```

## Supabase에 올리기

```bash
supabase link --project-ref <ref>
supabase db push                  # 마이그레이션
supabase secrets set PUBLIC_BASE_URL=… GUARDIAN_PAGE_URL=… S3_ENDPOINT=… S3_REGION=… S3_ACCESS_KEY_ID=… S3_SECRET_ACCESS_KEY=…
supabase functions deploy app-api
```

사진 버킷 `photos`는 비공개로 만든다. 앱 설정 `EXPO_PUBLIC_API_URL`에 `PUBLIC_BASE_URL`을 넣는다.
