import { logger } from '../utils/logger';

const REQUIRED_ENV = [
    'NODE_ENV',
    'PORT',
    'MONGODB_URI',
    'REDIS_URL',
    'JWT_SECRET',
    'RESEND_API_KEY',
    'RESEND_FROM',
    'NFC_SHARED_SECRET'
];

export const validateEnv = () => {
    const missing = REQUIRED_ENV.filter(key => !process.env[key]);

    if (missing.length > 0) {
        logger.error(`❌ Critical Environment Variables Missing: ${missing.join(', ')}`);
        logger.error('The system cannot start without these configurations.');
        process.exit(1);
    }

    // Additional type checks for specific variables
    if (isNaN(Number(process.env.PORT))) {
        logger.error('❌ Invalid Env: PORT must be a number');
        process.exit(1);
    }

    logger.info('✅ Environment variables validated successfully.');
};
