import type { Request } from 'express';
import { type Options, stdSerializers } from 'pino-http';
import { type LoggedResponse, responseBody } from './response-body.middleware';

const sensitiveKeys = new Set([
  'resettoken',
  'resettokenhash',
  'verificationid',
  'verificationsecret',
  'codehash',
  'credentialbinding',
  'password',
  'passwordhash',
  'passwordconfirmation',
  'currentpassword',
  'newpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'setcookie',
  'secret',
  'sessionid',
  'sessionhash',
  'sessionsecret',
  'clientsecret',
  'apikey',
  'opsapikey',
]);

function maskSensitiveValues(value: unknown, request = false): unknown {
  if (Buffer.isBuffer(value)) return '[Binary body omitted]';
  if (Array.isArray(value))
    return value.map((item) => maskSensitiveValues(item, request));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        (request && key.toLowerCase() === 'code') ||
        sensitiveKeys.has(key.replace(/[-_]/g, '').toLowerCase())
          ? '[Redacted]'
          : maskSensitiveValues(item, request),
      ]),
    );
  }
  return value;
}

const isOps = (req: Request) => /^\/api\/ops(?:\/|$)/i.test(req.path);

export const loggerOptions: Options = {
  level: process.env.LOG_LEVEL ?? 'info',
  // Serialize the request at completion, when its parsed body is available.
  quietReqLogger: true,
  quietResLogger: true,
  wrapSerializers: false,
  serializers: {
    req: (req: Request) => ({
      ...stdSerializers.req(req),
      url: isOps(req) ? '/api/ops' : req.originalUrl.split('?')[0],
      ...(isOps(req) ? { params: '[Redacted]' } : {}),
      query: isOps(req) ? '[Redacted]' : maskSensitiveValues(req.query, true),
      headers: maskSensitiveValues(req.headers, true),
      body: /^(?:\/api\/auth\/(?:activate|password)|\/api\/verification|\/api\/ops)(?:\/|$)/i.test(
        req.path,
      )
        ? '[Redacted]'
        : maskSensitiveValues(req.body, true),
    }),
    res: (res: LoggedResponse) => ({
      ...stdSerializers.res(res),
      headers: maskSensitiveValues(res.getHeaders()),
      body: isOps(res.req)
        ? '[Redacted]'
        : maskSensitiveValues(res[responseBody]),
    }),
    // Database errors can include password hashes in query parameters or failing rows.
    err: (error: Error) =>
      'parameters' in error || 'driverError' in error
        ? { type: error.name, message: 'Database operation failed' }
        : stdSerializers.err(error),
  },
  customSuccessObject: (req, _res, value: Record<string, unknown>) => ({
    ...value,
    req,
  }),
  customErrorObject: (req, _res, _error, value: Record<string, unknown>) => ({
    ...value,
    req,
  }),
  customLogLevel: (_req, res, error) => {
    if (res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    if (error) return 'error';
    return 'info';
  },
};
