const defaults = {
  REGISTER: [5, 600],
  LOGIN: [20, 60],
  FAILURE: [5, 600],
  REFRESH: [30, 60],
  INVALID_REFRESH: [30, 60],
  PASSWORD: [5, 600],
  PASSWORD_FORGOT: [10, 600],
  PASSWORD_RESET: [10, 600],
  VERIFICATION_SEND: [5, 600],
  VERIFICATION_RESEND: [10, 600],
  VERIFICATION_VERIFY: [30, 600],
  VERIFICATION_FAILURE: [10, 600],
} as const;

export type Action = keyof typeof defaults;
export type RatePolicy = Record<Action, { limit: number; seconds: number }>;

function positive(
  config: Record<string, unknown>,
  key: string,
  fallback: number,
) {
  const raw = config[key] ?? String(fallback);
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || Number(raw) > 86400)
    throw new Error(`${key} must be an integer between 1 and 86400`);
  return Number(raw);
}

export function ratePolicy(config: Record<string, unknown>): RatePolicy {
  const rules = {} as RatePolicy;
  for (const action of Object.keys(defaults) as Action[]) {
    const [limit, seconds] = defaults[action];
    rules[action] = {
      limit: positive(config, 'RATE_' + action, limit),
      seconds: positive(config, 'RATE_' + action + '_SECONDS', seconds),
    };
  }
  return rules;
}
