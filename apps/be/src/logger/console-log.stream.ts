import { type DestinationStream } from 'pino';

const levels: Record<number, { label: string; color: number }> = {
  10: { label: 'TRACE', color: 90 },
  20: { label: 'DEBUG', color: 34 },
  30: { label: 'INFO', color: 32 },
  40: { label: 'WARN', color: 33 },
  50: { label: 'ERROR', color: 31 },
  60: { label: 'FATAL', color: 35 },
};

interface LogRecord extends Record<string, unknown> {
  time: number;
  level: number;
  msg?: string;
}

function formatTime(time: number): string {
  const date = new Date(time);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}:` +
    pad(date.getMilliseconds(), 3)
  );
}

// Pino passes each serialized JSON record to this destination after serializers run.
export function createConsoleLogStream(
  output: DestinationStream = process.stdout,
  colorize = process.env.NO_COLOR === undefined,
): DestinationStream {
  const color = (text: string, code: number) =>
    colorize ? `\u001b[${code}m${text}\u001b[0m` : text;

  return {
    write(line: string) {
      const record = JSON.parse(line) as LogRecord;
      const level = levels[record.level];
      const body = Object.fromEntries(
        Object.entries(record).filter(
          ([key]) => !['time', 'level', 'msg', 'pid', 'hostname'].includes(key),
        ),
      );
      const message = (record.msg ?? '')
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n');

      output.write(
        `${color(`[${formatTime(record.time)}]`, 36)} ` +
          `${color(level?.label ?? String(record.level), level?.color ?? 37)} : ` +
          `${message} : ${JSON.stringify(body)}\n`,
      );
    },
  };
}
