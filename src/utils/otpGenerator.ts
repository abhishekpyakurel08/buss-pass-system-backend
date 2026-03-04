import crypto from 'crypto';
import { logger } from './logger';

export interface OTPResult {
    otp: string;
    expiry: Date;
    issuedAt: Date;
}

export interface OTPVerifyResult {
    valid: boolean;
    reason?: 'EXPIRED' | 'INVALID' | 'OK';
}

/**
 * Generates a cryptographically secure OTP with configurable length and expiry.
 * Uses crypto.randomInt for uniform distribution with no modulo bias.
 */
export const generateOTP = (): OTPResult => {
    const otpLength = parseInt(process.env.OTP_LENGTH || '6', 10);
    const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES || '10', 10);

    // Generate random OTP using crypto for secure uniform distribution
    const otp = crypto
        .randomInt(0, Math.pow(10, otpLength))
        .toString()
        .padStart(otpLength, '0');

    const issuedAt = new Date();
    const expiry = new Date(issuedAt.getTime() + expiryMinutes * 60 * 1000);

    logger.debug(`OTP generated — expires at ${expiry.toISOString()}`);

    return { otp, expiry, issuedAt };
};

/**
 * Verifies OTP using constant-time comparison to prevent timing attacks.
 * Returns a structured result with a reason code for better error handling.
 */
export const verifyOTP = (
    providedOTP: string,
    storedOTP: string,
    otpExpiry: Date
): OTPVerifyResult => {
    // Check expiry first
    if (new Date() > otpExpiry) {
        logger.warn('OTP verification failed: token expired');
        return { valid: false, reason: 'EXPIRED' };
    }

    // Constant-time comparison to prevent timing side-channel attacks
    const provided = Buffer.from(providedOTP.padEnd(10));
    const stored = Buffer.from(storedOTP.padEnd(10));

    const isMatch = provided.length === stored.length
        && crypto.timingSafeEqual(provided, stored);

    if (!isMatch) {
        logger.warn('OTP verification failed: invalid token');
        return { valid: false, reason: 'INVALID' };
    }

    return { valid: true, reason: 'OK' };
};

/**
 * Generates a 256-bit cryptographically secure random reset token.
 */
export const generateResetToken = (): string => {
    return crypto.randomBytes(32).toString('hex');
};

/**
 * Hashes a token with SHA-256 for safe storage/comparison.
 */
export const hashToken = (token: string): string => {
    return crypto.createHash('sha256').update(token).digest('hex');
};

/**
 * Generates a numeric PIN of the given digit length (default 4).
 * Suitable for secondary verification steps.
 */
export const generateSecurePin = (digits: number = 4): string => {
    return crypto
        .randomInt(0, Math.pow(10, digits))
        .toString()
        .padStart(digits, '0');
};
