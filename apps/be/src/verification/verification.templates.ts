function codeMail(to: string, code: string, seconds: number, label: string) {
  const duration =
    seconds % 3600 === 0
      ? seconds / 3600 + '시간'
      : seconds % 60 === 0
        ? seconds / 60 + '분'
        : seconds + '초';
  return {
    to,
    subject: `[Member Platform] ${label} 인증`,
    text: `Member Platform ${label} 인증번호는 ${code}입니다. 발급 후 ${duration} 동안 유효합니다.\n본인이 요청하지 않으셨다면 이 메일을 무시해 주세요. 인증번호를 다른 사람에게 알려주지 마세요.`,
  };
}

export function activationMail(to: string, code: string, seconds: number) {
  return codeMail(to, code, seconds, '회원가입 이메일');
}
export function recoveryMail(to: string, code: string, seconds: number) {
  return codeMail(to, code, seconds, '비밀번호 재설정');
}
export function changedMail(to: string, at: Date) {
  return {
    to,
    subject: '[Member Platform] 비밀번호 변경 완료',
    text: `Member Platform 계정의 비밀번호가 변경되었습니다.\n변경 시각 (UTC) ${at.toISOString()}\n본인이 변경하지 않으셨다면 즉시 비밀번호를 재설정해 주세요.`,
  };
}
