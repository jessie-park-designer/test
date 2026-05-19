# Figma KR-CN String Variables Plugin — 프로젝트 핸드오프

> **이 문서의 목적**: VS Code의 Claude Code가 이 프로젝트를 이어받아 작업할 수 있도록 전체 맥락 + 현재 상태 + 다음 할 일을 정리한 문서.

---

## 0. TL;DR

Zigbang(직방)의 PD Jessie가 **한국어/중국어 이중 표기 디자인 시스템**을 Figma에서 구축 중. 한국 디자인을 중국 ODM 파트너(Luksmart)에게 넘기는 워크플로우 개선 목적. **Figma String Variables(KR/CN 두 모드)** + **자체 빌드 Plugin**으로 JSON에서 변수 자동 생성 + 텍스트 자동 바인딩하는 시스템 완성. 현재 Screen-Library 파일의 "기기등록" 섹션 19개 화면, 64개 변수로 시범 적용 진행 중. **다음 단계**: 전체 리셋 후 v4 plugin으로 깨끗하게 다시 적용 → 매칭 결과 검토 → frame name 정리 → CN 번역 native 검수.

---

## 1. 프로젝트 배경

### 1.1 사용자 컨텍스트
- **Jessie** (직방 Product Designer)
- 스마트홈 + 디지털 도어락(DDL) 제품 담당
- 모델: G1 Pro, C1, C1 Pro, Haven(ZDX-U60), P1
- 중국 ODM 파트너 **Luksmart**와 협업 → CN 번역 핸드오프 필요
- 커뮤니케이션 언어: 한국어 (캐주얼 톤)

### 1.2 풀려는 문제
- Figma 디자인 텍스트가 화면 곳곳에 흩어져 있음 → CN 번역 전달이 비효율적
- 화면마다 같은 KR 텍스트가 여러 군데 있어도 일관성 없이 번역됨
- 이중 표기 가이드(KR/CN 같이 보이게)를 어떻게 구조화할지 결정 필요

### 1.3 채택한 솔루션
**하이브리드 접근**:
1. **Figma Variables 모드 활용**: 한 변수가 KR/CN 두 모드 값을 가짐. 모드 스위치로 화면 전체 언어 전환
2. **String Table (xlsx/JSON)**: ODM에게 전달용 단일 진실 소스(SSOT)
3. **자체 빌드 Plugin**: JSON → Figma Variables 자동 생성 + 텍스트 노드 자동 바인딩

### 1.4 변수화 범위 결정
- ✅ 재사용 UI chrome (버튼, 토스트, 상태 라벨)
- ✅ 화면별 고정 텍스트 (제목, 설명, CTA)
- ❌ Dynamic placeholder (`{count}명`, `{model_name}`, SSID 이름, 기기 이름)
- ❌ OS 컴포넌트 (키보드 키캡, 상태바 시간)
- ❌ 브랜드명 (Haven/G1 Pro/C1/C1 Pro/P1)

---

## 2. 변수 명명 규칙 (Variable Naming Convention)

### Pattern
```
{screen_name}/{slot_name}
```

### 예시
- `QR Guide List/title`
- `Permission/cta_continue`
- `Wifi Connect-Password/warning`
- `Error-Restart/btn_cancel`

### 핵심 규칙
1. **`/` 구분자**: Figma Variables 패널에서 자동으로 폴더 구조로 렌더링됨
2. **Screen-encoded**: 같은 KR 텍스트라도 화면마다 별개 변수 (예: `Time Out/title`과 `Unknown Error/title` 모두 KR="기기 등록에 실패했습니다"지만 별도)
   - **이유**: 변수 ID만 봐도 어느 화면 텍스트인지 식별 가능, 화면별 CN 조정 가능
   - **Trade-off**: DRY 위배 — 공통 카피 일괄 수정 시 여러 변수 수정 필요
3. **Screen name**: Figma frame 이름과 **exact match** (대소문자 + 공백 + 하이픈 그대로). Plugin이 변수 ID 첫 segment로 frame을 찾기 때문.
4. **Slot name**: title/subtitle/desc/cta_xxx/btn_xxx/snackbar 등 의미 기반

---

## 3. 현재 Deliverable (v4)

