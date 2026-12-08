# 04. API 명세서

- 작성일: 2026-12-08 / 상태: 초안
- 이 문서는 **서버 이관 시 업체와 맺는 계약**이다. 특히 §2 App API는 스토어에 배포된 앱이 부르므로, 바꿀 때는 버전(`/v2`)을 올리고 이전 버전을 유지한다.

---

## 1. 공통

| 항목 | 규칙 |
|---|---|
| 기본 주소 | App API: `https://api.{재단도메인}/v1` (재단 소유 도메인 → 서버로 연결) |
| 형식 | 요청·응답 모두 JSON, UTF-8. 사진 업로드만 바이너리 |
| 시각 | ISO 8601, 시간대 포함 (`2027-05-12T10:03:00+09:00`) |
| 날짜 | `YYYY-MM-DD` |
| ID | UUID 문자열 |
| 앱 식별 헤더 | `X-App-Version: 1.0.3`, `X-Platform: android`, `X-Device-Id: <기기별 무작위 UUID>` |

### 1.1 오류 응답

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "이름을 입력해 주세요", "details": { "field": "participants[1].name" } } }
```

| HTTP | code | 의미 / 앱 동작 |
|---|---|---|
| 400 | `VALIDATION_FAILED` | 잘못된 값. 재시도하지 않고 "센터에 문의" 표시 |
| 404 | `GROUP_NOT_FOUND` | 그룹이 없음/종료. 설정 다시 받고 사용자에게 다시 고르게 |
| 409 | `PHOTO_MISSING` | 사진 업로드가 안 끝남. 사진부터 다시 |
| 426 | `UPGRADE_REQUIRED` | 앱 버전이 너무 낮음. 업데이트 안내 |
| 429 | `RATE_LIMITED` | 요청 과다. `Retry-After` 초 뒤 재시도 |
| 5xx | `SERVER_ERROR` | 나중에 재시도 |

---

## 2. App API (참여자 앱, 로그인 없음)

### 2.1 `GET /v1/config` — 설정 받기

요청 헤더: `If-None-Match: "<config_version>"` (있으면). 바뀐 게 없으면 `304`.

응답 `200`

```json
{
  "config_version": "2027-05-01T09:00:00Z#41",
  "app": { "min_version": { "android": "1.0.0", "ios": "1.0.0" }, "force_update": false,
           "store_url": { "android": "https://play.google.com/…", "ios": "https://apps.apple.com/…" } },
  "features": { "zero_recipe": false },
  "groups": [
    { "id": "…", "name": "야탑초등학교", "aliases": ["야탑초"], "type": "school" }
  ],
  "categories": [
    { "id": "…", "code": "cigarette", "name": "담배꽁초", "sort_order": 1, "weight_g": 1.0 }
  ],
  "rules": {
    "photo_required_on_end": true, "photo_max_per_activity": 5,
    "max_members": 10, "max_hours": 6
  },
  "consent": { "version": "2027-01", "text": "…" },
  "contact": { "kakao_url": "https://pf.kakao.com/…" },
  "privacy_policy_url": "https://…"
}
```

- `groups`: 운영 중(active)인 것만. 초성 검색은 앱이 만든다.
- `categories`: 사용 중인 것만, 오늘 기준 무게 포함 (결과 화면 kg 표시용).

### 2.2 `POST /v1/uploads` — 사진 업로드 주소 받기

요청

```json
{ "client_activity_id": "8f1c…", "photos": [ { "local_id": "p1", "bytes": 182344, "content_type": "image/jpeg" } ] }
```

| 검증 | 기준 |
|---|---|
| 장 수 | 1 ~ `photo_max_per_activity` |
| 크기 | 장당 1MB 이하 |
| 형식 | image/jpeg만 |

응답 `200`

```json
{ "expires_at": "2027-05-12T10:33:00+09:00",
  "photos": [ { "local_id": "p1", "path": "incoming/8f1c…/3b2a….jpg", "upload_url": "https://…", "method": "PUT",
                "headers": { "Content-Type": "image/jpeg" } } ] }
