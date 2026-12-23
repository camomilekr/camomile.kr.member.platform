# Camo 공통 UI

shadcn/ui의 54종 UI를 `Camo` 접두사로 제공합니다. 별도 DOM이나 상태를 추가하지 않고
원본 컴포넌트를 이름만 바꿔 내보내므로 props, ref, 이벤트, `asChild`, 제어/비제어 사용법이 유지됩니다.

```tsx
import { CamoButton, CamoInput } from '@/components/camo';
// 개별 파일로도 가져올 수 있습니다.
import { CamoCheckbox } from '@/components/camo/checkbox';
```

- `components/ui`: shadcn CLI로 생성한 원본과 프로젝트 호환 수정입니다.
- `components/camo`: 화면에서 사용하는 공개 API입니다. 하위 요소도 `Camo`를 붙입니다.
- 스타일은 기존 `index.css`의 neutral 색상 변수와 `.dark` 테마를 사용합니다.
- `className`으로 스타일을 확장할 수 있습니다. props 타입은 `React.ComponentProps<typeof CamoButton>`처럼 추론합니다.
- variant 함수는 `camoButtonVariants`, hook은 `useCamoSidebar`, 타입은 `CamoChartConfig`처럼 내보냅니다.

## 제공 목록

| 용도            | 컴포넌트 종류                                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 입력·선택       | `CamoInput`, `CamoTextarea`, `CamoSelect`, `CamoNativeSelect`, `CamoRadioGroup`, `CamoCheckbox`, `CamoSwitch`, `CamoSlider`, `CamoInputOTP`, `CamoCombobox`, `CamoCalendar`        |
| 버튼            | `CamoButton`, `CamoButtonGroup`, `CamoToggle`, `CamoToggleGroup`                                                                                                                   |
| 폼 구성         | `CamoLabel`, `CamoField`, `CamoInputGroup`                                                                                                                                         |
| 정보·상태       | `CamoCard`, `CamoAlert`, `CamoBadge`, `CamoAvatar`, `CamoEmpty`, `CamoSkeleton`, `CamoSpinner`, `CamoProgress`, `CamoKbd`, `CamoItem`                                              |
| 팝업            | `CamoDialog`, `CamoAlertDialog`, `CamoSheet`, `CamoDrawer`, `CamoPopover`, `CamoHoverCard`, `CamoTooltip`, `CamoToaster`                                                           |
| 메뉴·탐색       | `CamoDropdownMenu`, `CamoContextMenu`, `CamoMenubar`, `CamoNavigationMenu`, `CamoBreadcrumb`, `CamoPagination`, `CamoCommand`, `CamoSidebar`                                       |
| 레이아웃·데이터 | `CamoAccordion`, `CamoCollapsible`, `CamoTabs`, `CamoSeparator`, `CamoAspectRatio`, `CamoScrollArea`, `CamoResizablePanelGroup`, `CamoTable`, `CamoCarousel`, `CamoChartContainer` |

`CamoRadio`는 `CamoRadioGroupItem`과 같은 컴포넌트이며 반드시 `CamoRadioGroup` 안에서 사용합니다.
Select, Dialog, Card 등은 루트와 하위 요소를 조합합니다. 하위 요소 전체는 각 파일과 `index.ts`에서 확인할 수 있습니다.
Calendar/Carousel/Chart에는 각각 react-day-picker, Embla, Recharts를 사용합니다.
Combobox는 공식 레지스트리에서 제공하는 Base UI 구현이며 다른 Radix 기반 UI와 같은 테마를 사용합니다.

## 기본 입력과 선택

```tsx
import {
  CamoButton,
  CamoCheckbox,
  CamoInput,
  CamoLabel,
  CamoRadio,
  CamoRadioGroup,
  CamoSelect,
  CamoSelectContent,
  CamoSelectItem,
  CamoSelectTrigger,
  CamoSelectValue,
} from '@/components/camo';

export function MemberFields() {
  return (
    <div className="grid max-w-sm gap-4">
      <div className="grid gap-2">
        <CamoLabel htmlFor="member-name">이름</CamoLabel>
        <CamoInput id="member-name" name="name" autoComplete="name" />
      </div>
      <div className="grid gap-2">
        <CamoLabel htmlFor="member-role">권한</CamoLabel>
        <CamoSelect name="role" defaultValue="MEMBER">
          <CamoSelectTrigger id="member-role" className="w-full">
            <CamoSelectValue placeholder="권한 선택" />
          </CamoSelectTrigger>
          <CamoSelectContent>
            <CamoSelectItem value="MEMBER">회원</CamoSelectItem>
            <CamoSelectItem value="ADMIN">관리자</CamoSelectItem>
          </CamoSelectContent>
        </CamoSelect>
      </div>
      <CamoRadioGroup
        aria-label="알림 수신"
        defaultValue="email"
        name="notification"
      >
        <div className="flex items-center gap-2">
          <CamoRadio id="notification-email" value="email" />
          <CamoLabel htmlFor="notification-email">이메일</CamoLabel>
        </div>
        <div className="flex items-center gap-2">
          <CamoRadio id="notification-none" value="none" />
          <CamoLabel htmlFor="notification-none">수신 안 함</CamoLabel>
        </div>
      </CamoRadioGroup>
      <div className="flex items-center gap-2">
        <CamoCheckbox id="terms" name="terms" />
        <CamoLabel htmlFor="terms">약관 동의</CamoLabel>
      </div>
      <CamoButton type="button">확인</CamoButton>
    </div>
  );
}
```

