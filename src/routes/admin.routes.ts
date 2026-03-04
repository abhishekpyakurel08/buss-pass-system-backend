import { Router } from 'express';
import {
    getDashboardStats,
    getAllUsers,
    updateUserInfo,
    managePassStatus,
    getAuditLogs,
    downloadRecords
} from '../controllers/adminController';
import { getBlacklist } from '../controllers/scanController';
import { authenticate, authorize } from '../middleware/auth';
import { UserRole } from '../models/User';

const router = Router();

// Robust Admin Security Layer
router.use(authenticate as any);
router.use(authorize(UserRole.ADMIN) as any);

/**
 * @section Analytics
 */
router.get('/dashboard', getDashboardStats as any);
router.get('/audit-logs', getAuditLogs as any);
router.get('/reports/download', downloadRecords as any);

/**
 * @section User Management
 */
router.get('/users', getAllUsers as any);
router.patch('/users/:userId', updateUserInfo as any);

/**
 * @section Pass & Card Management
 */
router.post('/pass/manage', managePassStatus as any);
router.get('/blacklist', getBlacklist as any);

export default router;