### 3.1 파일 목록
| 파일 | 설명 |
|---|---|
| `app-strings.json` | 64개 변수의 SSOT (id + KR + CN) |
| `Zigbang_AppStrings_KR-CN_v4.xlsx` | ODM 핸드오프용 (2 sheets: App Strings + Naming & Plugin) |
| `figma-plugin-string-vars.zip` | Figma plugin (manifest + code.js + ui.html + README) |

### 3.2 데이터 출처
- **Figma 파일**: Screen-Library
- **File Key**: `RZYF61fnow7wBsSGFh1LoN`
- **URL**: `https://www.figma.com/design/RZYF61fnow7wBsSGFh1LoN/Screen-Library?node-id=5-15894`
- **Section**: 기기등록 (Device Registration flow)
- **화면 수**: 19개
- **변수 수**: 64개

### 3.3 화면별 변수 카운트
```
QR Guide List          : 2
QR Guide               : 2
QR Scan                : 3
Detect Device          : 3
Permission             : 6  (멀티라인 title 합쳐서 6, 원래 7)
Permission-OS          : 4
Register mode guide    : 3
Reset guide            : 3
Wifi Connect           : 5
Wifi Connect-Password  : 3
Wifi Connect-Error     : 1
Adding                 : 2
Add Success            : 3
Time Out               : 4  (멀티라인 desc 합쳐서 4)
Unknown Error          : 4  (멀티라인 desc 합쳐서 4)
Error-Restart          : 4
Error-Other Country    : 3
Fail                   : 3  (멀티라인 desc 합쳐서 3)
Home                   : 6  (멀티라인 empty_message 합쳐서 6)
─────────────────────────
TOTAL                  : 64
```

---

## 4. Plugin 구조 상세

### 4.1 파일 구조
```
figma-plugin/
├── manifest.json    # Figma plugin manifest
├── code.js          # Plugin backend (Figma Plugin API)
├── ui.html          # Plugin UI + embedded SAMPLE_DATA
└── README.md
```

### 4.2 manifest.json
```json
{
  "name": "String Variables KR-CN",
  "id": "string-vars-kr-cn",
  "api": "1.0.0",
  "main": "code.js",
  "ui": "ui.html",
  "editorType": ["figma"],
  "documentAccess": "dynamic-page",
  "networkAccess": { "allowedDomains": ["none"] }
}
```

### 4.3 code.js 핵심 함수

#### `runDryRun(jsonString, scope, options)`
- JSON 파싱
- Scope 노드 수집
- 각 row마다:
  - Variable ID에서 screen name 추출
  - 같은 이름 frame 찾기
  - Frame 안에서 KR 텍스트 매칭하는 text node 검색
  - 리포트 빌드: variablesToCreate, variablesToUpdate, bindingsToApply, unmatched, duplicates

#### `runApply(jsonString, scope, options)`
- 변수 컬렉션 'App Strings' 생성 또는 찾기
- KR/CN 모드 설정 (CN 모드는 Professional+ 플랜 필요)
- 변수 생성 또는 업데이트 + setValueForMode로 KR/CN 값 설정
- 각 변수에 대해 매칭되는 text node에 `setBoundVariable("characters", v)` 호출
- 폰트 로딩 자동 처리 (mixed font도 처리)

#### `runUnbind(scope, mode)` — v4 추가됨
- 두 모드: `"ours"` (App Strings 컬렉션만) / `"all"` (모든 텍스트 변수 바인딩)
- 텍스트 노드 순회하며 `setBoundVariable("characters", null)`로 해제
- 폰트 로딩 자동 처리

### 4.4 ui.html 구조

```
1. JSON 데이터 입력 (textarea)
   - "샘플 데이터 로드" 링크로 임베드된 SAMPLE_DATA 자동 입력
2. Scope 라디오 (Selection / Section / Page)
3. Options 체크박스 (normalize / overwrite)
4. 기존 바인딩 해제 (v4 신규)
   - 모드: 'App Strings'만 / 전체
   - 버튼: confirm dialog 후 실행
5. Dry run 버튼
6. Report 영역 (counts + 상세 보기 toggle)
7. Apply 버튼 (Dry run 후 활성화)
```

`SAMPLE_DATA`는 ui.html 내부에 `const SAMPLE_DATA = [...]`로 64개 변수 임베드되어 있음. 외부 fetch 없음.