위 예제는 UI 조합만 보여 줍니다. 실제 회원 API의 입력·권한 계약은 별도로 적용합니다.
Input은 `value/onChange`, Select·RadioGroup은 `value/onValueChange`, Checkbox·Switch는
`checked/onCheckedChange`를 사용합니다. Checkbox는 `indeterminate` 상태도 지원합니다.
`disabled`와 `aria-invalid`도 원본 props로 전달합니다. Button의 기본 HTML 동작은 submit이므로
폼 제출용이 아닌 버튼은 `type="button"`을 지정하세요.

## Card, Alert, Dialog

```tsx
import {
  CamoAlert,
  CamoAlertDescription,
  CamoAlertTitle,
  CamoButton,
  CamoCard,
  CamoCardContent,
  CamoCardHeader,
  CamoCardTitle,
  CamoDialog,
  CamoDialogContent,
  CamoDialogDescription,
  CamoDialogHeader,
  CamoDialogTitle,
  CamoDialogTrigger,
} from '@/components/camo';

export function MemberCard() {
  return (
    <CamoCard>
      <CamoCardHeader>
        <CamoCardTitle>회원 정보</CamoCardTitle>
      </CamoCardHeader>
      <CamoCardContent className="grid gap-4">
        <CamoAlert>
          <CamoAlertTitle>안내</CamoAlertTitle>
          <CamoAlertDescription>
            회원 정보를 확인해 주세요.
          </CamoAlertDescription>
        </CamoAlert>
        <CamoDialog>
          <CamoDialogTrigger asChild>
            <CamoButton type="button" variant="outline">
              자세히 보기
            </CamoButton>
          </CamoDialogTrigger>
          <CamoDialogContent>
            <CamoDialogHeader>
              <CamoDialogTitle>회원 안내</CamoDialogTitle>
              <CamoDialogDescription>
                정보 변경 전에 내용을 확인해 주세요.
              </CamoDialogDescription>
            </CamoDialogHeader>
          </CamoDialogContent>
        </CamoDialog>
      </CamoCardContent>
    </CamoCard>
  );
}
```

입력에는 Label 또는 접근 가능한 이름을, Dialog와 AlertDialog에는 Title과 Description을 제공합니다.
아이콘만 있는 버튼에는 `aria-label`을 지정하세요. 화면의 문구와 유효성 검사 메시지는 사용하는 쪽에서 지정합니다.

## Provider와 토스트

Tooltip을 사용하는 영역은 `CamoTooltipProvider`, Sidebar는 `CamoSidebarProvider`로 감쌉니다.
화면 진입점에서 필요한 Provider를 연결하세요. 기존 빈 App에는 자동으로 연결하지 않았습니다.

```tsx
import { CamoToaster, CamoTooltipProvider } from '@/components/camo';
import { toast } from 'sonner';

// 화면 트리에서 한 번 배치합니다.
<CamoTooltipProvider>
  <CamoToaster theme="system" />
</CamoTooltipProvider>;

// 사용자 동작이 성공한 시점에 호출합니다.
toast.success('저장했습니다.');
```

Toaster의 기본 theme은 `system`입니다. 앱이 `.dark`를 수동으로 전환한다면 같은 상태를
`theme="light"` 또는 `theme="dark"`로 전달하세요. Next.js나 별도 테마 Provider는 필요하지 않습니다.
Chart는 `CamoChartContainer` 안에서 Recharts 컴포넌트를 조합하며 유효한 높이를 지정합니다.

## 유지보수

[공식 CLI](https://ui.shadcn.com/docs/cli)로 원본을 추가하고 Camo 파일과 `index.ts`의 export도 함께 추가합니다.
기존 파일에 대한 `--overwrite`는 로컬 수정사항을 확인한 뒤 사용하세요.
이 저장소는 pnpm 워크스페이스이므로 의존성과 루트 `pnpm-lock.yaml`을 함께 갱신합니다.

원본과 다른 부분은 다음과 같습니다.

- `cn`은 기존 `@/utils/cn`을 사용합니다.
- Carousel과 모바일 판별 hook은 외부 상태를 `useSyncExternalStore`로 구독합니다.
- Toaster는 `theme` prop을 직접 받아 `next-themes` 의존성을 두지 않습니다.
- ESLint의 Fast Refresh 규칙은 원본이 공개하는 variant 함수와 context hook 이름만 예외로 허용합니다.
