import { createHash, timingSafeEqual } from 'node:crypto';

const MIN_TOKEN_LENGTH = 24;

function digest(value) {
  return createHash('sha256').update(value, 'utf8').digest();
}

// Single-user auth: the client sends the APP_TOKEN env var as a bearer token.
export function isAuthorized(req) {
  const expected = process.env.APP_TOKEN || '';
  if (expected.length < MIN_TOKEN_LENGTH) return false;
  const header = req.headers?.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return false;
  return timingSafeEqual(digest(token), digest(expected));
}