### 4.5 매칭 알고리즘 (의사 코드)
```
for each row in JSON:
  screen_name = row.id.split("/")[0]
  matching_frames = scope에서 name == screen_name인 frame들
  for each frame:
    text_nodes = frame의 모든 자손 텍스트 노드
    for each text_node:
      if normalize(text_node.characters) == normalize(row.kr):
        if overwrite or 기존 바인딩 없음:
          loadFontAsync(text_node.fontName)
          text_node.setBoundVariable("characters", variable)
```

---

## 5. 핵심 기술 결정 + 트레이드오프

### 5.1 String Variables의 멀티라인 처리
**문제**: Figma UI 입력 필드는 단일 행이라 String Variable에 `\n` 입력 불가  
**해결**: Plugin API의 `setValueForMode()`는 `\n` 포함 string을 받아주고 Figma가 멀티라인으로 렌더링함  
**구현**: JSON 안에서 `"kr": "line1\nline2"`로 작성 → JSON.parse가 실제 newline char로 변환 → Plugin이 그대로 변수에 저장

영향받는 변수 (v4에서 합친 것):
- `Permission/title` (`기기를 추가하기 위해\n권한을 허용해주세요`)
- `Time Out/desc`
- `Unknown Error/desc`
- `Fail/desc`
- `Home/empty_message`

### 5.2 Normalize 옵션
- 매칭 시 `\u3000`(전각 공백) → ` ` 변환, zero-width chars 제거, `\s+` → ` ` 통합, trim
- 멀티라인 텍스트도 매칭 가능 (`\n` → ` `로 normalize 후 비교)

### 5.3 Overwrite 옵션
- 텍스트 노드에 이미 다른 변수가 바인딩되어 있어도 교체할지 여부
- 기본 ON

### 5.4 Scope 옵션
- **Selection**: 선택한 frame들만 (정밀)
- **Section**: 선택한 노드가 속한 section 전체 (기본 추천)
- **Page**: 현재 페이지 전체 (광범위)

### 5.5 Dry Run 필수
- Apply 전에 Dry run 강제 (lastDryRunReport가 없으면 Apply 실패)
- 매칭 실패 / 중복 / 충돌 미리 확인 가능

---

## 6. 알려진 이슈 & 주의사항

### 6.1 Frame Name Mismatch
Plugin은 변수 ID 첫 segment(예: `QR Guide List`)와 같은 이름의 frame을 찾음. 실제 Figma frame 이름이 다르면 매칭 실패.

**Screen-Library에서 발견한 이슈**:
- 같은 이름 frame 다수 존재:
  - `Permission` 4개 (state variant: None/CameraOnly/BluetoothOnly/All) — text 같아서 매칭은 동작
  - `Wifi Connect-Password` 2개
  - `Adding` 2개
  - `Add Success` 2개
- Frame 이름 너무 짧음:
  - `Fail` → `Dialog_ProvisioningFail` 권장
- Frame이 dynamic data를 포함:
  - `QR Guide`의 TopBar 모델명(Haven 등)은 dynamic — 변수에서 제외

### 6.2 CN 번역은 Draft
모든 CN 텍스트는 GPT/Claude 번역 초안. **Luksmart 또는 native CN speaker 검수 필수**.

특이 케이스:
- `Permission-OS/alert_title`: KR 원문이 `Zigbang Smart Home' 에 카메라...` — 작은따옴표 위치가 이상함(열기만 있고 닫기 없음). 원문 그대로 가져옴, 디자이너 검토 필요.

### 6.3 Variants 모드 2개+ 제약
Figma Variables의 모드 2개+ 추가는 **Professional 이상 플랜** 필요. Free/Starter 플랜은 1 모드만 가능 (CN 모드 추가 시 에러).

### 6.4 Urban2 모델 변형
`Register mode guide/desc`는 Urban2 모델에서 다른 텍스트 사용:
- Default: "문을 닫은 상태에서 뒷면 하단에 있는 모듈 커버를 열고 [등록] 버튼을 5초간 눌러주세요."
- Urban2: "도어락의 실내측 배터리 커버를 열고 등록 버튼을 눌러주세요."

→ 모델 분기 처리 필요. Variables는 현재 default만 담음. Urban2 variant는 별도 처리 필요 (Figma annotation에 메모됨).

### 6.5 Dynamic Placeholder 제외
다음은 Variables로 처리 불가 → 코드/PRD에서 별도 처리:
- `{count}명의 구성원`
- 기기 모델명 (Haven/G1 Pro/...)
- 기기 이름 (도어락) — 사용자가 지정 가능
- WiFi SSID
- 고객센터 번호 (1588-4141은 하드코딩으로 처리)

