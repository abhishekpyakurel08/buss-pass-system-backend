import { Router } from 'express';
import {
    purchasePass,
    getPassDetails,
    getUserPasses,
    rechargePass,
    linkNFCCard,
    refreshQRCode,
    sharePass,
    redeemPass,
    validateScan
} from '../controllers/passController';
import { authenticate } from '../middleware/auth';

const router = Router();

// Apply authentication to all routes
router.use(authenticate as any);

router.post('/purchase', purchasePass as any);
router.get('/user/all', getUserPasses as any); // Get all passes for current user
router.get('/:passId', getPassDetails as any);
router.post('/:passId/recharge', rechargePass as any);
router.post('/:passId/link-nfc', linkNFCCard as any);
router.post('/:passId/refresh-qr', refreshQRCode as any);

// Sharing routes
router.post('/:passId/share', sharePass as any);
router.post('/redeem', redeemPass as any);
router.post('/validate', validateScan as any);

export default router;
