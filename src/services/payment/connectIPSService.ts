import crypto from 'crypto';
import { logger } from '../../utils/logger';

export interface ConnectIPSPaymentRequest {
    amount: number;
    transactionId: string;
    productName: string;
    bankCode?: string;
}

export interface ConnectIPSPaymentResponse {
    paymentUrl: string;
    token: string;
    transactionId: string;
}

export interface Bank {
    code: string;
    name: string;
    logo?: string;
}

export class ConnectIPSService {
    private baseUrl: string;
    private merchantId: string;
    private appId: string;
    private appName: string;
    private hashSecret: string;

    constructor() {
        this.baseUrl = process.env.CONNECTIPS_BASE_URL || 'https://uat.connectips.com:7443/connectipswebgw/loginpage';
        this.merchantId = process.env.CONNECTIPS_MERCHANT_ID || '';
        this.appId = process.env.CONNECTIPS_APP_ID || 'MER-APP-001';
        this.appName = process.env.CONNECTIPS_APP_NAME || 'SmartBusPass';
        this.hashSecret = process.env.CONNECTIPS_HASH_SECRET || '';
    }

    async initiatePayment(request: ConnectIPSPaymentRequest): Promise<ConnectIPSPaymentResponse> {
        try {
            const { amount, transactionId, productName } = request;

            const now = new Date();
            const txnDate = now.toISOString().split('T')[0]; // YYYY-MM-DD

            // Generate payment token (SHA256 hash)
            const tokenData = `${this.merchantId},${this.appId},${transactionId},${amount},${this.hashSecret}`;
            const token = this.generateHash(tokenData);

            const paymentData = {
                MERCHANTID: this.merchantId,
                APPID: this.appId,
                APPNAME: this.appName,
                TXNID: transactionId,
                TXNDATE: txnDate,
                TXNCRNCY: 'NPR',
                TXNAMT: amount.toFixed(2),
                REFERENCEID: transactionId,
                REMARKS: productName,
                PARTICULARS: productName,
                TOKEN: token,
            };

            // Create payment URL
            const params = new URLSearchParams(paymentData);
            const paymentUrl = `${this.baseUrl}?${params.toString()}`;

            logger.info(`Connect IPS payment initiated: ${transactionId}, amount: ${amount}`);

            return {
                paymentUrl,
                token,
                transactionId,
            };
        } catch (error: any) {
            logger.error('Connect IPS payment initiation error:', error);
            throw new Error('Failed to initiate Connect IPS payment');
        }
    }

    async verifyPayment(transactionId: string, responseToken: string): Promise<boolean> {
        try {
            // Verify the response token
            const expectedToken = this.generateHash(`${this.merchantId},${transactionId},${this.hashSecret}`);

            if (responseToken === expectedToken) {
                logger.info(`Connect IPS payment verified: ${transactionId}`);
                return true;
            }

            logger.warn(`Connect IPS payment verification failed: ${transactionId}`);
            return false;
        } catch (error: any) {
            logger.error('Connect IPS payment verification error:', error);
            return false;
        }
    }

    generateHash(data: string): string {
        return crypto.createHash('sha256').update(data).digest('hex').toUpperCase();
    }

    getBankList(): Bank[] {
        // List of major banks in Nepal that support Connect IPS
        return [
            { code: 'NIBL', name: 'Nepal Investment Bank' },
            { code: 'GBIME', name: 'Global IME Bank' },
            { code: 'NABIL', name: 'Nabil Bank' },
            { code: 'NICA', name: 'NIC Asia Bank' },
            { code: 'SCB', name: 'Standard Chartered Bank' },
            { code: 'HBL', name: 'Himalayan Bank' },
            { code: 'NBL', name: 'Nepal Bank Limited' },
            { code: 'RBB', name: 'Rastriya Banijya Bank' },
            { code: 'PRABHUB', name: 'Prabhu Bank' },
            { code: 'SBI', name: 'Nepal SBI Bank' },
            { code: 'EBL', name: 'Everest Bank' },
            { code: 'NBB', name: 'Nepal Bangladesh Bank' },
            { code: 'CZBIL', name: 'Citizens Bank International' },
            { code: 'PRIME', name: 'Prime Commercial Bank' },
            { code: 'SUNRISE', name: 'Sunrise Bank' },
            { code: 'KUMARI', name: 'Kumari Bank' },
            { code: 'LAXMI', name: 'Laxmi Bank' },
            { code: 'SANIMA', name: 'Sanima Bank' },
            { code: 'MEGA', name: 'Mega Bank Nepal' },
            { code: 'NMB', name: 'NMB Bank' },
        ];
    }
}

export const connectIPSService = new ConnectIPSService();
