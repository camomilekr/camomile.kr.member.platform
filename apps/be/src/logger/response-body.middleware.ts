import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export const responseBody = Symbol('responseBody');
export type LoggedResponse = Response & { [responseBody]?: unknown };

@Injectable()
export class ResponseBodyMiddleware implements NestMiddleware {
  use(req: Request, res: LoggedResponse, next: NextFunction) {
    const send = res.send;

    res.send = function (body: unknown) {
      // Express는 오류 응답도 JSON 문자열로 바꾼 뒤 send를 호출합니다. 여기서 최종 응답을 확인합니다.
      let loggedBody = body;
      if (
        typeof body === 'string' &&
        this.getHeader('content-type')?.toString().includes('json')
      ) {
        try {
          loggedBody = JSON.parse(body) as unknown;
        } catch {
          // JSON으로 읽을 수 없는 응답은 원래 문자열을 유지합니다.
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