```

- 앱은 `upload_url`에 파일을 `PUT`. 응답 2xx면 성공.
- 같은 `client_activity_id`로 다시 부르면 새 주소를 준다 (이전 업로드분은 그대로 유효).

### 2.3 `POST /v1/activities` — 기록 제출 (멱등)

요청

```json
{
  "client_activity_id": "8f1c…",
  "activity_type": "plogging",
  "group_id": "…",
  "participants": [
    { "name": "김민준", "birth_date": "2015-03-04", "is_leader": true },
    { "name": "이서연", "birth_date": "2015-07-21", "is_leader": false }
  ],
  "consent_version": "2027-01",
  "started_at": "2027-05-12T10:03:00+09:00",
  "ended_at": "2027-05-12T10:45:12+09:00",
  "active_seconds": 2532,
  "location_denied": false,
  "distance_m": 1612,
  "gps_gap_count": 0,
  "route": [[37.4112, 127.1281, 1810000980, 8.5], "…"],
  "counts": [ { "category_id": "…", "count": 23 }, { "category_id": "…", "count": 5 } ],
  "photos": [ { "path": "incoming/8f1c…/3b2a….jpg", "taken_at": "2027-05-12T10:44:50+09:00", "phase": "end" } ]
}
```

| 검증 | 기준 |
|---|---|
| participants | 1 ~ `max_members`, 대표자 정확히 1명, 이름 1~20자(한글·영문·공백), 생년월일 1930-01-01~오늘, 같은 이름+생일 중복 불가 |
| group_id | 존재하는 그룹. **종료 그룹도 허용** (오프라인 중 종료된 경우) |
| 시각 | `ended_at > started_at`, 길이 ≤ `max_hours`+1시간, 미래 아님(5분 여유), 30일 이전 아님 |
| counts | category_id는 존재하는 종류(비활성 포함), count 0~9999 |
| photos | `incoming/{client_activity_id}/`로 시작, 실제로 존재, EXIF 위치정보 없음 |
| route | 최대 5,000점 |
| 사진 필수 | 서버는 거부하지 않고 `no_photo` 표시만 (오래된 앱 버전 대비) |

서버 처리 (한 트랜잭션)

1. `client_activity_id`가 이미 있으면 → `200` + 기존 `activity_id` (아무것도 바꾸지 않음).
2. 참여자마다 lookup_hash로 찾고 없으면 생성.
3. 거리 재계산, 이상 표시(flags) 계산.
4. activities / activity_participants / activity_counts / activity_photos 저장. 사진을 `activities/…`로 이동.

응답 `201` (새로 저장) 또는 `200` (이미 있음)

```json
{ "activity_id": "…", "status": "pending" }
```

- 응답에 참여자 ID·이름·다른 기록 정보는 **돌려주지 않는다** (#110).

### 2.4 요청 제한 (#116)

| 대상 | 제한 |
|---|---|
| `/config` | IP당 분당 60회 |
| `/uploads` | 기기당 분당 10회, IP당 시간당 300회 |
| `/activities` | 기기당 분당 10회, IP당 시간당 120회 (학교 와이파이 한 IP에서 여러 조 고려) |

---

## 3. Admin API (관리자 웹)

- 호출: `POST /rest/v1/rpc/{함수명}` + `Authorization: Bearer <로그인 토큰>` (Supabase PostgREST).
- 모든 함수는 `api` 스키마, `SECURITY DEFINER`, 첫 줄에서 `admin_users`의 활성 관리자·역할 확인.
- 권한 열: **A** = admin 이상, **O** = owner만.
- 상태를 바꾸는 함수는 모두 `audit_logs`에 기록한다.

### 3.1 기록·승인 (ADM-01)

| 함수 | 권한 | 인자 | 반환 |
|---|---|---|---|
| `admin_list_activities` | A | `status[]`, `from`, `to`, `group_ids[]`, `flagged_only`, `limit`, `cursor` | 목록 행: id, started_at, active_seconds, distance_m, group_name, leader_name, member_count, total_count, total_weight_g, photo_count, first_photo_path, flags, status, edited |
| `admin_get_activity` | A | `activity_id` | 상세: 기록 전체, 참여자(이름·생년월일 복호화), 종류별 원래/최종 개수, 사진 경로, route |
| `admin_photo_urls` | A | `paths[]` | 만료 10분 서명 링크 (Edge Function `admin-photos`로 구현) |
| `admin_approve` | A | `activity_ids[]`, `allow_flagged` | 처리 건수. flags 있는 기록이 있는데 `allow_flagged=false`면 오류 |
| `admin_edit_counts_and_approve` | A | `activity_id`, `counts: [{category_id, final_count}]` | — |
| `admin_reject` | A | `activity_ids[]`, `reason` (필수) | 처리 건수 |
| `admin_revert_to_pending` | A | `activity_id`, `reason` | — |

### 3.2 숫자 보기 (ADM-02)

| 함수 | 권한 | 인자 | 반환 |
|---|---|---|---|
| `admin_stats_summary` | A | `from`, `to`, `group_ids[]`, `include_pending` | unique_participants, participant_visits, activity_count, total_count, total_weight_g, total_distance_m |
| `admin_stats_by_category` | A | 위와 같음 | [{category_id, name, count, weight_g}] |
| `admin_stats_by_group` | A | 위와 같음 | [{group_id, name, activity_count, unique_participants, participant_visits, total_count, total_weight_g}] |

### 3.3 엑셀 (ADM-04)

엑셀 파일은 관리자 웹이 만든다. 서버는 행 데이터만 준다.

| 함수 | 권한 | 인자 | 반환 |
|---|---|---|---|
| `admin_export_activity_rows` | A | `from`, `to`, `group_ids[]`, `status[]` | 기록×참여자 행 (01_기능명세서 ADM-04 열) |
| `admin_export_participant_totals` | A | `from`, `to`, `group_ids[]` | 참여자별 합계 행 |
| `admin_export_backup` | O | — | 테이블별 전체 행 (생년월일 복호화 포함) |

- 내보내기 함수는 호출될 때마다 `export.download`로 기록 (누가 언제 어떤 조건으로).

### 3.4 그룹 (ADM-03)

| 함수 | 권한 | 인자 |
|---|---|---|
| `admin_list_groups` | A | `status` |
| `admin_upsert_group` | A | `id?`, `name`, `aliases[]`, `group_type`, `status`, `memo` |

### 3.5 설정 (ADM-05)

| 함수 | 권한 | 인자 |
|---|---|---|
| `admin_list_categories` | A | — (무게 이력 포함) |
| `admin_upsert_category` | O | `id?`, `code`, `name`, `sort_order`, `is_active` |
| `admin_set_category_weight` | O | `category_id`, `weight_g`, `effective_from` |
| `admin_get_settings` | A | — (현재 값 + 이력) |
| `admin_set_setting` | O | `key`, `value`, `effective_from` |

### 3.6 관리자 계정 (ADM-06)

| 함수 | 권한 | 인자 |
|---|---|---|
| `admin_me` | A | — (내 역할) |
| `admin_list_admins` | O | — |
| `admin_invite` | O | `email`, `name`, `role` (Edge Function `admin-invite`: 초대 메일 발송) |
| `admin_update_admin` | O | `id`, `role`, `is_active` (마지막 owner 보호) |

---

## 4. Public API (랭킹 사이트, 2차)

| 함수 | 인자 | 반환 |
|---|---|---|
| `public_tabs` | `placement` (app/site) | 노출 중인 탭 목록 |
| `public_ranking` | `tab_id` | 순위 행: rank, label("김*준 · 야탑초" 또는 그룹명), value |
| `public_posts` | `tab_id` | 노출 중인 글 |
| `public_totals` | — | 누적 개수 등 (#101) |

- 승인 기록만. 실명·생년월일·ID는 반환하지 않는다.
- 이름 가림 규칙: 2자 → `김*`, 3자 → `김*준`, 4자 이상 → 첫·끝 글자만 남김 (`남**수`).

---

## 5. 계약 테스트

- `supabase/functions/app-api/contract.test.ts`: §2의 모든 성공·오류 경우를 실제 서버 주소에 대고 확인하는 자동 테스트.
- 업체가 서버를 새로 만들면 이 테스트에 새 주소를 넣어 전부 통과해야 인수 완료.
