function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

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
    html: `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${label} 인증</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f3f6f0;color:#273d36;font-family:Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;-webkit-text-size-adjust:100%;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f6f0;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e1e8dc;border-radius:16px;">
            <tr>
              <td style="padding:32px 24px 24px;border-bottom:1px solid #edf0e9;">
                <p style="margin:0 0 24px;font-size:22px;line-height:30px;font-weight:700;color:#355b46;">camomile.</p>
                <h1 style="margin:0 0 12px;font-size:24px;line-height:34px;letter-spacing:-0.5px;">${label} 인증번호</h1>
                <p style="margin:0;font-size:15px;line-height:26px;color:#66755f;">진행 중인 화면에 아래 인증번호를 입력해 주세요.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:28px 24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#edf3e8;border:1px solid #dbe6d3;border-radius:12px;">
                  <tr>
                    <td align="center" style="padding:22px 8px;">
                      <p style="margin:0 0 10px;font-size:13px;line-height:20px;color:#526a49;">인증번호</p>
                      <p dir="ltr" style="margin:0;font-family:'Courier New',monospace;font-size:40px;line-height:52px;font-weight:700;letter-spacing:8px;color:#274b36;white-space:nowrap;">${escapeHtml(code)}</p>
                    </td>
                  </tr>
                </table>
                <p style="margin:18px 0 0;font-size:14px;line-height:24px;color:#66755f;">발급 후 <strong style="color:#355b46;">${duration}</strong> 동안 유효합니다.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 24px 32px;">
                <p style="margin:0;font-size:13px;line-height:23px;color:#6c7867;">인증번호를 다른 사람에게 알려주지 마세요.<br />본인이 요청하지 않으셨다면 이 메일을 무시해 주세요.</p>
              </td>
            </tr>
          </table>
          <p style="margin:20px 0 0;font-size:12px;line-height:20px;color:#76836f;">Camomile · Member Platform</p>
        </td>
      </tr>
    </table>
  </body>
</html>`,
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
