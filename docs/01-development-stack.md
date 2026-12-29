# 데이위브 개발 스택

**개발 스택** · [개발 로드맵](02-development-roadmap.md) · [API 명세서](03-api-spec.md) · [ERD 설계](04-erd.md) · [화면 설계](05-screen-design.md)

[출시 계획](dayweave-ios-launch-plan.md) · [WBS](dayweave-implementation-wbs.md) · [베타 운영](beta-operations.md)

한국어 iPhone 베타의 개발 환경과 기능별 구현 위치를 정리한다. 사용자는 한 달 근무표를 등록하고 한 명과 공개 일정을 비교해 공동 약속을 잡는다. 그룹 공유, Android 출시, 외부 캘린더 연동은 후속 범위다.

## 문서 사용법

작업을 시작할 때 [로드맵의 WBS 표](02-development-roadmap.md#work)에서 해당 번호와 선행 조건을 찾는다. 서버와 주고받는 데이터는 API 번호로 추적한다. 저장 구조와 권한은 ERD에서 확인한다. 화면 설계 문서는 추후 작성한다.

예를 들어 사진 인식 결과가 하루씩 밀리면 [WBS 09](02-development-roadmap.md#wbs-09) → [이미지 자르기](../mobile/src/screens/roster/PhotoRows.tsx) → [API-06 날짜 배열](03-api-spec.md#api-06) → [변경 비교](../mobile/src/shared/domain.ts) → [ERD의 개인 기록](04-erd.md#entry) 순서로 확인한다. 전송한 두 영역의 가로 범위, 배열의 첫 원소, 저장한 날짜를 같은 샘플로 대조한다.

변경 시에는 아래 기준으로 관련 문서를 함께 검토한다. 이미 배포한 앱이 읽을 수 있는 서버 변경을 먼저 적용한다.

| 변경 대상 | 함께 확인할 내용 |
|---|---|
| SDK·빌드 도구 | 이 문서의 버전과 설치 절차, CI 실행 환경, 베타 운영 절차 |
| 입력값·화면 상태 | 앱의 진입·취소·오류 처리, API 필드, 기존 저장 데이터 호환성 |
| SQL·서버 함수 | ERD의 키·권한·삭제 규칙, API 입출력과 실패 처리, 영향받는 화면 |
| 검증 결과·범위 | 로드맵의 해당 WBS 행과 증빙. 목표나 완료 조건 변경 시 원본 계획서와 WBS도 검토 |

<a id="stack"></a>
## 기술 구성

버전은 저장소의 선언값 또는 고정값이다. 실제 의존성 설치는 [잠금 파일](../mobile/package-lock.json)을 따른다.

| 영역 | 선택한 기술 | 역할과 구현 위치 |
|---|---|---|
| 개발 환경 | Windows PowerShell, Git, Node.js 22.17.0, npm | [.nvmrc](../.nvmrc)와 [package.json](../mobile/package.json)의 Node 버전을 맞춘다. |
| 앱 | Expo SDK 58, React Native 0.88.2, React 19.3.0, TypeScript ~6.0.3 | [Expo Router 진입점](../mobile/src/app/index.tsx)이 [로그인 화면](../mobile/src/screens/sign-in/SignInScreen.tsx) 또는 [캘린더 화면](../mobile/src/screens/calendar/CalendarScreen.tsx)을 연다. [앱 설정](../mobile/app.json)은 iPhone 세로·라이트 모드다. |
| 개인 일정 | expo-sqlite, expo-crypto, NetInfo | [저장소](../mobile/src/features/sync/store.ts)가 계정별 SQLite 파일과 변경 이력을 관리한다. [날짜 규칙](../mobile/src/shared/domain.ts)은 UI와 테스트가 함께 사용한다. |
| 인증 | expo-apple-authentication, expo-secure-store, @supabase/supabase-js ^2.120.0 | [Apple 로그인](../mobile/src/features/auth/appleSignIn.ts)과 [Supabase 세션 저장·갱신](../mobile/src/shared/backend.ts)을 사용한다. |
| 서버 | Supabase Auth, PostgreSQL 15(로컬), RLS, SQL RPC, Deno Edge Functions | [SQL 마이그레이션](../supabase/migrations/202612110001_calendar.sql)에서 행별 접근 권한과 동시 쓰기를 제어한다. [서버 함수](../supabase/functions/)가 외부 인증과 OCR을 처리한다. |
| 가져오기 | expo-document-picker, expo-file-system, expo-image-picker, expo-image-manipulator | [CSV 파서](../mobile/src/features/roster/rosterRows.ts)는 기기에서 실행한다. [사진 선택](../mobile/src/screens/roster/PhotoRows.tsx) 후 두 영역을 서버를 통해 Google Cloud Vision으로 보낸다. |
| 알림 | expo-notifications | [알림 모듈](../mobile/src/features/reminders/reminders.ts)이 기기의 예약과 현재 일정을 대조한다. |
| 검증·배포 | ESLint 9, tsc, node:test, Docker Desktop, Supabase CLI, GitHub Actions, EAS | [CI](../.github/workflows/checks.yml)는 Ubuntu에서 앱과 DB를 검사한다. [EAS](../mobile/eas.json)는 개발·스토어 빌드와 제출을 담당한다. |

현재 [근무표 등록](../mobile/src/screens/roster/Roster.tsx)은 수동 입력·CSV·사진 인식을 지원한다. CSV는 최대 1,000,000바이트이며 첫 행에 1일부터 말일까지의 날짜가 한 번씩 있어야 한다. 계획서의 XLSX 직접 파싱과 근무 코드별 별도 명칭은 현재 구현에 없다. [WBS 08](02-development-roadmap.md#wbs-08)에서 실사용 샘플과 대조한다.

<a id="ui"></a>
## UI 라이브러리 검토

**shadcn/ui + Tailwind CSS + Lucide React**의 컴포넌트 구성과 스타일 규칙을 참고한다. 현재 iPhone 앱은 [React Native 기본 컴포넌트와 StyleSheet](../mobile/src/shared/ui.tsx)를 사용한다. 아래 조합을 네이티브 도입 후보로 선정했으며, 아직 앱 의존성에 추가하지 않았다.

| 검토 대상 | iPhone 앱 적용안 | 판단 근거 |
|---|---|---|
| shadcn/ui | React Native Reusables에서 필요한 컴포넌트만 가져와 프로젝트에서 관리 | shadcn/ui의 공식 템플릿은 웹 중심이다. React Native Reusables는 같은 방식으로 네이티브 컴포넌트를 제공하는 별도 프로젝트다. [shadcn/ui](https://ui.shadcn.com/docs/installation) · [React Native Reusables](https://github.com/founded-labs/react-native-reusables) |
| Tailwind CSS | NativeWind를 통해 React Native 스타일에 유틸리티 클래스 적용 | 표준 Tailwind CSS는 웹을 대상으로 한다. 네이티브 적용에는 Metro 설정과 호환되는 의존성 조합이 필요하다. [Expo 가이드](https://docs.expo.dev/guides/tailwind/) · [NativeWind 설치](https://www.nativewind.dev/docs/getting-started/installation) |
| Lucide React | `lucide-react-native`와 `react-native-svg` 조합으로 필요한 아이콘만 가져오기 | 웹용 `lucide-react`는 인라인 SVG를 렌더링한다. 네이티브 패키지는 `react-native-svg`를 사용한다. [React](https://lucide.dev/guide/react) · [React Native](https://lucide.dev/guide/react-native/getting-started) |

**도입 판단 기준**은 공통 버튼 하나에 아이콘과 스타일을 적용한 뒤 Expo SDK 58에서 iOS 번들, 개발 빌드, 기기 터치·접근성 상태가 모두 통과하는 것이다. 설치된 Expo의 권장 `react-native-svg` 버전은 15.16.0이다. NativeWind 설치 가이드의 SDK 57 예시만으로 SDK 58 호환성을 확정할 수 없어 버전 선택은 빌드 검증 시 결정한다. [WBS 01](02-development-roadmap.md#wbs-01) · [WBS 03](02-development-roadmap.md#wbs-03)

<a id="environment"></a>
## 실행 모드와 계정 준비

| 모드 | 준비할 값 또는 계정 | 사용할 수 있는 기능 |
|---|---|---|
| 기기 전용 | 개발 중 Supabase 공개 변수 중 하나라도 없을 때 자동 진입 | 개인 기록, 수동·CSV 등록, 로컬 알림. `calendar-local.db`에 저장한다. |
| 계정 연결 | [환경변수 예시](../mobile/.env.example)의 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` 및 Apple 로그인 설정 | 사용자 UUID별 저장과 동기화. 네트워크가 끊겨도 개인 편집은 가능하다. 공유와 사진 인식에는 연결이 필요하다. |
| 서버 함수 | Supabase의 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`와 함수별 비밀값 | OCR은 `GOOGLE_VISION_API_KEY`, 탈퇴는 `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`를 사용한다. 관리 키와 외부 서비스 비밀값은 서버에만 설정한다. |

기기 전용 기록은 로그인한 계정으로 자동 이전되지 않는다. 실기기에서 로컬 서버를 연결할 때는 PC의 LAN 주소를 사용한다. 앱의 Bundle ID 후보 `app.dayweave.calendar`는 Apple 등록 가능 여부 확인 후 EAS와 Supabase Apple 설정에 동일하게 적용한다.

<a id="checks"></a>
## 작업별 실행과 확인

| 실행 위치 | 명령 | 확인할 결과 |
|---|---|---|
| `mobile/` | `npm ci` | 잠금 파일 기준으로 새 환경 설치 성공 |
| `mobile/` | `npm run lint`, `npm run typecheck`, `npm test` | 소스 린트, 타입 검사, [날짜·근무표·SQLite 회귀 검사](../mobile/tests/calendar.cjs) 통과 |
| 저장소 루트 | `npx supabase@2 start` 후 `npx supabase@2 test db` | Docker에서 개발 DB가 기동되고 [SQL 권한 검사](../supabase/tests/database/calendar.test.sql) 통과. CI는 CLI 2.95.3을 사용한다. |
| `mobile/` | `npx expo export --platform ios` | iOS 번들 생성 성공. 서명 및 기기 검증은 WBS 03에서 수행한다. |
| `mobile/` | `npx eas-cli build -p ios --profile development` 후 개발 앱 설치, `npx expo start --dev-client` | 서명된 앱이 개발 서버에 연결되고 계정별로 실행된다. |

CI의 `db reset --local`은 데이터를 지우므로 재생성 가능한 개발 DB에서만 사용한다. 외부 계정 연결, 운영 배포, 암호화 백업·복원은 [베타 운영 절차](beta-operations.md)를 따른다. Apple 연회비를 제외한 월 인프라 비용 목표는 0원이다. [OCR 사용량 제어](03-api-spec.md#api-06)와 실제 결제 내역을 함께 확인한다.
