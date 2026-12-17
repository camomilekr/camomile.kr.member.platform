import { getSchemaPath, type SchemaObject } from '@nestjs/swagger';

export const ref = (name: string) => ({ $ref: getSchemaPath(name) });

export function object(properties: Record<string, SchemaObject>): SchemaObject {
  const keys = Object.keys(properties);
  return {
    type: 'object',
    additionalProperties: false,
    properties,
    ...(keys.length && { required: keys }),
    example: Object.fromEntries(
      keys.map((key) => [key, properties[key].example]),
    ),
  };
}

export function text(
  description: string,
  example: string,
  constraints: SchemaObject = {},
): SchemaObject {
  return { type: 'string', description, example, ...constraints };
}
export function integer(
  description: string,
  example: number,
  minimum = 0,
  maximum?: number,
): SchemaObject {
  return { type: 'integer', description, example, minimum, maximum };
}
export function time(
  description: string,
  example = '2026-12-17T01:00:00.000Z',
) {
  return text(description + ' (UTC)', example, { format: 'date-time' });
}
export function list(
  description: string,
  model: string,
  example: unknown[],
): SchemaObject {
  return { type: 'array', description, items: ref(model), example };
}
