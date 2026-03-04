import axios from 'axios';
import { logger } from '../../utils/logger';

export interface KhaltiPaymentRequest {
    amount: number; // Amount in paisa (1 NPR = 100 paisa)
    transactionId: string;
    productName: string;
    productUrl?: string;
}

export interface KhaltiPaymentResponse {
    pidx: string;
    payment_url: string;
    expires_at: string;
    expires_in: number;
}

export interface KhaltiVerificationResponse {
    pidx: string;
    total_amount: number;
    status: string;
    transaction_id: string;
    fee: number;
    refunded: boolean;
}

export class KhaltiService {
    private baseUrl: string;
    private secretKey: string;
    private returnUrl: string;
    private websiteUrl: string;

    constructor() {
        this.baseUrl = process.env.KHALTI_BASE_URL || 'https://a.khalti.com/api/v2/';
        this.secretKey = process.env.KHALTI_SECRET_KEY || '';
        this.returnUrl = process.env.KHALTI_RETURN_URL || 'http://localhost:5000/api/payment/khalti/callback';
        this.websiteUrl = process.env.KHALTI_WEBSITE_URL || 'http://localhost:3000';
    }

    async initiatePayment(request: KhaltiPaymentRequest): Promise<KhaltiPaymentResponse> {
        try {
            const { amount, transactionId, productName } = request;

            // Amount should be in paisa
            const amountInPaisa = Math.round(amount * 100);

            const paymentData = {
                return_url: this.returnUrl,
                website_url: this.websiteUrl,
                amount: amountInPaisa,
                purchase_order_id: transactionId,
                purchase_order_name: productName,
                customer_info: {
                    name: 'Bus Pass User',
                    email: 'user@smartbuspass.com',
                },
            };

            const response = await axios.post(
                `${this.baseUrl}epayment/initiate/`,
                paymentData,
                {
                    headers: {
                        Authorization: `Key ${this.secretKey}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            logger.info(`Khalti payment initiated: ${transactionId}, amount: ${amount}`);

            return response.data;
        } catch (error: any) {
            logger.error('Khalti payment initiation error:', error.response?.data || error);
            throw new Error('Failed to initiate Khalti payment');
        }
    }

    async verifyPayment(pidx: string): Promise<KhaltiVerificationResponse | null> {
        try {
            const response = await axios.post(
                `${this.baseUrl}epayment/lookup/`,
                { pidx },
                {
                    headers: {
                        Authorization: `Key ${this.secretKey}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            if (response.data && response.data.status === 'Completed') {
                logger.info(`Khalti payment verified: ${pidx}`);
                return response.data;
            }

            logger.warn(`Khalti payment not completed: ${pidx}, status: ${response.data?.status}`);
            return null;
        } catch (error: any) {
            logger.error('Khalti payment verification error:', error.response?.data || error);
            return null;
        }
    }

    async getPaymentStatus(transactionId: string): Promise<any> {
        try {
            const response = await axios.get(
                `${this.baseUrl}payment/${transactionId}/`,
                {
                    headers: {
                        Authorization: `Key ${this.secretKey}`,
                    },
                }
            );

            return response.data;
        } catch (error: any) {
            logger.error('Khalti get payment status error:', error.response?.data || error);
            return null;
        }
    }

    convertToNPR(amountInPaisa: number): number {
        return amountInPaisa / 100;
    }

    convertToPaisa(amountInNPR: number): number {
        return Math.round(amountInNPR * 100);
    }
}

export const khaltiService = new KhaltiService();
