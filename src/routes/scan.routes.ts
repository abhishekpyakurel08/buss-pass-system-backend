import { Router } from 'express';
import {
    scanQRCode,
    scanNFCCard,
    getScanHistory,
    syncOfflineScans,
    getBlacklist,
} from '../controllers/scanController';
import { authenticate, authorize } from '../middleware/auth';
import { UserRole } from '../models/User';

const router = Router();

// Driver / Validator routes
router.post('/qr', authenticate as any, authorize(UserRole.DRIVER, UserRole.ADMIN) as any, scanQRCode as any);
router.post('/nfc', authenticate as any, authorize(UserRole.DRIVER, UserRole.ADMIN) as any, scanNFCCard as any);
router.post('/sync', authenticate as any, authorize(UserRole.DRIVER, UserRole.ADMIN) as any, syncOfflineScans as any);
router.get('/blacklist', authenticate as any, authorize(UserRole.DRIVER, UserRole.ADMIN) as any, getBlacklist as any);

// User routes
router.get('/history', authenticate as any, getScanHistory as any);

export default router;
