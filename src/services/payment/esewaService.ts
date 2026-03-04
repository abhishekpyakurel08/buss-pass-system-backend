import axios from 'axios';
import crypto from 'crypto';
import { logger } from '../../utils/logger';

export interface EsewaPaymentRequest {
    amount: number;
    transactionId: string;
    productName: string;
    successUrl?: string;
    failureUrl?: string;
}

export interface EsewaPaymentResponse {
    paymentUrl: string;
    transactionId: string;
}

export interface EsewaVerificationParams {
    oid: string;
    amt: string;
    refId: string;
}

export class EsewaService {
    private baseUrl: string;
    private serviceCode: string;
    private successUrl: string;
    private failureUrl: string;

    constructor() {
        this.baseUrl = process.env.ESEWA_BASE_URL || 'https://uat.esewa.com.np/epay/main';
        this.serviceCode = process.env.ESEWA_SERVICE_CODE || 'EPAYTEST';
        this.successUrl = process.env.ESEWA_SUCCESS_URL || 'http://localhost:5000/api/payment/esewa/callback';
        this.failureUrl = process.env.ESEWA_FAILURE_URL || 'http://localhost:5000/api/payment/esewa/failure';
    }

    async initiatePayment(request: EsewaPaymentRequest): Promise<EsewaPaymentResponse> {
        try {
            const { amount, transactionId, successUrl, failureUrl } = request;

            // eSewa payment parameters
            const paymentData = {
                amt: amount.toFixed(2),
                psc: '0',
                pdc: '0',
                txAmt: '0',
                tAmt: amount.toFixed(2),
                pid: transactionId,
                scd: this.serviceCode,
                su: successUrl || this.successUrl,
                fu: failureUrl || this.failureUrl,
            };

            // Create payment URL with query parameters
            const params = new URLSearchParams(paymentData);
            const paymentUrl = `${this.baseUrl}?${params.toString()}`;

            logger.info(`eSewa payment initiated: ${transactionId}, amount: ${amount}`);

            return {
                paymentUrl,
                transactionId,
            };
        } catch (error: any) {
            logger.error('eSewa payment initiation error:', error);
            throw new Error('Failed to initiate eSewa payment');
        }
    }

    async verifyPayment(params: EsewaVerificationParams): Promise<boolean> {
        try {
            const { oid, amt, refId } = params;

            // eSewa verification URL
            const verificationUrl = `${this.baseUrl}/api/epay/verification`;

            const verificationData = {
                amt,
                rid: refId,
                pid: oid,
                scd: this.serviceCode,
            };

            // Make verification request
            const response = await axios.post(verificationUrl, verificationData, {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
            });

            // Check response
            if (response.data && response.data.status === 'SUCCESS') {
                logger.info(`eSewa payment verified: ${oid}`);
                return true;
            }

            logger.warn(`eSewa payment verification failed: ${oid}`);
            return false;
        } catch (error: any) {
            logger.error('eSewa payment verification error:', error);
            return false;
        }
    }

    generateSignature(data: string): string {
        return crypto.createHash('sha256').update(data).digest('hex');
    }
}

export const esewaService = new EsewaService();
