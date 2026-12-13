/** Money is stored as integer minor units (e.g. cents) to avoid floating-point errors. */
export function toMinorUnits(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  const minor = Math.round(amount * 100);
  if (Math.abs(amount * 100 - minor) > 1e-6) return null; // more than 2 decimal places
  return minor;
}
export const fromMinorUnits = (minor) => minor / 100;