### 6.6 Component Instance 바인딩
Plugin은 instance 레벨의 텍스트 override도 바인딩함. 메인 컴포넌트 추적은 향후 작업 (v1.1+).

---

## 7. 현재 진행 상태 + 다음 할 일

### 7.1 마지막 시점 상태 (대화 종료 시점)
- v4 deliverable 빌드 완료 (64 변수, 멀티라인 합침)
- 사용자가 **전체 리셋** 후 v4로 다시 시도하기로 결정
- 다음 단계 실행 전임

### 7.2 즉시 다음 할 일 (사용자 액션)

**A. Full Reset 워크플로우**:
1. Figma에서 Screen-Library 파일 열기, 기기등록 섹션으로 이동
2. v4 plugin zip을 Figma Plugins → Development로 import
3. Plugin 실행
4. Scope = Section (또는 Page)
5. **기존 바인딩 해제** 섹션:
   - 모드: '범위 내 모든 텍스트 변수 바인딩 해제' (가장 깔끔) 또는 'App Strings 컬렉션만'
   - 실행 → confirm → 완료
6. **Figma Variables 패널에서 'App Strings' 컬렉션 삭제** (선택)
   - 우측 패널 → Variables → 'App Strings' 우클릭 → Delete collection
   - 안 하면 obsolete _line1/_line2 변수 잔존
7. **샘플 데이터 로드** (64 변수 자동 입력)
8. **Dry run 실행** → 리포트 확인
9. **Apply** → 완료 토스트 확인

**B. Dry run 리포트 확인 포인트**:
- `Variables to create`: 64여야 정상 (컬렉션 새로 만들 때) 또는 0 (이미 있을 때 업데이트만)
- `Bindings to apply`: 매칭된 텍스트 노드 수. 0이면 frame name 문제.
- `Unmatched`: 매칭 실패한 변수들. 화면별로 어디가 빠졌는지 확인.
- `Duplicates`: 같은 화면 안에서 같은 KR 텍스트 여러 개. 보통 0이어야 정상.

**C. Unmatched 발생 시 디버깅**:
1. 어느 화면의 어느 변수가 unmatched인지 확인
2. Figma에서 해당 frame 클릭 → 레이어 패널에서 frame 이름 확인
3. 변수 ID prefix와 frame 이름이 정확히 일치하는지 비교
4. 다르면: frame 이름 수정 OR 변수 ID 수정
5. 또는: 텍스트 노드의 실제 KR 텍스트가 JSON의 KR과 다른지 확인 (오타, 공백 등)

### 7.3 중기 TODO

**디자인 사이드**:
- [ ] Frame 이름 정리 (같은 이름 4개인 Permission 등에 suffix 추가)
- [ ] `Fail` → `Dialog_ProvisioningFail` rename
- [ ] Urban2 모델 variant 분기 처리 방안 결정

**번역 사이드**:
- [ ] CN 번역 Luksmart/native speaker 검수
- [ ] Permission-OS alert title의 작은따옴표 이슈 디자이너 확인
- [ ] 모드 전환 테스트 (KR ↔ CN) 시각 검수

**Plugin 사이드 (개선 사항)**:
- [ ] UI: "샘플 데이터 로드" 링크 더 눈에 띄게 (현재 작은 텍스트 링크 → 버튼화)
- [ ] UI: 빈 textarea로 Dry run 시 안내 메시지 친절하게 변경
- [ ] Apply 후 unmatched 리스트 CSV export 기능
- [ ] 메인 컴포넌트 레벨 바인딩 추적 (현재는 instance만)

**확장 사이드**:
- [ ] 다른 Figma 파일(P1 시나리오 등)에도 같은 워크플로우 적용
- [ ] GitBook에 이중 표기 String Table 자동 동기화 (Notion DB → GitBook)
- [ ] 새 화면 추가 시 자동 추출 스크립트 (Figma API → JSON)

---

## 8. 파일 형식 참고

### 8.1 `app-strings.json` 구조
```json
[
  {
    "id": "QR Guide List/title",
    "kr": "QR코드가 어디 있나요?",
    "cn": "QR码在哪里？"
  },
  {
    "id": "Permission/title",
    "kr": "기기를 추가하기 위해\n권한을 허용해주세요",
    "cn": "为添加设备\n请允许相关权限"
  },
  ...
]
```

