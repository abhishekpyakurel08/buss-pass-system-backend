import crypto from 'crypto';

export interface OTPResult {
    otp: string;
    expiry: Date;
}

export const generateOTP = (): OTPResult => {
    const otpLength = parseInt(process.env.OTP_LENGTH || '6', 10);
    const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES || '10', 10);

    // Generate random OTP
    const otp = crypto
        .randomInt(0, Math.pow(10, otpLength))
        .toString()
        .padStart(otpLength, '0');

    // Set expiry time
    const expiry = new Date();
    expiry.setMinutes(expiry.getMinutes() + expiryMinutes);

    return { otp, expiry };
};

export const verifyOTP = (
    providedOTP: string,
    storedOTP: string,
    otpExpiry: Date
): boolean => {
    // Check if OTP has expired
    if (new Date() > otpExpiry) {
        return false;
    }

    // Compare OTPs
    return providedOTP === storedOTP;
};

export const generateResetToken = (): string => {
    return crypto.randomBytes(32).toString('hex');
};

export const hashToken = (token: string): string => {
    return crypto.createHash('sha256').update(token).digest('hex');
};
