import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { useUpdateUserMutation } from '@/api/users/query';
import { CamoButton } from '@/components/camo/button';
import { CamoInput } from '@/components/camo/input';
import { CamoNativeSelect } from '@/components/camo/native-select';
import {
  CamoDialog,
  CamoDialogContent,
  CamoDialogHeader,
  CamoDialogTitle,
  CamoDialogDescription,
  CamoDialogFooter,
  CamoDialogTrigger,
} from '@/components/camo/dialog';
import type { User } from '@/types/auth';
import { ApiError } from '@/types/error';
import type { UpdateUserRequest } from '@/types/user';
import type { UserSession } from '@/types/session';

type EditUserValues = Pick<User, 'name' | 'phone' | 'role'>;

export function EditUser({
  session,
  user,
  inList = false,
}: {
  session: UserSession;
  user: User;
  inList?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<EditUserValues>({
    defaultValues: { name: user.name, phone: user.phone, role: user.role },
  });
  const update = useUpdateUserMutation(session.accessToken);
  const admin = session.actor.role === 'ADMIN';
  const self = session.actor.userId === user.userId;
  const allowed = admin || (!inList && self);

  function save({ name, phone, role }: EditUserValues) {
    if (!allowed || update.isPending) return;
    const input: UpdateUserRequest = {};
    if (name !== user.name) input.name = name;
    if (phone !== user.phone) input.phone = phone;
    if (admin && (role === 'ADMIN' || role === 'MEMBER') && role !== user.role)
      input.role = role;
    if (!Object.keys(input).length)
      return setError('root', { message: '변경된 내용이 없습니다.' });
    clearErrors('root');
    update.mutate(
      { userId: user.userId, input },
      {
        onSuccess: () => {
          update.reset();
          setOpen(false);
          if (self && input.role) {
            session.endSession();
            toast.success('저장했습니다. 다시 로그인해 주세요.');
          } else toast.success('사용자 정보를 저장했습니다.');
        },
        onError: (error) =>
          setError('root', {
            message:
              error instanceof ApiError && error.status !== 503
                ? error.message
                : '저장 결과를 확인할 수 없습니다. 새로고침 후 변경 내용을 확인해 주세요.',
          }),
      },
    );
  }

  return (
    <CamoDialog
      open={open && allowed}
      onOpenChange={(next) => {
        if (update.isPending) return;
        // 다시 열 때만 최신 회원 정보로 초기화해 작성 중인 내용을 유지합니다.
        if (next)
          reset({ name: user.name, phone: user.phone, role: user.role });
        else clearErrors();
        update.reset();
        setOpen(next);
      }}
    >
      <CamoDialogTrigger asChild>
        <CamoButton
          variant={inList ? 'outline' : 'default'}
          disabled={!allowed}
          size={inList ? 'sm' : 'lg'}
        >
          <Pencil />
          수정
        </CamoButton>
      </CamoDialogTrigger>
      <CamoDialogContent
        className="users-theme max-h-[90dvh] overflow-y-auto p-6 sm:max-w-md"
        showCloseButton={!update.isPending}
      >
        <CamoDialogHeader>
          <span className="eyebrow">EDIT PROFILE</span>
          <CamoDialogTitle className="text-xl">
            사용자 정보 수정
          </CamoDialogTitle>
          <CamoDialogDescription className="break-all">
            {user.loginId}
          </CamoDialogDescription>
        </CamoDialogHeader>
        <form noValidate onSubmit={handleSubmit(save)}>
          <fieldset disabled={update.isPending} className="grid min-w-0 gap-4">
            <label className="grid gap-1.5">
              이름
              <CamoInput
                {...register('name', {
                  validate: (value) =>
                    !!value.trim() || '이름을 입력해 주세요.',
                  maxLength: {
                    value: 200,
                    message: '이름은 200자 이하로 입력해 주세요.',
                  },
                })}
                required
                maxLength={200}
                aria-invalid={!!errors.name}
                aria-describedby={
                  errors.name ? `${formId}-name-error` : undefined
                }
              />
              {errors.name && (
                <span
                  id={`${formId}-name-error`}
                  role="alert"
                  className="text-destructive text-sm"
                >
                  {errors.name.message}
                </span>
              )}
            </label>
            <label className="grid gap-1.5">
              전화번호
              <CamoInput
                type="tel"
                {...register('phone', {
                  required: '전화번호를 입력해 주세요.',
                  pattern: {
                    value: /^[0-9]{1,12}$/,
                    message: '전화번호는 숫자 1~12자리로 입력해 주세요.',
                  },
                })}
                inputMode="numeric"
                pattern="[0-9]{1,12}"
                title="숫자 1~12자리"
                maxLength={12}
                required
                aria-invalid={!!errors.phone}
                aria-describedby={
                  errors.phone ? `${formId}-phone-error` : undefined
                }
              />
              {errors.phone && (
                <span
                  id={`${formId}-phone-error`}
                  role="alert"
                  className="text-destructive text-sm"
                >
                  {errors.phone.message}
                </span>
              )}
            </label>
            {admin && (
              <label className="grid gap-1.5">
                권한
                <CamoNativeSelect
                  {...register('role', {
                    validate: (value) =>
                      value === 'MEMBER' ||
                      value === 'ADMIN' ||
                      '권한을 선택해 주세요.',
                  })}
                  className="w-full"
                  aria-invalid={!!errors.role}
                  aria-describedby={
                    errors.role ? `${formId}-role-error` : undefined
                  }
                >
                  <option value="MEMBER">회원 (MEMBER)</option>
                  <option value="ADMIN">관리자 (ADMIN)</option>
                </CamoNativeSelect>
                {errors.role && (
                  <span
                    id={`${formId}-role-error`}
                    role="alert"
                    className="text-destructive text-sm"
                  >
                    {errors.role.message}
                  </span>
                )}
              </label>
            )}
            {admin && (
              <p className="text-xs leading-5 text-[#657767]">
                권한을 변경하면{' '}
                {self
                  ? '다시 로그인해야 합니다.'
                  : '해당 사용자의 세션이 종료됩니다.'}
              </p>
            )}
            {errors.root && (
              <p role="alert" className="text-destructive">
                {errors.root.message}
              </p>
            )}
            <CamoDialogFooter>
              <CamoButton
                variant="outline"
                type="button"
                onClick={() => setOpen(false)}
              >
                취소
              </CamoButton>
              <CamoButton type="submit">
                {update.isPending ? '저장 중…' : '저장'}
              </CamoButton>
            </CamoDialogFooter>
          </fieldset>
        </form>
      </CamoDialogContent>
    </CamoDialog>
  );
}
