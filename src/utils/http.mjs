import crypto from 'node:crypto';

/** Domain error with an explicit HTTP status code. */
export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

/** Generate a prefixed unique identifier. */
export function createId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/** Send a JSON response with consistent headers. */
export function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/** Parse a JSON request body safely with a size cap. */
export async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new AppError('Размер запроса превышает допустимый лимит', 413);
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError('Некорректный JSON в теле запроса', 400);
  }
}

/** Ensure a required non-empty string field is present. */
export function requireText(value, fieldLabel, maxLength = 500) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(`Поле «${fieldLabel}» обязательно`, 400);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(`Поле «${fieldLabel}» слишком длинное (макс. ${maxLength} символов)`, 400);
  }
  return trimmed;
}
