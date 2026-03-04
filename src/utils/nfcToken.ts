import crypto from 'crypto';
import { logger } from './logger';

const NFC_SHARED_SECRET = process.env.NFC_SHARED_SECRET || 'your-default-nfc-secret-at-least-32';
const ALGORITHM = 'aes-256-gcm';

/**
 * Generates an encrypted and signed token for NFC cards.
 * Data includes UID, balance, and expiry date.
 */
export const generateNFCToken = (uid: string, balance: number, expires: Date): string => {
    try {
        const iv = crypto.randomBytes(12);
        // Ensure secret is 32 bytes for aes-256
        const key = Buffer.from(NFC_SHARED_SECRET.padEnd(32).slice(0, 32));
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        
        const data = JSON.stringify({ 
            u: uid, 
            b: balance, 
            e: expires.getTime() 
        });
        
        let encrypted = cipher.update(data, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        
        const authTag = cipher.getAuthTag().toString('hex');
        
        // Format: iv:authTag:encrypted (hex)
        return `${iv.toString('hex')}:${authTag}:${encrypted}`;
    } catch (error) {
        logger.error('Error generating NFC token:', error);
        throw new Error('Failed to generate NFC token');
    }
};

/**
 * Decrypts and verifies an NFC token.
 * Returns the data if valid, null otherwise.
 */
export const decryptNFCToken = (token: string): { u: string, b: number, e: number } | null => {
    try {
        if (!token || !token.includes(':')) return null;

        const [ivHex, authTagHex, encryptedHex] = token.split(':');
        if (!ivHex || !authTagHex || !encryptedHex) return null;

        const iv = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');
        const key = Buffer.from(NFC_SHARED_SECRET.padEnd(32).slice(0, 32));
        
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        decipher.setAuthTag(authTag);
        
        let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        
        const data = JSON.parse(decrypted);
        return data;
    } catch (error) {
        logger.warn('NFC token decryption failed. Token likely tampered or invalid key.');
        return null;
    }
};

/**
 * Verifies that the card data matches the token signature.
 */
export const verifyCardAuthenticity = (
    physicalUid: string, 
    physicalBalance: number, 
    physicalExpiry: Date, 
    token: string
): boolean => {
    const decoded = decryptNFCToken(token);
    if (!decoded) return false;

    // Check if UID inside token matches physical UID
    if (decoded.u !== physicalUid) return false;

    // Check if Balance matches (to prevent manual modification of plaintext balance on card)
    if (decoded.b !== physicalBalance) return false;

    // Check if Expiry matches
    if (Math.floor(decoded.e / 1000) !== Math.floor(physicalExpiry.getTime() / 1000)) return false;

    return true;
};
