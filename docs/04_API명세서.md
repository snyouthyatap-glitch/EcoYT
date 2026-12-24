# 04. API 명세서

- 버전: v2 (2026-12-09, 담당자 피드백 반영) / v1 2026-12-08 초안
- 이 문서는 **서버 이관 시 업체와 맺는 계약**이다. 특히 §2 App API는 스토어에 배포된 앱이 부르므로, 바꿀 때는 버전(`/v2`)을 올리고 이전 버전을 유지한다.

---

## 1. 공통

| 항목 | 규칙 |
|---|---|
| 기본 주소 | App API: `https://api.{재단도메인}/v1` |
| 형식 | JSON, UTF-8. 사진 업로드만 바이너리 |
| 시각 | ISO 8601, 시간대 포함 (`2027-05-12T10:03:00+09:00`) |
| 날짜 / 월 | `YYYY-MM-DD` / `YYYY-MM` |
| ID | UUID 문자열 |
| 무게 | 문자열이 아닌 숫자, 소수 2자리 (`2.35`) |
| 앱 식별 헤더 | `X-App-Version`, `X-Platform`(android/ios/web — 기록의 platform에 저장. web은 버전 확인 안 함), `X-Device-Id`(기기·브라우저별 무작위 UUID) |
| CORS | `/v1/*`는 모든 origin 허용 (참여자 웹앱·보호자 동의 페이지). 인증은 쿠키가 아니라 `Authorization` 헤더 |
| 회원 인증 | `Authorization: Member <회원 토큰>`. 토큰은 가입·로그인 때 받는다 (§2.2a) |

