export function activationMail(to: string, code: string, seconds: number) {
  const duration =
    seconds % 3600 === 0
      ? seconds / 3600 + '시간'
      : seconds % 60 === 0
        ? seconds / 60 + '분'
        : seconds + '초';
  return {
    to,
    subject: '[Member Platform] 회원가입 이메일 인증',
    text: `Member Platform 회원가입 인증번호는 ${code}입니다. 발급 후 ${duration} 동안 유효합니다.\n본인이 요청하지 않으셨다면 이 메일을 무시해 주세요. 인증번호를 다른 사람에게 알려주지 마세요.`,
  };
}
