import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { UserRole } from '../models/User';
import {
    getSystemOverview,
    updateSystemSettings,
    broadcastMessage
} from '../controllers/governmentController';

const router = Router();

// Protect all government routes
router.use(authenticate as any);
router.use(authorize([UserRole.GOVERNMENT, UserRole.ADMIN] as any) as any);

router.get('/overview', getSystemOverview as any);
router.put('/settings', updateSystemSettings as any);
router.post('/broadcast', broadcastMessage as any);

export default router;
