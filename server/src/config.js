require('dotenv').config();
const env = process.env;

const isProd = env.NODE_ENV === 'production';
const jwtSecret = env.JWT_SECRET || 'dev-secret-change-me';
if (isProd && jwtSecret === 'dev-secret-change-me') {
  throw new Error('Set a strong JWT_SECRET in production');
}

const dbDriver = env.DB_DRIVER || (env.NODE_ENV === 'test' || env.DB_FILE ? 'sqlite' : 'mariadb');

const live = env.MTN_ENV === 'production';
const product = prefix => ({
  subscriptionKey: env[`MTN_${prefix}_SUBSCRIPTION_KEY`] || '',
  user: env[`MTN_${prefix}_API_USER`] || '',
  apiKey: env[`MTN_${prefix}_API_KEY`] || '',
});

module.exports = {
  port: Number(env.PORT) || 4000,
  isProd,
  isTest: env.NODE_ENV === 'test',
  jwtSecret,
  database: {
    driver: dbDriver,
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT) || 3306,
    name: env.DB_NAME || 'vsla_db',
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
  },
  defaultInterestPercent: Number(env.DEFAULT_INTEREST_PERCENT ?? 5),
  defaultLoanMultiplier: Number(env.DEFAULT_LOAN_MULTIPLIER ?? 3),
  momoProvider: env.MOMO_PROVIDER || 'mock',
  airtel: {
    baseUrl:
      env.AIRTEL_BASE_URL ||
      (env.AIRTEL_ENV === 'production'
        ? 'https://openapi.airtel.africa'
        : 'https://openapiuat.airtel.africa'),
    clientId: env.AIRTEL_CLIENT_ID || '',
    clientSecret: env.AIRTEL_CLIENT_SECRET || '',
    country: env.AIRTEL_COUNTRY || 'UG',
    currency: env.AIRTEL_CURRENCY || 'UGX',
  },
  minAmount: 500,
  maxAmount: 10000000,
  mtn: {
    baseUrl:
      env.MTN_BASE_URL ||
      (live ? 'https://proxy.momoapi.mtn.com' : 'https://sandbox.momodeveloper.mtn.com'),
    targetEnv: env.MTN_TARGET_ENV || (live ? 'mtnuganda' : 'sandbox'),
    currency: env.MTN_CURRENCY || (live ? 'UGX' : 'EUR'),
    callbackUrl: env.MTN_CALLBACK_URL || '',
    collection: product('COLLECTION'),
    disbursement: product('DISBURSEMENT'),
  },
};
