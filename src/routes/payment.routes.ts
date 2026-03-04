import { Router } from 'express';
import {
    initiateEsewaPayment,
    esewaCallback,
    getBankList,
    initiateConnectIPSPayment,
    connectIPSCallback,
    initiateKhaltiPayment,
    khaltiCallback,
    getTransactionHistory,
} from '../controllers/paymentController';
import { authenticate } from '../middleware/auth';

const router = Router();

// eSewa Routes
router.post('/esewa/initiate', authenticate as any, initiateEsewaPayment as any);
router.get('/esewa/callback', esewaCallback as any);

// Connect IPS Routes
router.get('/banks/list', getBankList as any);
router.post('/connectips/initiate', authenticate as any, initiateConnectIPSPayment as any);
router.get('/connectips/callback', connectIPSCallback as any);

// Khalti Routes
router.post('/khalti/initiate', authenticate as any, initiateKhaltiPayment as any);
router.get('/khalti/callback', khaltiCallback as any);

// Transaction History
router.get('/transactions', authenticate as any, getTransactionHistory as any);

export default router;