### 8.2 멀티라인 작성 규칙
- JSON 안에서 `\n` (escape sequence) 사용
- JSON.parse가 실제 newline 문자로 변환
- Plugin이 그대로 변수 값에 저장
- Figma 텍스트 노드가 바인딩 시 멀티라인으로 렌더링

---

## 9. 참고 정보

### 9.1 Figma Plugin API 핵심
- `figma.variables.getLocalVariableCollectionsAsync()` — 컬렉션 목록
- `figma.variables.createVariableCollection(name)` — 컬렉션 생성
- `collection.addMode(name)` — 모드 추가 (Professional+ 필요)
- `figma.variables.createVariable(name, collection, "STRING")` — 변수 생성
- `variable.setValueForMode(modeId, value)` — 모드별 값 설정 (newline 포함 string OK)
- `node.setBoundVariable("characters", variable | null)` — 텍스트 노드 바인딩 / 해제
- `figma.loadFontAsync(fontName)` — 텍스트 수정 전 폰트 로드 필수

### 9.2 Figma 파일 URL
- Screen-Library: `https://www.figma.com/design/RZYF61fnow7wBsSGFh1LoN/Screen-Library`
- 시작 노드 (기기등록 section): `node-id=5-15894`

### 9.3 v3 → v4 변경 사항
- 멀티라인 변수 5쌍 합침 (10개 → 5개, 총 69 → 64)
- Plugin에 `runUnbind()` 함수 + UI에 "기존 바인딩 해제" 섹션 추가
- v3에서 `Permission/title_line1, title_line2` 등으로 split했던 것 → `Permission/title`로 합침

---

## 10. Claude Code에게: 작업 시작 시 확인할 것

1. **로컬에 plugin 파일 있는지**: `figma-plugin-string-vars.zip`을 unzip한 폴더가 로컬에 있어야 코드 수정 가능. 없으면 사용자에게 zip 풀어서 폴더 위치 알려달라고 요청.
2. **`app-strings.json` 위치**: 같이 받았을 것. 데이터 수정/확장 시 이 파일이 SSOT.
3. **현재 어느 단계**: 사용자가 어디까지 진행했는지 먼저 질문
   - 아직 Apply 안 했음 → 7.2 A 워크플로우 안내
   - Apply 했는데 unmatched 많이 나옴 → 7.2 C 디버깅 안내
   - 다 잘 됐음 → 7.3 중기 TODO 시작
4. **Figma 파일 접근**: Figma MCP가 활성화되어 있으면 직접 메타데이터 조회 가능. 없으면 사용자에게 스크린샷 또는 frame 이름 직접 알려달라고 요청.

---

## Appendix A: 대화 히스토리 요약

1. **Phase 1 — 전략 논의** (이전 세션): 변수 명명 규칙, scope 결정, plugin 동작 방식 합의
2. **Phase 2 — 첫 Figma 추출** (이전): P1 시나리오 파일 28개 변수
3. **Phase 3 — Plugin v1 빌드** (이전): manifest + code.js + ui.html + xlsx v2
4. **Phase 4 — Screen-Library 적용** (이번 세션): 기기등록 section 19개 화면 → 69 변수 → v3
5. **Phase 5 — Unbind 기능 추가** (이번 세션): 기존 바인딩 해제 기능 plugin에 추가
6. **Phase 6 — 멀티라인 수정** (이번 세션): line1/line2 split → `\n`으로 합침 → v4 (64 변수)
7. **현재**: 사용자가 전체 리셋 후 v4 적용 직전 단계

---

## Appendix B: 사용자 정보 (개인 컨텍스트)

- 이름: Jessie (Korean)
- 회사: Zigbang (직방)
- 역할: Product Designer (PD → PO 전환 관심)
- 커뮤니케이션: 한국어 캐주얼, 직설적
- 동시 진행 프로젝트: SOMA 브랜드 리브랜딩, 스마트홈 데이터 대시보드, G1 Pro 푸시 알림 정책, Set Mode UX (FM-MODE-01)
- 기술 배경: Figma 깊이, GitHub 사용, GitBook 문서 운영, Python 가능, FE/BE 개발자와 소통

대화 톤: 캐주얼 한국어, 줄임말 OK ("그럼", "OK", "근데"), 영어 기술 용어 섞어 사용 자연스러움.
