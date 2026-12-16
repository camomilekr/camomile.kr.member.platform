export function verificationPolicy(config: Record<string, unknown>) {
  function positive(key: string, fallback: number) {
    const raw = config[key] ?? String(fallback);
    if (
      typeof raw !== 'string' ||
      !/^[1-9]\d*$/.test(raw) ||
      Number(raw) > 86400
    )
      throw new Error(key + ' must be an integer between 1 and 86400');
    return Number(raw);
  }
  const ttl = positive('VERIFICATION_TTL_SECONDS', 3600);
  const resend = positive('VERIFICATION_RESEND_SECONDS', 60);
  if (resend >= ttl)
    throw new Error(
      'VERIFICATION_RESEND_SECONDS must be shorter than VERIFICATION_TTL_SECONDS',
    );
  return {
    ttl,
    resend,
    resetTtl: positive('PASSWORD_RESET_TTL_SECONDS', 600),
    attempts: positive('VERIFICATION_MAX_ATTEMPTS', 5),
  };
}
