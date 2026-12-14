# 데이위브 베타 운영

## 로컬 시작

저장소 루트에서 Docker Desktop을 실행한 뒤 `npx supabase@2 start`로 개발 DB를 준비한다. 신규 로컬 인스턴스에서 `npx supabase@2 test db`로 권한을 검사한다. `db reset --local`은 개발 데이터가 삭제되므로 재생성 가능한 로컬 DB에서 사용한다. mobile 폴더에서 `npm ci`, `npm test`, `npm run lint`, `npm run typecheck`를 실행한다. `npx expo start --dev-client`로 서명된 개발 앱에 연결한다. 개발 중 서버 환경변수가 없으면 이 기기 전용 달력을 사용한다. 기기 전용 데이터와 Apple 계정 데이터는 별도 보관한다.

## 계정 연결과 배포

1. GitHub 개인 계정에서 비공개 dayweave 저장소를 준비한다. 소유자가 제공한 URL을 origin에 연결하고 푸시 명령을 받으면 CI 결과를 확인한다.
2. Supabase Free 프로젝트를 생성한 뒤 CLI 로그인을 하고 해당 프로젝트에 link한다. 마이그레이션을 검토하고 db push, functions deploy recognize-roster 및 functions deploy delete-account를 실행한다. 애플리케이션 원본 근무표 저장 버킷은 필요하지 않다.
3. Apple Developer의 앱 ID와 Sign in with Apple 기능을 확인한다. 기본 Bundle ID 후보는 app.dayweave.calendar이다. 등록 가능 여부를 확인한 뒤 EAS 앱, Supabase Apple provider의 허용 클라이언트 ID, Apple 서버 인증 설정에 동일한 값을 쓴다.
4. mobile/.env.example의 두 공개 변수를 개발·베타 EAS 환경에 각각 설정한다. 실기기에서 로컬 서버를 쓸 때는 컴퓨터의 LAN 주소를 쓴다. 앱 번들에는 service role 키를 넣지 않는다.
5. Supabase 함수 비밀값에 GOOGLE_VISION_API_KEY, APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY를 설정한다. Google 키는 전용 프로젝트의 Vision API로 제한한다. 사진 한 번은 날짜 머리글과 본인 행 두 이미지로 계산한다. 서버가 요청 전에 월 900단위에서 차단한다.
6. mobile에서 Expo 계정으로 EAS 프로젝트를 연결한다. 개발 빌드는 `npx eas-cli build -p ios --profile development`, 스토어 후보는 production 프로필로 빌드한다. TestFlight에는 검증할 빌드 ID를 선택해 제출하고, 동일 빌드의 한국 App Store 공개일을 소유자가 결정한다.

## 실기기 검증과 출시 기준

두 Apple 계정과 두 아이폰에서 신규 설치, 로그인 복원, 비행기 모드 수정 후 강제 종료, 재접속 후 중복 여부를 확인한다. 두 기기에서 같은 항목을 수정하여 양쪽 충돌 선택을 각각 확인한다. 초대 재사용과 이중 연결, 바쁨만 공개한 상대의 제목, 해제 뒤 접근 가능 여부를 점검한다. 알림을 켜고 일정 이동과 삭제 후 기기 알림을 확인한다. 원본과 OCR 결과를 날짜별 대조하고 수정한 칸 수와 등록 시간을 기록한다.

익명 샘플과 실기기 통과 후 외부 6~10쌍을 모집한다. 80%가 3분 내 근무표 등록, 80%가 공동 약속 생성, 알려진 데이터 유실·노출·날짜 밀림·중복 0건을 충족해야 출시한다. 스토어용 스크린샷은 확인한 빌드와 가상 인물 데이터로 촬영한다. 지원 URL, 지원 이메일, 처리 주체와 개인정보 고지는 소유자가 확정한다. 외부 처리에는 Supabase의 인증·일정 저장과 사용자가 선택한 영역의 Google OCR 전송을 명시한다.

## 백업과 장애 대응

PostgreSQL 클라이언트의 PG 환경변수와 별도 보관한 DAYWEAVE_BACKUP_PASSWORD를 설정하고 `node scripts/backup.cjs backup <암호화파일>`로 auth와 public 스키마를 백업한다. 로컬 Docker에서는 DAYWEAVE_DB_CONTAINER를 해당 DB 컨테이너 이름으로 지정할 수 있다. 복구 검증은 같은 버전과 Supabase 역할이 준비된 서버에서 빈 신규 DB 이름을 PGDATABASE=dayweave_restore_* 형식으로 지정하고 `node scripts/backup.cjs restore <암호화파일>`을 실행한다. DB와 별도로 함수 비밀값, Apple 서명 자산, 프로젝트 설정의 복구 방법을 계정 소유자가 보관한다.

OCR가 실패하면 수동 입력으로 전환한다. 네트워크 단절 때 개인 편집 대기열은 보존하고, 비공개 유출이 확인되면 관련 공유 API 권한을 우선 회수한다. 호환되는 서버 수정부터 배포하고 권한 회귀 테스트 후 앱을 TestFlight로 검증한다. 첫 달에는 주별로 등록 실패, 수정 칸 수, 초대 실패, 다음 달 재등록, OCR 총 사용량과 Supabase 휴면 알림을 확인한다.
