# String Variables KR-CN (Figma Plugin)

Figma 화면 텍스트를 String Variables(KR/CN 모드)로 일괄 생성하고, 텍스트가 일치하는 노드에 자동으로 바인딩하는 플러그인.

## 설치

1. Figma 데스크탑 앱 열기 (브라우저는 development plugin import 불가)
2. 메뉴 → `Plugins` → `Development` → `Import plugin from manifest…`
3. 이 폴더의 `manifest.json` 선택
4. 좌측 메뉴에서 `Plugins` → `Development` → `String Variables KR-CN` 으로 실행

## 사용법

1. Figma에서 변수화할 화면(들)을 선택
2. 플러그인 실행
3. JSON 데이터를 paste (또는 `샘플 데이터 로드` 클릭)
4. Scope 선택:
   - **Selection**: 선택한 frame들만
   - **Section**: 선택 노드가 속한 section 전체
   - **Page**: 현재 페이지 전체
5. Options 확인:
   - **공백/특수문자 normalize**: 매칭 시 trim + full-width space 변환
   - **충돌 시 overwrite**: 이미 다른 변수가 바인딩되어 있어도 교체
6. `Dry run 실행` → 결과 리포트 확인
7. 문제 없으면 `Apply`

## 데이터 포맷

```json
[
  {
    "id": "screenName/component/name",
    "kr": "한국어 텍스트",
    "cn": "中文 텍스트"
  }
]
```

| 필드 | 설명 |
|---|---|
| `id` | `/`로 구분된 path. **첫 segment가 screen name** (Figma frame 이름과 exact match) |
| `kr` | 한국어 값 (KR mode) |
| `cn` | 중국어 값 (CN mode, optional) |

추가 필드(`screen`, `type`, `notes`)는 무시됨 — 표 호환성을 위해 함께 있어도 OK.

## 동작 원리

1. JSON의 각 row에서 `id` 첫 segment를 screen name으로 파싱
2. Scope 안에서 해당 이름의 frame 찾기 (descendant 포함)
3. 그 frame 안의 모든 텍스트 노드 walk
4. `kr` 값과 (정규화 후) 정확히 일치하는 텍스트 노드에 variable 바인딩

## 화면 이름 = Figma frame 이름

플러그인은 variable ID의 첫 segment(`/` 앞)를 screen name으로 사용하고, Figma의 frame 이름과 정확히 일치시킴.

예: `ai002_AddDevice_QR/title`
→ Figma에 `ai002_AddDevice_QR` 이름의 frame이 있어야 함

frame 이름이 `#AddDevice_등록모드`처럼 `#` prefix가 있으면, JSON의 id에서도 동일하게 `#`을 포함하거나, frame을 rename해야 함.

## Scope 동작

- **Selection**: 선택한 노드 (그리고 descendant) 안에서 screen name 찾기
- **Section**: 선택한 노드의 가장 가까운 ancestor section 안에서 찾기
- **Page**: 현재 페이지의 모든 top-level frame 안에서 찾기

## 충돌 처리 (Overwrite)

### A. Variable Value 충돌
- 변수가 이미 존재하면 KR/CN 값을 새 데이터로 덮어씀 (overwrite default)
- 누군가 Figma에서 변수 값을 수동 수정해뒀다면 사라짐 → Dry run으로 미리 확인

### B. Text Binding 충돌
- 텍스트 노드에 같은 변수가 이미 바인딩 → no-op
- 텍스트 노드에 **다른** 변수가 바인딩 → overwrite ON이면 교체, OFF면 skip
- 바인딩 없음 → 그냥 적용

## 알려진 한계

| 항목 | 내용 |
|---|---|
| Plan 의존 | Variables의 모드 2개 이상은 Figma Professional+ 플랜에서만 동작 |
| Component instance | 인스턴스 안 텍스트도 직접 바인딩됨. 메인 컴포넌트 자동 추적은 v1.1 예정 |
| Dynamic 텍스트 | `{count} Members`처럼 placeholder가 들어가는 텍스트는 Variables로 동적 합성 불가 |
| 같은 KR 다중 매핑 | 같은 화면 안에서 동일 KR이 여러 변수에 매핑되면 모두 첫 번째 매칭 변수로 바인딩됨 (Dry run의 Duplicates에서 경고) |
| Library publish | 변수를 다른 파일에서 쓰려면 수동으로 library publish 필요 |

## Undo

Apply 후 `Cmd+Z` (Mac) 또는 `Ctrl+Z` (Win) **1번**으로 모든 변경 롤백 가능 (variable 생성 + binding 적용 전체).

## 트러블슈팅

- **"선택한 영역이 없음"**: Scope가 Selection일 때 frame을 하나 이상 선택해야 함
- **"CN 모드 추가 실패"**: Figma Professional 이상 플랜 필요
- **Unmatched 많음**: JSON의 screen name이 Figma frame 이름과 정확히 일치하는지 확인 (공백, `#`, 대소문자 차이)
- **Apply 버튼 disabled**: Dry run을 먼저 실행해야 활성화됨

## 파일 구조

```
figma-plugin/
├── manifest.json     # 플러그인 메타데이터
├── code.js           # 메인 로직 (sandbox)
├── ui.html           # UI
└── README.md         # 이 파일
```

빌드 스텝 없음 — plain JS/HTML.
