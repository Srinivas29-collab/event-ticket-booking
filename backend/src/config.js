import 'dotenv/config';

export function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  if (!env.JWT_SECRET && isProd) {
    throw new Error('JWT_SECRET must be set in production');
  }
  return {
    port: Number(env.PORT) || 4000,
    jwtSecret: env.JWT_SECRET || 'dev-only-insecure-secret',
    jwtExpiresIn: env.JWT_EXPIRES_IN || '1d',
    dbPath: env.DB_PATH || './data/tickets.db',
    bcryptRounds: 10,
  };
}
