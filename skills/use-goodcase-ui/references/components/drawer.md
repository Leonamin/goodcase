# Drawer / Sheet

긴 상세·보조 작업을 화면 가장자리에 표시합니다.

## 동작 계약

- Dialog와 같은 모달 포커스 계약
- 데스크톱은 오른쪽, 모바일은 아래에서 슬라이드. 열기 250ms·닫기 200ms, 배경막은 동시에 페이드
- 닫기 전환이 끝난 뒤 제거, 전환 중 상태 변경은 현재 위치에서 이어짐
- prefers-reduced-motion에서는 이동·페이드 없이 즉시 전환
- 본문만 스크롤하고 스크롤바는 기본 숨김. 휠·터치·키보드 스크롤과 footer 액션 유지

## 상태

- 닫힘
- 열림
- 열기·닫기 전환
- 긴 본문
- 모바일 하단

## 키보드

- Tab: 내부 이동
- Escape: 닫기

## 직접 관련 파일

- assets/src/components/overlays/dialog.tsx
- assets/src/styles/overlays.css
- assets/src/styles/tokens.css

## 포함 코드와 공유 스타일

- assets/src/components/overlays/dialog.tsx
- assets/src/styles/global.css
- assets/src/styles/overlays.css
- assets/src/styles/tokens.css

상대 import와 공유 모듈의 다른 export 때문에 직접 사용하는 컴포넌트보다 범위가 넓을 수 있습니다.

## 외부 패키지

lucide-react, radix-ui, react, react-dom

참조 버전은 배포본 루트 manifest.json의 packageVersions를 확인합니다.

## 카탈로그 의존성 설명

- react
- react-dom
- radix-ui
- lucide-react

## 코드 위치

- DialogProps: assets/src/components/overlays/dialog.tsx:13-26
- Dialog: assets/src/components/overlays/dialog.tsx:180-182
- Drawer: assets/src/components/overlays/dialog.tsx:183-185
- DialogClose: assets/src/components/overlays/dialog.tsx:186-188

## 이식

1. assets/src/components/overlays/dialog.tsx와 상대 import로 연결된 공용 컴포넌트·타입을 함께 복사합니다.
2. 필요한 외부 패키지는 포함 파일의 import와 의존성 목록을 확인해 설치합니다.
3. assets/src/styles/overlays.css와 tokens.css를 가져오고 --gc-* 토큰을 프로젝트 토큰에 연결합니다.
4. 상태와 이벤트를 프로젝트 데이터에 연결하고, 키보드·닫기·실패 계약을 이식 뒤 확인합니다.

## 사용 예제

```tsx
import { Drawer } from "./components/overlays/dialog";
import { Button } from "./components/basic/button";

<Drawer trigger={<Button>상세</Button>} title="상세" footer={actions}>{content}</Drawer>
```

예제의 import, 데이터, 상태, callback은 대상 프로젝트에서 제공합니다. 갤러리 데모는 배포본에 포함되지 않습니다.
