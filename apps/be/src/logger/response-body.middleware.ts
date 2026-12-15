import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export const responseBody = Symbol('responseBody');
export type LoggedResponse = Response & { [responseBody]?: unknown };

@Injectable()
export class ResponseBodyMiddleware implements NestMiddleware {
  use(req: Request, res: LoggedResponse, next: NextFunction) {
    const send = res.send;

    res.send = function (body: unknown) {
      // Express serializes JSON before calling send, including exception responses.
      let loggedBody = body;
      if (
        typeof body === 'string' &&
        this.getHeader('content-type')?.toString().includes('json')
      ) {
        try {
          loggedBody = JSON.parse(body) as unknown;
        } catch {
          // Preserve plain text if a handler sends invalid JSON.
        }
      }
      this[responseBody] =
        req.method === 'HEAD' || [204, 304].includes(this.statusCode)
          ? undefined
          : Buffer.isBuffer(loggedBody)
            ? '[Binary body omitted]'
            : loggedBody;
      return send.call(this, body);
    };

    next();
  }
}
