import { badRequest } from '../errors.js';

export function parseId(value, label = 'id') {
  const n = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(n) || n < 1) {
    throw badRequest(`Invalid ${label}`);
  }
  return n;
}

export const isPositiveInt = (v) => Number.isInteger(v) && v > 0;