### 1.1 오류 응답

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "무게를 입력해 주세요", "details": { "field": "weight_kg" } } }
```

| HTTP | code | 의미 / 앱 동작 |
|---|---|---|
| 400 | `VALIDATION_FAILED` | 잘못된 값. 재시도 안 함 |
| 403 | `GUARDIAN_CONSENT_PENDING` | 만 14세 미만인데 보호자 동의 전. 보호자 동의 화면으로 |
| 401 | `MEMBER_REQUIRED` | 회원 토큰 없음·무효(탈퇴·로그아웃·비밀번호 초기화). 다시 로그인 |
| 401 | `LOGIN_FAILED` | 연락처나 비밀번호가 틀림 (어느 쪽인지 알려 주지 않는다) |
| 403 | `PASSWORD_CHANGE_REQUIRED` | 임시 비밀번호로 로그인함. 새 비밀번호 화면으로 |
| 409 | `ALREADY_MEMBER` | 같은 연락처·이름·생년월일로 이미 가입함. 로그인으로 |
| 404 | `GROUP_NOT_FOUND` | 그룹·하위 그룹 없음. 설정 다시 받고 다시 고르게 |
| 409 | `PHOTO_MISSING` | 사진 업로드 안 끝남. 사진부터 다시 |
| 409 | `DAILY_LIMIT` | 제로 레시피 하루 횟수 초과. 재시도 안 함 |
| 426 | `UPGRADE_REQUIRED` | 앱 버전 낮음 |
| 429 | `RATE_LIMITED` | `Retry-After` 초 뒤 재시도 |
| 5xx | `SERVER_ERROR` | 나중에 재시도 |

---

## 2. App API (참여자 앱)

### 2.1 `GET /v1/config` — 설정 받기 (인증 없음)

`If-None-Match: "<config_version>"` → 바뀐 게 없으면 `304`.

```json
{
  "config_version": "2027-05-01T09:00:00Z#41",
  "app": { "min_version": { "android": "1.0.0", "ios": "1.0.0" }, "force_update": false, "store_url": { "android": "…", "ios": "…" } },
  "groups": [
    { "id": "…", "name": "야탑초등학교", "aliases": ["야탑초"], "type": "school",
      "subgroups": [ { "id": "…", "name": "4학년 1반" } ] }
  ],
  "categories": [ { "id": "…", "code": "cigarette", "name": "꽁초", "sort_order": 1, "is_wide": false } ],
  "zero_recipe": {
    "items": [ { "id": "…", "code": "transit", "name": "대중교통 이용", "points": 15,
                 "guide_text": "버스나 지하철에 탄 발을 찍어 주세요", "example_photo_url": "https://…", "daily_limit": null } ],
    "mission": { "month": "2027-05", "item_id": "…", "title": "5월은 대중교통 타기!", "bonus_points": 5 }
  },
  "rules": { "photo_required_on_end": true, "photo_guide_mode": "bag",
    "photo_guide": { "code": "bag", "name": "봉투 사진", "camera_text": "주운 쓰레기 봉투를 찍어 주세요", "box_text": null },
    "photo_guides": [ /* 사용 중인 방식 전체, 같은 모양 */ ], "max_per_gender": 30, "max_hours": 6, "weight_max_kg": 99.99 },
  "carbon": { "per_item": { "<category_id>": 0.13 }, "walk_per_km": 0, "zero_recipe": { "<item_id>": 0.0 } },
  "comparison": [ { "unit_kg": 0.02, "text": "페트병 {n}개" } ],
  "card_template": null,
  "consent": { "version": "2027-01", "text": "…" },
  "privacy_policy_url": "https://…"
}
```

- `groups`: 운영 중인 것만, 숨긴 하위 그룹 제외. 초성 검색은 앱이 한다.
- `categories`: 사용 중인 것만, 순서대로. 앱은 이걸로 버튼 격자를 그린다.
- `carbon`: 오늘 기준 계수 (결과 화면 표시용. 순위·통계는 서버가 활동 날짜 기준으로 다시 계산).

### 2.2 `POST /v1/members` — 프로필 만들기 (P, 인증 없음)

```json
{ "nickname": "초록발자국", "gender": "female", "age": 12, "group_id": "…", "consent_version": "2027-01" }
```

| 검증 | 기준 |
|---|---|
| nickname | 2~10자, 한글·영문·숫자 |
| gender | male / female |
| age | 5~100 → 서버가 `birth_year = 올해 − age`로 저장 |
| guardian_consent | 받지 않음. age < 14이면 응답에 `guardian_required: true` → 앱이 §2.3.1 진행 |
| group_id | 선택. 운영 중인 그룹 |

응답 `201`

```json
{ "member_id": "…", "member_token": "mt_5Yc…", "nickname": "초록발자국" }
```

- 토큰은 이때 한 번만 준다. 서버에는 해시만.
- 실제 버전: 이 엔드포인트 대신 로그인 후 `PUT /v1/members/me`로 같은 필드를 저장.

### 2.2a 회원가입·로그인 (연락처 + 비밀번호, 수정목록 #9)

같은 연락처로 여러 명이 가입할 수 있다 (형제자매가 보호자 번호를 같이 쓰는 경우). 문자 인증은 아직 없다.

| 요청 | 본문 | 응답 |
|---|---|---|
| `POST /v1/auth/signup` | `{ name, gender, birth_date: "YYYY-MM-DD", phone, phone_owner: "self"\|"guardian", nickname, password, group_id?, consent_version }` | `201 { member_token: "ms_…", member }` |
| `POST /v1/auth/login` | `{ phone, password, member_id? }` | `{ member_token, member }` 또는 `{ choose: [{ member_id, nickname }] }` |
| `POST /v1/auth/logout` | `{}` (회원 토큰 헤더) | `204`. 이 토큰만 끊긴다 |
| `POST /v1/members/me/password` | `{ current_password, new_password }` | `member`. 임시 비밀번호로 들어왔으면(`must_change_password`) `current_password` 없이 바꾼다 |

| 검증 | 기준 |
|---|---|
| name | 한글·영문 2~20자 |
| phone | 숫자만 남겨 `01X` + 8~9자리 |
| password | 6~64자, 72바이트 이하(bcrypt 한계). 서버에는 bcrypt 해시만 |
| 이미 가입 | 같은 연락처 + 이름 + 생년월일이 있으면 `409 ALREADY_MEMBER` |
| 로그인 | 연락처 + 비밀번호가 맞는 회원이 한 명이면 바로 로그인. 같은 연락처·같은 비밀번호인 회원이 둘 이상일 때만 `choose`로 닉네임을 고르게 한다 (연락처만으로 닉네임 목록을 보여 주지 않는다). 틀리면 `401 LOGIN_FAILED` |
| 비밀번호를 잊었을 때 | 센터 관리자가 `admin_reset_member_password`로 임시 비밀번호를 만들어 직접 문자로 보낸다 (§3.6). 임시 비밀번호는 3일 동안만 로그인할 수 있다 |
| 임시 비밀번호 상태 | 새 비밀번호를 정하기 전에는 `GET /v1/members/me`, `POST /v1/members/me/password`, 로그아웃만 된다. 나머지는 `403 PASSWORD_CHANGE_REQUIRED` |
| 로그인 유지 | 기기(토큰)마다 따로. 180일 동안 안 쓰면 끊긴다. 비밀번호를 바꾸면 지금 기기만 남고, 관리자가 초기화하면 모두 끊긴다 |
| 응답 시간 | 없는 번호도 비밀번호 확인 한 번만큼 시간을 써서, 가입 여부가 드러나지 않게 한다 |
| 공개 범위 | 이름·연락처는 센터 관리자(`members.manage`)만 본다. 순위·기록·강사 화면은 닉네임만 |

- `member`에는 `name`, `phone`, `phone_owner`, `birth_date`, `must_change_password`, `guardian_required`가 더 들어 있다.
- §2.2 `POST /v1/members`(프로필만 만들기)는 이전 안드로이드 앱 호환용으로 남겨 둔다.

### 2.3.1 보호자 동의 (만 14세 미만)

| 요청 | 인증 | 내용 |
|---|---|---|
| `POST /v1/members/me/guardian-request` | 회원 | P: `{}` → `{ "consent_url": "https://…/g/<token>", "expires_at": … }` (앱이 QR로 표시) / 1: `{ "guardian_name", "guardian_phone" }` → 서버가 링크 문자 발송, `202` |
| `GET /v1/members/me` | 회원 | `guardian_consent_at`이 채워지면 앱이 다음 단계로 (5초마다 확인) |
| 보호자 동의 페이지 `GET·POST /g/<token>` | 링크 토큰 | 동의 내용 표시 → 보호자가 동의 → `guardian_consent_at` 기록. 1: 보호자 폰에 확인 문자 |

### 2.3 `/v1/members/me` (회원)

| 메서드 | 내용 |
|---|---|
| `GET` | `{member_id, nickname, gender, birth_year, group: {id, name} | null}` |
| `PATCH` | `nickname`, `name`, `phone`, `phone_owner`, `group_id` (null이면 소속 없음). 소속 변경 시 이전 소속에 `left_at` |
| `DELETE` | 탈퇴 (#72). `204`. 이름·연락처·비밀번호를 지우고 모든 로그인을 끊는다 |

### 2.4 `POST /v1/uploads` — 사진 업로드 주소 (그룹 입구: 인증 없음 / 개인: 회원)

```json
{ "client_activity_id": "8f1c…", "photos": [ { "local_id": "p1", "bytes": 182344, "content_type": "image/jpeg" } ] }
```

검증: 1~3장, 장당 1MB 이하, image/jpeg.

```json
{ "expires_at": "…", "photos": [ { "local_id": "p1", "path": "incoming/8f1c…/3b2a….jpg", "upload_url": "https://…", "method": "PUT", "headers": { "Content-Type": "image/jpeg" } } ] }
```

### 2.5 `POST /v1/activities` — 기록 제출 (멱등)

**플로깅 · 그룹 입구** (인증 없음)

```json
{
  "client_activity_id": "8f1c…",
  "activity_type": "plogging",
  "entry": { "type": "group", "group_id": "…", "subgroup_id": "…", "male_count": 3, "female_count": 2 },
  "started_at": "2027-05-12T10:03:00+09:00",
  "ended_at": "2027-05-12T10:45:12+09:00",
  "location_denied": false,
  "distance_m": 1612,
  "gps_gap_count": 0,
  "route": [[37.4112, 127.1281, 1810000980, 8.5], "…"],
  "counts": [ { "category_id": "…", "count": 23 }, { "category_id": "…", "count": 5 } ],
  "weight_kg": 2.35,
  "photo_guide_mode": "bag",
  "consent_version": "2027-01-group",
  "photos": [ { "path": "incoming/8f1c…/3b2a….jpg", "taken_at": "2027-05-12T10:44:50+09:00" } ]
}
```

**플로깅 · 개인** (회원): `entry`가 `{ "type": "personal" }`. 나머지 같음. 서버가 회원의 **현재 소속 그룹**을 `group_id`로 저장.

**제로 레시피** (회원)

```json
{
  "client_activity_id": "c22e…",
  "activity_type": "zero_recipe",
  "entry": { "type": "personal" },
  "zero_recipe_item_id": "…",
  "note": "버스 타고 등교!",
  "started_at": "2027-05-12T08:10:00+09:00",
  "ended_at": "2027-05-12T08:10:00+09:00",
  "photos": [ { "path": "incoming/c22e…/91af….jpg", "taken_at": "2027-05-12T08:09:40+09:00" } ]
}
```

| 검증 | 기준 |
|---|---|
| entry.group | 그룹 존재 (**종료 그룹도 허용**: 오프라인 중 종료된 경우). 보이는 하위 그룹이 있으면 `subgroup_id` 필수, 그 그룹의 것. 남·여 각 0~`max_per_gender`, 합 ≥ 1 |
| entry.personal | 유효한 회원 토큰 |
| 시각 | 플로깅: `ended_at > started_at`, 길이 ≤ `max_hours`+1h. 공통: 미래 아님(5분 여유), 30일 이전 아님 |
| counts | 존재하는 종류(비활성 포함), 0~9999 |
| weight_kg | 플로깅 필수, 0.01~`weight_max_kg`, 소수 2자리 이하 |
| zero_recipe_item_id | 존재하는 항목, 하루 횟수 제한 안 (넘으면 `409 DAILY_LIMIT`) |
| note | 0~50자 |
| photos | `incoming/{client_activity_id}/`로 시작, 실제 존재, EXIF 위치정보 없음. 제로 레시피는 1장 필수 |
| route | 최대 5,000점 |

서버 처리 (한 트랜잭션)

1. `client_activity_id`가 이미 있으면 `200` + 기존 `activity_id` (아무것도 안 바꿈).
2. 그룹 확정, 거리 재계산, 이상 표시 계산.
3. activities / activity_counts / activity_photos 저장, 사진 이동.
4. 일정 연결 (그룹 기록).

응답 `201` / `200`

```json
{ "activity_id": "…", "status": "pending",
  "summary": { "carbon_kg": 1.23, "points": 20 } }
