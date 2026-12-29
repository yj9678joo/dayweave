# 데이위브 API 명세서

[개발 스택](01-development-stack.md) · [개발 로드맵](02-development-roadmap.md) · **API 명세서** · [ERD 설계](04-erd.md) · [화면 설계](05-screen-design.md)

[출시 계획](dayweave-ios-launch-plan.md) · [WBS](dayweave-implementation-wbs.md) · [베타 운영](beta-operations.md)

## 호출 규칙

이 명세는 [모바일 클라이언트](../mobile/src/shared/backend.ts)가 사용하는 Supabase SDK 호출과 [DB 함수](../supabase/migrations/202612110001_calendar.sql), [Edge Functions](../supabase/functions/)의 계약을 기술한다. 기준 주소는 `EXPO_PUBLIC_SUPABASE_URL`이다. 기기 전용 모드는 아래 서버 호출을 생략한다.

| 종류 | SDK와 경로 | 응답 처리 |
|---|---|---|
| 인증 | `auth.*` | SDK가 세션을 관리한다. 로그인 전에는 사용자 세션이 필요 없다. |
| 테이블 | `from(name)` → `/rest/v1/{name}` | 인증된 사용자에게 [RLS](04-erd.md#access)를 적용한다. 읽기는 선택 열만, 쓰기는 이 앱에서 반환 행을 요청하지 않는다. |
| SQL 함수 | `rpc(name, args)` → `POST /rest/v1/rpc/{name}` | 매개변수 이름을 JSON 키로 사용한다. 인자가 없으면 `{}`. `void` 함수는 오류 여부로 성공을 판정한다. |
| Edge Function | `functions.invoke(name, { body })` → `POST /functions/v1/{name}` | JSON 요청과 성공 응답. 함수가 직접 반환하는 오류 본문은 텍스트다. |

SDK가 공개 키(`apikey`)와 로그인 후 사용자 토큰(`Authorization: Bearer …`)을 전달한다. SDK의 `error`를 먼저 확인한다. 조회 결과가 비어 있을 때는 조건과 접근 범위를 함께 확인한다. 쓰기 결과가 모호하면 조회로 확인한다. [공통 함수 처리기](../supabase/functions/_shared/auth.ts)는 POST 이외에 405, 토큰 누락·만료에 401, 처리 중 예외에 502를 반환한다. SQL 오류와 동기화 충돌에는 이 HTTP 규칙을 적용하지 않는다.

<a id="api-01"></a>
## API-01 · 로그인과 세션

[WBS 03](02-development-roadmap.md#wbs-03) · [계정별 파일](04-erd.md#local)

1. `appleCredential()`이 생성한 UUID를 SHA-256으로 해시해 Apple에 보낸다. `identityToken`이 없으면 로그인 오류를 표시한다.
2. `auth.signInWithIdToken({ provider: "apple", token: identityToken, nonce })`에 원래 nonce를 전달한다. `onAuthStateChange`의 `session.user.id`가 캘린더 소유자다. 세션은 SecureStore에 보관한다.
3. `auth.signOut({ scope: "local" })` 성공 후 해당 계정의 기기 기록·대기열·충돌과 앱 알림을 정리한다. 서버 계정 삭제는 [API-07](#api-07)에서 처리한다.

<a id="api-02"></a>
## API-02 · 개인 기록 저장과 조회

[WBS 04](02-development-roadmap.md#wbs-04) · [05](02-development-roadmap.md#wbs-05) · [06](02-development-roadmap.md#wbs-06) · [08](02-development-roadmap.md#wbs-08) · [Entry 필드](04-erd.md#entry) · [동기화 코드](../mobile/src/features/sync/store.ts)

### POST /rest/v1/rpc/apply_entry

| 필드 | 타입 | 의미 |
|---|---|---|
| `entry_id` | UUID | 계정 안에서 안정적인 항목 ID. 편집·삭제 시 재사용 |
| `mutation_id` | UUID | 변경 한 건의 ID. 동일 요청 재시도 때만 재사용 |
| `base_revision` | integer | 마지막으로 확인한 서버 버전. 신규는 0 |
| `payload` | Entry 또는 null | 전체 기록으로 교체. null이면 삭제 표시 |
| `expected_owner` | UUID | 앱은 파일 소유자를 명시한다. SQL 기본값은 `auth.uid()` |

예를 들어 2월 29일 야간 근무를 처음 저장할 때 앱은 다음 요청을 보낸다.

```json
{
  "entry_id": "30000000-0000-4000-8000-000000000001",
  "mutation_id": "40000000-0000-4000-8000-000000000001",
  "base_revision": 0,
  "expected_owner": "00000000-0000-4000-8000-000000000011",
  "payload": {
    "kind": "shift", "date": "2028-02-29", "title": "N",
    "start": "22:00", "end": "07:00", "repeat": "none",
    "visibility": "private", "imported": true
  }
}
```

| 결과 | 서버 응답과 클라이언트 처리 |
|---|---|
| 최초 성공 | `{"revision":1}`. 기기 버전을 갱신하고 해당 전송 건만 제거한다. |
| 응답 유실 후 재시도 | 같은 소유자·변경 ID의 최초 성공 버전을 반환한다. 다른 항목이나 변경에 같은 ID를 쓰면 이전 결과가 반환된다. |
| 버전 불일치 | `{"conflict":true,"revision":2,"body":null}`은 서버에서 삭제된 예다. 본문은 Entry일 수도 있다. 해당 ID 전송을 보류하고 다른 ID는 계속 처리한다. |
| SQL 오류 | 계정 불일치 시 `login required`, 잘못된 객체·종류는 `invalid entry`. 오류 시 대기열을 유지한다. |

### GET /rest/v1/entries

`select=id,body,revision`, `owner=eq.{owner}`, `order=id.asc`로 조회한다. 0~499부터 500행씩 읽고 500행 미만이면 종료한다. 대기 중인 ID를 건너뛰고 서버 버전이 기기 버전 이상인 항목을 반영한다. 삭제 표시도 조회한다. 기기 저장 직후 온라인일 때, 재연결, 앱 활성화, 활성 중 30초 간격, 수동 동기화 시 실행한다.

월간 근무표도 기기에 한 번 저장한 뒤 변경 건마다 위 RPC를 호출한다. 중간에 연결이 끊기면 아직 응답받지 못한 건부터 재개한다. [로컬 트랜잭션과 충돌 선택](04-erd.md#local)

<a id="api-03"></a>
## API-03 · 초대와 연결

[WBS 07](02-development-roadmap.md#wbs-07) · [관계 제약](04-erd.md#server) · [공유 클라이언트](../mobile/src/screens/sharing/Pair.tsx)

| 호출 | 입력 | 성공과 실패 |
|---|---|---|
| `GET /rest/v1/partners` | `select=peer`, `member=eq.{owner}` | `maybeSingle()` 결과는 `{peer: UUID}` 또는 null |
| `POST /rest/v1/rpc/new_invite` | `{}` | UUID 문자열. 재발급 시 이전 코드를 교체하고 만료를 1일 뒤로 갱신 |
| `POST /rest/v1/rpc/join_pair` | `{ticket: UUID}` | void. 양방향 연결과 초대 정리를 한 트랜잭션으로 실행. 만료·재사용·본인 초대는 `invalid invite`, 기존 연결과 중복 시 고유 제약 오류 |
| `POST /rest/v1/rpc/leave_pair` | `{}` | void. 본인이 참여한 공동 약속, 양방향 연결, 본인 발급 초대를 삭제 |

<a id="api-04"></a>
## API-04 · 상대 일정

[WBS 07](02-development-roadmap.md#wbs-07) · [공개 규칙](04-erd.md#access)

`POST /rest/v1/rpc/shared_schedule`에 `{}`를 보낸다. 연결이 없거나 공개된 일정이 없으면 `[]`를 반환한다. 날짜 필터는 앱이 반복과 야간 규칙을 적용해 처리한다. `busy`인 근무의 응답 예시는 다음과 같다.

```json
[{
  "id": "30000000-0000-4000-8000-000000000002",
  "body": {
    "date": "2028-02-29", "start": "22:00", "end": "07:00",
    "repeat": "none", "title": "바쁨"
  }
}]
```

`detail`에서는 실제 제목을 반환한다. 위 다섯 본문 필드만 사용하며 `kind`, 감정, 강도 등 개인 필드를 요구하지 않는다. 앱은 표시 판정 시 `kind: "event"`를 덧붙인다.

<a id="api-05"></a>
## API-05 · 공동 약속

[WBS 07](02-development-roadmap.md#wbs-07) · [appointments](04-erd.md#server)

기본 경로는 `/rest/v1/appointments`다. 현재 연결된 양쪽에만 허용한다. 상대·우리 탭에서 API-03의 연결 조회, API-04, 약속 조회를 함께 실행한다. 진입·변경 성공 직후와 10초마다 다시 읽는다.

| 메서드 | 조건 또는 본문 | 결과 |
|---|---|---|
| GET | `select=id,day,title`, `day=eq.{YYYY-MM-DD}` | `{id: UUID, day: string, title: string}[]` |
| POST | `{a: 본인 UUID, b: 상대 UUID, day: 날짜, title: 제목}` | 서버에서 ID 생성. 공백뿐인 제목 거부 |
| PATCH | `id=eq.{id}`, `{day: 날짜, title: 제목}` | 날짜·제목만 갱신 가능 |
| DELETE | `id=eq.{id}` | 대상 약속 삭제 |

약속 쓰기에는 개인 기록 대기열이나 변경 ID가 없다. 생성 응답 유실 시 해당 날짜를 다시 조회해 중복 여부를 확인한다.

<a id="api-06"></a>
## API-06 · 사진 근무표 인식

[WBS 09](02-development-roadmap.md#wbs-09) · [10](02-development-roadmap.md#wbs-10) · [사용량](04-erd.md#usage) · [인식 함수](../supabase/functions/recognize-roster/index.ts)

`POST /functions/v1/recognize-roster`에 `{images: [날짜 머리글, 본인 행], days: 정수}`를 보낸다. 두 이미지는 같은 가로 범위의 JPEG를 Base64로 인코딩한 문자열이다. 빈 문자열은 허용하지 않으며 합계 최대 5,500,000자, `days`는 28~31이다.

함수는 서비스 역할로 `reserve_ocr()`를 호출하고 허용되면 Google Vision `DOCUMENT_TEXT_DETECTION`을 요청한다. 날짜 머리글 중심과 가까운 열에 인식 문자를 배치한다. 성공 시 `values`는 해당 월 길이의 문자열 배열이고 첫 원소가 1일이다. 28일인 월의 예시는 다음과 같다.

```json
{"values":["N","","OFF","D","","","N","N","","","D","D","","","N","","OFF","","D","","","N","","","D","","","OFF"]}
```

| HTTP | 원인 | 복구 방법 |
|---|---|---|
| 400 | 이미지 개수·길이 또는 일수 오류 | 월과 전송 범위 재확인 |
| 422 | 날짜 누락·역순, 빈 행, 여러 사람의 행 | 머리글과 한 사람의 행을 다시 선택 |
| 429 | 월별 예약 한도 도달 | 수동·CSV로 계속 진행 |
| 503 | 서버 OCR 키 미설정 | 서버 설정 확인 전 수동·CSV 사용 |
| 502 | 외부 처리 실패 등 | 이미 예약된 사용량을 고려해 재시도 여부 결정 |

인식 결과는 [근무표 모듈](../mobile/src/screens/roster/Roster.tsx)의 편집값으로만 사용한다. 확정 후 [API-02](#api-02)로 기록을 전송한다.

<a id="api-07"></a>
## API-07 · 계정 삭제

[WBS 10](02-development-roadmap.md#wbs-10) · [삭제 범위](04-erd.md#deletion) · [삭제 함수](../supabase/functions/delete-account/index.ts)

`POST /functions/v1/delete-account`에 Apple 재인증으로 받은 `{"code":"<authorizationCode>"}`를 보낸다. 서버에서 코드를 교환하고 Apple ID 토큰을 검증한다. 현재 계정의 Apple 식별자와 일치하면 Apple 토큰 철회 후 Supabase 사용자를 삭제한다. 성공 응답은 `{"deleted":true}`다.

코드 누락·교환 실패는 400, 계정 불일치는 403이다. 재인증 시 현재 계정을 확인한다. 철회·서버 삭제·기기 정리는 각각 실행되므로 실패 시 어느 단계까지 완료됐는지 확인한다. 검증 시 기존 세션의 접근, 상대의 공유 조회, 기기의 잔여 기록과 알림을 각각 점검한다.
