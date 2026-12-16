import { BadRequestException } from '@nestjs/common';

type Query = Record<string, unknown>;

export function validateQuery(query: Query, key?: 'days' | 'limit') {
  if (Object.keys(query).some((name) => name !== key))
    throw new BadRequestException();
}

export function daysOf(query: Query) {
  validateQuery(query, 'days');
  const { days } = query;
  if (days === undefined) return 7;
  if (days !== '7' && days !== '14' && days !== '30' && days !== '90')
    throw new BadRequestException();
  return Number(days);
}

export function limitOf(query: Query) {
  validateQuery(query, 'limit');
  const { limit } = query;
  if (limit === undefined) return 5;
  if (
    typeof limit !== 'string' ||
    !/^[1-9][0-9]?$/.test(limit) ||
    Number(limit) > 20
  )
    throw new BadRequestException();
  return Number(limit);
}