```

- `points`: 제로 레시피만, 승인되면 반영될 점수.

### 2.5a `GET /v1/members/me/dashboard` — 개인 첫 화면 숫자 (회원)

이번 달 숫자는 반려만 빼고 센다(확인 중 포함). 줄인 탄소 누적과 순위는 최종 승인된 기록만.

```json
{ "month": "2026-12",
  "plogging": { "count": 2, "items": 79, "weight_kg": 3.95 },
  "zero_recipe": { "count": 4, "points": 55 },
  "carbon_total_kg": 5.02,
  "mission": { "title": "12월은 대중교통 타기!", "bonus_points": 5, "done": true },
  "rank": { "rank": 7, "total": 31 },
  "status": { "pending": 2, "rejected": 1 } }
```

`mission`은 이번 달 미션이 없으면 `null`, `rank`는 이번 달 승인된 플로깅이 없으면 `null`. `status.rejected`는 최근 약 두 달 안의 반려 건수.

### 2.6 `GET /v1/members/me/records` — 내 기록 (회원)

쿼리: `cursor`, `limit`(기본 20)

```json
{
  "totals": { "plogging": { "count": 5, "distance_m": 8120, "items": 210, "weight_kg": 9.4, "carbon_kg": 4.1 },
              "zero_recipe": { "count": 12, "points": 190, "carbon_kg": 6.0 } },
  "items": [ { "activity_id": "…", "type": "plogging", "date": "2027-05-12", "items": 39, "weight_kg": 2.35,
               "status": "approved" },
             { "activity_id": "…", "type": "zero_recipe", "date": "2027-05-11", "item_name": "텀블러 사용", "points": 10,
               "status": "pending" } ],
  "next_cursor": null
}
```

- `totals`는 최종 승인만. `items`의 상태 표시: pending·instructor_approved → "확인 중", approved → "반영됨", rejected → "반려".

### 2.7 `GET /v1/groups/search?q=` · `GET /v1/groups/{id}/records` — 그룹 기록 (인증 없음)

```json
{
  "group": { "id": "…", "name": "야탑초등학교" },
  "totals": { "activity_count": 18, "people": 142, "items": 3021, "weight_kg": 61.2, "carbon_kg": 30.4 },
  "subgroups": [ { "id": "…", "name": "4학년 1반", "activity_count": 4, "people": 31, "items": 800, "weight_kg": 15.0 } ]
}
```

- 최종 승인만, 집계만. `people` = 그룹 기록 인원 합 + 개인 회원 실인원.

### 2.8 `GET /v1/ranking` — 순위 (인증 없음)

쿼리: `kind`(plogging / zero_recipe), `scope`(group / subgroup / member), `group_id`(scope=subgroup일 때), `period`(month / year / all), `month`(YYYY-MM) 또는 `year`.

```json
{
  "totals": { "items": 36523, "weight_kg": 1134.0, "carbon_kg": 512.3 },
  "rows": [ { "rank": 1, "id": "…", "label": "야탑초등학교", "weight_kg": 120.5, "items": 5120, "activity_count": 30 } ]
}
```

- 제로 레시피 `totals`: `{ "practice_count": …, "carbon_kg": … }`, `rows`: `{rank, id, label, points, practice_count}`.
- 개인 `label`: 닉네임 (+ 소속 그룹 이름). `ranking.mask_names`가 켜지면 가림.

### 2.9 요청 제한 (#116)

| 대상 | 제한 |
|---|---|
| 조회(`config`, `ranking`, `groups/*`, `members/me*` GET) | IP당 분당 120회 |
| `/members` POST | IP당 시간당 30회 |
| `/auth/signup` | IP당 시간당 20회 |
| `/auth/login` | IP당 10분에 30회, 연락처+IP당 10분에 10회, 연락처당 시간당 60회 |
| `/members/me/password` | 회원당 10분에 10회 |
| `/uploads` | 기기당 분당 10회, IP당 시간당 300회 |
| `/activities` | 기기당 분당 10회, IP당 시간당 120회 (학교 와이파이 고려) |

---

## 3. Admin API (관리자 웹·강사 화면)

- 호출: `POST /rest/v1/rpc/{함수명}` + `Authorization: Bearer <로그인 토큰>`.
- 모든 함수는 `api` 스키마, `SECURITY DEFINER`, 첫 줄에서 권한 코드(03 §6.1)와 담당 그룹 범위 확인.
- 상태를 바꾸거나 내려받는 함수는 모두 `audit_logs`에 기록.

### 3.1 기록·승인 (ADM-01, INS-01)

| 함수 | 권한 | 인자 | 반환·설명 |
|---|---|---|---|
| `admin_list_activities` | instructor_approve 또는 final_approve | `activity_type`, `entry_types[]`, `status[]`, `from`, `to`, `group_ids[]`, `subgroup_ids[]`, `flagged_only`, `page`, `page_size`(20/40/80) | `{total, rows:[id, type, entry_type, date, started_at, group_name, subgroup_name, nickname, male, female, distance_m, items, weight_kg, item_name, points, photo_count, first_photo_path, flags, status, edited]}`. 강사는 담당 그룹의 그룹 입구·직접 입력 기록으로 자동 제한 (개인 기록 안 보임) |
| `admin_get_activity` | 같음 | `activity_id` | 상세: 종류별 원래/최종 개수, 원래/최종 무게, 사진, route, 승인 이력 |
| `admin_photo_urls` | 같음 | `paths[]` | 만료 10분 링크 (Edge Function) |
| `admin_instructor_approve` | instructor_approve | `activity_ids[]` | pending → instructor_approved. 범위 밖·다른 상태는 건너뛰고 건너뛴 수 반환 |
| `admin_instructor_cancel` | instructor_approve | `activity_id` | instructor_approved → pending (센터 처리 전만) |
| `admin_final_approve` | final_approve | `activity_ids[]` | pending·instructor_approved → approved |
| `admin_reject` | instructor_approve(pending만) / final_approve | `activity_ids[]`, `reason` 필수 | → rejected |
| `admin_revert` | final_approve | `activity_id`, `reason` | approved·rejected → pending |
| `admin_edit_activity` | instructor_approve(pending만) / final_approve | `activity_id`, `counts:[{category_id, final_count}]?`, `weight_kg?`, `zero_recipe_item_id?`, `and_approve` | 원래 값 보존. `and_approve=true`면 그 사람 단계의 승인까지 ([저장하고 승인]) |
| `admin_create_manual_activity` | manual_create | `group_id`, `subgroup_id`, `date`, `start_time`, `end_time`, `male`, `female`, `counts[]`, `weight_kg`, `photo_paths[]?` | entry_type=manual. 강사가 입력하면 **instructor_approved**(센터 확인 중), final_approve 권한자가 입력하면 approved |

### 3.2 숫자 보기 (ADM-02)

공통 인자: `from`, `to`, `group_ids[]`, `subgroup_ids[]`. 최종 승인만.

| 함수 | 반환 |
|---|---|
| `admin_stats_plogging_summary` | activity_count, people_male, people_female, unique_members, member_visits, items, weight_kg, carbon_kg, distance_m |
| `admin_stats_plogging_by_category` | [{category_id, name, items}] |
| `admin_stats_plogging_by_group` | [{group_id, name, subgroups:[…], activity_count, people, unique_members, items, weight_kg}] |
| `admin_stats_monthly` | `kind`, `year` → [{month, activity_count, weight_kg, items}] + 작년 같은 달 (#62) |
| `admin_stats_zero_summary` | [{item_id, name, count, points, carbon_kg}], unique_members, mission_count |

권한: `stats.view`.

### 3.3 엑셀 (ADM-05)

엑셀 파일은 관리자 웹이 만든다. 서버는 행만 준다. 권한 `exports.download`.

| 함수 | 인자 | 반환 |
|---|---|---|
| `admin_export_activity_rows` | `from`, `to`, `group_ids[]`, `status[]`, `activity_type`, `mask_names` | 기록 1행 (01 ADM-05 열) |
| `admin_export_member_totals` | `from`, `to`, `group_ids[]`, `mask_names` | 개인 회원별 합계 (#77) |
| `admin_export_report` | `from`, `to` | 결과보고서용 요약표 (#78) |
| `admin_export_photo_list` | `from`, `to`, `group_ids[]` | 사진 경로·파일명 목록 → 관리자 웹이 받아 zip (#79) |
| `admin_export_backup` | — | 테이블별 전체 행 (#80). 권한 `accounts.manage`도 필요 |

### 3.4 그룹 (ADM-03) — `groups.manage`

| 함수 | 인자 |
|---|---|
| `admin_list_groups` | `status`, `q` |
| `admin_upsert_group` | `id?`, `name`, `aliases[]`, `group_type`, `status`, `memo`, `subgroups:[{id?, name, sort_order}]` (새 그룹일 때 함께) |
| `admin_import_groups` | `rows:[{row, name, group_type, subgroups[], aliases[], status, memo}]`, `dry_run` → 줄마다 `new` / `exists` / `invalid`(사유). `dry_run=false`면 new 줄만 등록하고 `added` 반환. 이미 있는 그룹은 바꾸지 않음. 500줄까지 |
| `admin_add_subgroups` | `group_id`, `names[]` |
| `admin_remove_subgroup` | `subgroup_id` → 기록 있으면 숨김, 없으면 삭제. 반환 `hidden` / `deleted` |
| `admin_delete_group` | `group_id` → 기록 있으면 `closed`(종료·숨김), 없으면 반·일정과 함께 삭제. 반환 `hidden` / `deleted` |

그룹 범위가 `selected`인 계정은 그룹·반·일정 변경, 일정 목록, 통계를 맡은 그룹 안에서만 쓸 수 있다 (범위 밖이면 `FORBIDDEN`). 개인 기록 통계는 전체 범위 계정만 본다.
| `admin_restore_subgroup` | `subgroup_id` |

### 3.5 일정 (ADM-04, INS-02)

| 함수 | 권한 | 인자 |
|---|---|---|
| `admin_list_schedules` | schedules.view | `from`, `to`, `instructor_id?`, `group_ids[]?` → 일정 + 연결 기록 수·승인 대기 수. 강사는 내 일정만 |
| `admin_upsert_schedule` | schedules.manage | `id?`, `date`, `start_time`, `end_time`, `group_id`, `subgroup_id?`, `place`, `instructor_id?`, `memo` |
| `admin_delete_schedule` | schedules.manage | `id` (연결 기록은 연결만 끊김) |
| `admin_preview_schedule_import` / `admin_import_schedules` | schedules.manage | 엑셀 행 → 미리보기(없는 그룹·강사, 시간 겹침) / 등록 |

### 3.6 참가자 (ADM-06) — `members.manage`

| 함수 | 인자 |
|---|---|
| `admin_list_members` | `q`(이름·닉네임·연락처 3자리 이상), `page`, `page_size` → `{ total, rows: [{ id, name, nickname, phone, phone_owner, gender, birth_date, group_name, activity_count, must_change_password, has_login, … }] }` |
| `admin_reset_member_password` | `member_id` → `{ temp_password, expires_at }` (8자, 한 번만 보여 준다, 3일 유효). 예전 앱 토큰까지 그 회원의 모든 로그인을 끊고, 다음 로그인 때 새 비밀번호를 정하게 한다. 작업 기록에 남김 |
| `admin_merge_members` | `keep_id`, `merge_id` → merge 회원 기록을 keep으로 옮기고 merged 처리 (#70) |
| `admin_withdraw_member` | `member_id`, `reason` (#72) |

### 3.7 설정 (ADM-07) — `settings.manage`

| 함수 | 인자 |
|---|---|
| `admin_list_categories` / `admin_upsert_category` | `id?`, `code`, `name`(≤6자), `sort_order`, `is_wide`, `is_active` (사용 중 8개 초과 시 오류) |
| `admin_set_category_value` | `category_id`, `carbon_kg_per_item`, `effective_from` |
| `admin_reorder_categories` | `ids[]` |
| `admin_list_zero_items` / `admin_upsert_zero_item` | `id?`, `code`, `name`, `sort_order`, `is_active`, `guide_text`, `example_photo_path`, `daily_limit` |
| `admin_set_zero_item_value` | `item_id`, `points`, `carbon_kg`, `effective_from` |
| `admin_list_missions` / `admin_set_mission` | `month`, `item_id`, `title`, `bonus_points` |
| `admin_get_settings` / `admin_set_setting` | `key`, `value`, `effective_from` (`photo.guide_mode`는 사용 중인 사진 안내 방식 코드만) |
| `admin_upsert_photo_guide` | `code?`(없으면 새로), `name`, `description`, `camera_text`(앱 촬영 화면 문구), `box_text?`(사진 가운데 칸, 비우면 없음), `is_active`. 지금 쓰는 방식은 끌 수 없음 |
| `admin_delete_photo_guide` | `code`. 지금 쓰는 방식이나 기록에 쓰인 방식은 `IN_USE` |
| `admin_upsert_card_template` | (실제 1차) `activity_type`, `name`, `background_path`, `layout`, `is_active` |

### 3.8 계정·권한 (ADM-08) — `accounts.manage`

| 함수 | 인자 |
|---|---|
| `admin_me` | (모든 계정) → 이름, 실제 권한 목록, 담당 그룹 |
| `admin_list_accounts` | — |
| `admin_invite` | `email`, `name`, `phone?`, `template_id`, `group_scope`, `group_ids[]` (Edge Function `admin-invite`: 초대 메일) |
| `admin_update_account` | `id`, `template_id`, `extra_permissions[]`, `removed_permissions[]`, `group_scope`, `group_ids[]`, `is_active` (최소 2명 보호) |
| `admin_list_templates` / `admin_upsert_template` | `id?`, `name`, `permissions[]` (기본 템플릿 이름·삭제 불가) |

### 3.9 작업 기록 (ADM-09) — `audit.view`

| 함수 | 인자 |
|---|---|
| `admin_list_audit` | `from`, `to`, `actor_id?`, `action_prefix?`, `page` |
| `admin_log_login` | (로그인 직후 관리자 웹이 호출, 모든 계정) |

---

## 4. Public API (순위 사이트)

| 함수 | 인자 | 반환 |
|---|---|---|
| `public_ranking` | App API §2.8과 같음 | 같음 |
| `public_group_search` | `q` | [{id, name}] (#100) |

- App API `/v1/ranking`과 순위 사이트는 같은 DB 함수를 쓴다.
- 최종 승인 기록만. 회원 ID·성별·출생연도는 반환하지 않는다.
- 이름 가림 규칙: 2자 → `김*`, 3자 → `김*준`, 4자 이상 → 첫·끝 글자와 사이 홀수 위치만 남김 (`초*발*국`).

---

## 5. 계약 테스트

- `supabase/functions/app-api/contract.test.ts`: §2의 모든 성공·오류 경우를 실제 서버 주소에 대고 확인.
- 업체가 서버를 새로 만들면 이 테스트를 전부 통과해야 인수 완료.
