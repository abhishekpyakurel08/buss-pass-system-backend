import QRCode from 'qrcode';
import crypto from 'crypto';
import { logger } from './logger';

export interface QRCodeData {
    passId: string;
    userId: string;
    timestamp: number;
    nonce: string;
}

export const generateQRCode = async (
    passId: string,
    userId: string
): Promise<{ qrCode: string; nonce: string }> => {
    try {
        const nonce = crypto.randomBytes(16).toString('hex');
        const qrData: QRCodeData = {
            passId,
            userId,
            timestamp: Date.now(),
            nonce,
        };

        const dataString = JSON.stringify(qrData);
        const qrCodeBase64 = await QRCode.toDataURL(dataString, {
            errorCorrectionLevel: 'H',
            type: 'image/png',
            width: 300,
            margin: 2,
        });

        return { qrCode: qrCodeBase64, nonce };
    } catch (error: any) {
        logger.error('Error generating QR code:', error);
        throw new Error('Failed to generate QR code');
    }
};

export const parseQRCode = (qrString: string): QRCodeData | null => {
    try {
        const data: QRCodeData = JSON.parse(qrString);

        // Validate QR code freshness (18 seconds as per requirements)
        const now = Date.now();
        const qrAge = (now - data.timestamp) / 1000;

        if (qrAge > 18) {
            logger.warn(`QR code expired: age ${qrAge}s`);
            return null;
        }

        return data;
    } catch (error) {
        logger.error('Error parsing QR code:', error);
        return null;
    }
};

export const shouldRefreshQRCode = (lastRefresh: Date): boolean => {
    const refreshInterval = parseInt(process.env.QR_CODE_REFRESH_SECONDS || '18', 10);
    const now = Date.now();
    const lastRefreshTime = new Date(lastRefresh).getTime();
    const elapsedSeconds = (now - lastRefreshTime) / 1000;

    return elapsedSeconds >= refreshInterval;
};
