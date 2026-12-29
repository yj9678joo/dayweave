# 데이위브 ERD 설계

[개발 스택](01-development-stack.md) · [개발 로드맵](02-development-roadmap.md) · [API 명세서](03-api-spec.md) · **ERD 설계** · [화면 설계](05-screen-design.md)

[출시 계획](dayweave-ios-launch-plan.md) · [WBS](dayweave-implementation-wbs.md) · [베타 운영](beta-operations.md)

[PostgreSQL 마이그레이션](../supabase/migrations/202612110001_calendar.sql)과 [SQLite 저장소](../mobile/src/features/sync/store.ts)를 기준으로 작성했다. 서버는 계정·권한과 변경 버전을 관리하고, 기기는 개인 기록과 미전송 변경을 보관한다. 두 저장소는 [API-02](03-api-spec.md#api-02)로 동기화한다.

<a id="server"></a>
## PostgreSQL 관계도

[WBS 02](02-development-roadmap.md#wbs-02) · [WBS 07](02-development-roadmap.md#wbs-07) · [초대·연결 API](03-api-spec.md#api-03) · [공동 약속 API](03-api-spec.md#api-05)

`auth_users`는 Supabase의 `auth.users`를 나타낸다. 나머지 테이블은 `public` 스키마에 있다. 여러 열에 PK가 있으면 복합 기본 키다. 선은 실제 외래 키를 나타낸다.

```mermaid
erDiagram
    auth_users ||--o{ entries : owner
    auth_users ||--o{ receipts : owner
    auth_users ||--o| invites : owner
    auth_users ||--o| partners : member
    auth_users ||--o| partners : peer
    auth_users ||--o{ appointments : a
    auth_users ||--o{ appointments : b

    auth_users {
        uuid id PK
    }
    entries {
        uuid owner PK, FK
        uuid id PK
        integer revision
        jsonb body "nullable"
    }
    receipts {
        uuid owner PK, FK
        uuid mutation PK
        integer revision
    }
    invites {
        uuid code PK
        uuid owner FK, UK
        timestamptz expires
    }
    partners {
        uuid member PK, FK
        uuid peer FK, UK
    }
    appointments {
        uuid id PK
        uuid a FK
        uuid b FK
        date day
        text title
    }
    ocr_usage {
        date month PK
        integer used
    }
```

| 테이블 | 한 행의 의미 | 제약과 변경 경로 |
|---|---|---|
| `entries` | 한 계정의 개인 기록 한 건 | `(owner,id)`로 식별한다. 최초 버전은 1이다. `apply_entry`가 성공할 때마다 버전을 올린다. `body IS NULL`은 삭제 표시다. |
| `receipts` | 성공한 변경 한 건의 결과 버전 | `(owner,mutation)`을 재사용하면 이전 버전을 반환한다. 항목 ID를 저장하지 않으므로 `entries`와 직접 연결되지 않는다. |
| `invites` | 발급자별 가장 최근 초대 | `code`는 자동 생성 UUID다. 소유자는 고유하며 만료 기본값은 발급 후 1일이다. 재발급은 기존 행을 갱신한다. |
| `partners` | 본인에서 상대를 향한 연결 한 방향 | `member` 기본 키, `peer` 고유 키, `member <> peer`. `join_pair`가 A→B, B→A 두 행을 함께 저장한다. 양방향 대칭은 함수가 관리한다. |
| `appointments` | 두 계정의 공동 약속 | ID는 UUID 자동 생성, `day`는 날짜, `title`은 앞뒤 공백 제거 후 길이 1 이상이다. 참여자 두 명은 각각 사용자를 참조한다. 현재 연결 관계는 RLS로 검사한다. |
| `ocr_usage` | 프로젝트 전체의 월별 예약량 | `month`가 월의 첫날이다. 계정별 식별자를 저장하지 않는다. [예약 규칙](#usage) |

`entries.body`를 제외한 위 서버 업무 테이블의 열은 모두 필수다. 사용자 외래 키는 모두 `ON DELETE CASCADE`다. `apply_entry`는 사용자 단위 트랜잭션 잠금을 얻고 영수증 확인 → 버전 대조 → 기록과 영수증 저장 순으로 실행한다.

<a id="entry"></a>
## 개인 기록 본문

[WBS 04](02-development-roadmap.md#wbs-04) · [06](02-development-roadmap.md#wbs-06) · [08](02-development-roadmap.md#wbs-08) · [Entry 타입과 검증](../mobile/src/shared/domain.ts) · [저장 API](03-api-spec.md#api-02)

`entries.body`의 JSON 객체와 SQLite `payload`의 JSON 문자열은 같은 Entry를 나타낸다. 아래 필수 여부는 앱 타입 기준이다. 서버 RPC는 삭제 외에 객체 여부와 `kind`를 검사한다. 날짜·제목·시간의 형식 검증은 앱이 담당한다.

| 필드 | 타입·기본값 | 의미 |
|---|---|---|
| `kind` | 필수 문자열 | `event` 일정, `shift` 근무, `todo` 투두, `countdown` 디데이, `journal` 하루 기록, `code` 근무 코드 |
| `date` | 필수 `YYYY-MM-DD` | 기기 기준 달력 날짜. 투두 기한·디데이 기준일에도 사용한다. 코드도 날짜를 가지며 달력 표시에서 제외한다. |
| `title` | 필수 문자열 | 공백뿐인 값은 거절한다. 하루 기록은 ‘하루 기록’, 근무 코드는 예를 들어 `N`을 쓴다. |
| `start`, `end` | 필수 문자열, 기본 `""` | 둘 다 비우면 종일이다. 시간 지정 시 서로 다른 `HH:MM` 두 값이 필요하다. 종료가 더 이르면 익일까지 표시한다. |
| `repeat` | 필수 문자열, 기본 `none` | `daily`, `weekly`, `monthly`. 시작일 이전은 제외하고 매월 같은 일자가 없는 달은 건너뛴다. |
| `visibility` | 필수 문자열, 기본 `private` | `busy` 또는 `detail`로 공유한 일정·근무만 상대 조회에 포함한다. |
| `done`, `remind`, `imported` | 선택 boolean | 각각 투두 완료, 기기 시작 알림, 근무표 가져오기 출처다. |
| `mood`, `intensity` | 선택 문자열 | 하루 기록의 기분과 근무 강도. 상대 조회에서 제외한다. |

앱은 하루 기록은 날짜로, 근무 코드는 제목으로 기존 항목을 찾는다. 이 규칙은 서버의 고유 제약에 포함되지 않는다. 근무표 등록 시 코드의 제목과 시각을 근무에 복사한다. 기존 근무와 코드 사이에 외래 키는 없다. 같은 달의 `imported=true`인 항목을 날짜로 비교하고 변경이 없으면 건너뛴다. 기존 가져오기 항목의 칸을 비우면 삭제 후보가 된다. 직접 만든 약속은 비교 대상에서 제외한다.

<a id="local"></a>
## SQLite 관계도와 동기화

[WBS 05](02-development-roadmap.md#wbs-05) · [API-02](03-api-spec.md#api-02) · [재시도 테스트](../mobile/tests/calendar.cjs)

`calendar-{owner}.db`에서 `owner`는 사용자 UUID 또는 `local`이다. 파일마다 WAL 모드로 세 테이블을 만든다. 아래 점선은 앱이 `id`로 연결하는 논리 관계다. SQLite에는 외래 키 선언이 없다.

```mermaid
erDiagram
    items ||..o{ queue : changes
    items ||..o| conflicts : conflict
    items {
        TEXT id PK
        TEXT payload "nullable"
        INTEGER rev
    }
    queue {
        INTEGER seq PK "autoincrement"
        TEXT id
        TEXT mutation UK
        TEXT payload "nullable"
    }
    conflicts {
        TEXT id PK
        TEXT payload "nullable"
        INTEGER rev
    }
```

| 단계 | 기기 상태 변화 |
|---|---|
| 편집·가져오기 | 한 트랜잭션에서 `items`에 최신 본문을 쓰고 `queue`에 각 변경의 본문과 새 UUID를 추가한다. 신규 `rev`는 0이다. 도중에 실패하면 일괄 저장 전체를 되돌린다. |
| 전송 | 충돌 중인 ID는 건너뛰고 `seq` 순서로 처리한다. `items.rev`를 서버의 `base_revision`으로, `queue.mutation`을 `mutation_id`로 보낸다. |
| 성공·응답 유실 | 성공하면 `items.rev`를 갱신하고 응답받은 `seq`만 제거한다. 응답이 없으면 같은 변경 ID로 다시 시도한다. |
| 충돌 | `items`에 내 최신 값, `conflicts`에 서버 본문과 버전을 보존한다. 어느 쪽도 삭제를 뜻하는 null일 수 있다. |
| 선택 | 해당 ID의 대기열과 충돌을 정리하고 서버 본문·버전을 기준으로 삼는다. 내 변경 유지 시 로컬 값을 새 변경 ID로 다시 등록한다. |
| 서버 조회 | 대기열에 없는 ID만 갱신한다. `payload IS NULL`인 항목은 달력 목록에서 숨긴다. 상대 일정과 공동 약속은 기기 DB에 저장하지 않는다. |

<a id="access"></a>
## 서버 접근 권한

[권한 테스트](../supabase/tests/database/calendar.test.sql) · [상대 조회 API](03-api-spec.md#api-04)

6개 업무 테이블 모두 RLS를 활성화한다. 익명 사용자에게 직접 접근 권한을 부여하지 않는다.

| 대상 | 로그인 사용자의 직접 접근 | 함수와 공개 범위 |
|---|---|---|
| `entries` | `owner=auth.uid()`인 행만 SELECT | 본인 쓰기는 `apply_entry`. 상대는 `shared_schedule`을 통해 날짜·시작·종료·반복·제목만 받는다. `busy` 제목은 ‘바쁨’이다. |
| `receipts`, `invites` | 없음 | 각각 변경 처리 함수와 초대·연결 함수에서 관리한다. |
| `partners` | `member=auth.uid()`인 행만 SELECT | `join_pair`와 `leave_pair`가 관계를 변경한다. |
| `appointments` | 현재 연결 쌍과 참여자 두 명이 일치하면 양방향 SELECT·INSERT·DELETE, UPDATE는 `day`와 `title`만 | 기존 행과 변경 후 행 모두 연결 조건을 검사한다. |
| `ocr_usage` | 없음 | 서버 서비스 역할만 `reserve_ocr`를 호출한다. |

<a id="usage"></a>
## OCR 월간 예약

[WBS 09](02-development-roadmap.md#wbs-09) · [API-06](03-api-spec.md#api-06)

`America/Los_Angeles` 기준으로 월을 계산한다. 첫 요청은 2단위를 기록한다. 이후 기존 값이 898 이하일 때에만 날짜 머리글과 본인 행에 해당하는 2단위를 더한다. 900에 도달하면 다음 요청은 거절한다. 외부 호출 전에 예약하므로 호출 실패 후에도 예약량이 남는다. 사진과 OCR 원문을 보관하는 테이블은 없다.

<a id="deletion"></a>
## 삭제와 복구 검증

[WBS 10](02-development-roadmap.md#wbs-10) · [API-07](03-api-spec.md#api-07) · [백업 스크립트](../scripts/backup.cjs) · [복원 절차](beta-operations.md)

| 작업 | 검증할 결과 |
|---|---|
| 개인 기록 삭제 | 서버 행과 증가한 버전이 남고 본문은 null이다. 다른 기기에서 동기화한 뒤 목록에서 사라진다. |
| 연결 해제 | 양방향 연결, 요청자 발급 초대와 참여 중인 공동 약속이 삭제된다. 각자의 개인 기록은 유지된다. |
| 로그아웃 | 기기에 남은 미전송 건을 확인한다. 삭제 후 로그아웃을 선택하면 해당 계정의 세 테이블을 비우고 기기 알림을 정리한다. |
| 탈퇴 | 사용자 삭제 시 개인 기록·영수증·발급 초대·양방향 연결·참여 약속이 연쇄 삭제된다. 상대 개인 기록과 월별 OCR 합계는 유지된다. |
| 복원 시험 | 암호화한 `auth`·`public` 백업을 분리한 빈 DB에 복원한다. 계정별 건수, 삭제 표시와 버전, 양방향 연결, 상대 공개 범위가 원본과 일치하는지 확인한다. |
