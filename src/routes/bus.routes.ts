import { Router } from 'express';
import {
    getAllBuses,
    getBusById,
    createBus,
    updateBusLocation,
    assignDriver,
    updateBusStatus,
} from '../controllers/busController';
import { authenticate, authorize } from '../middleware/auth';
import { UserRole } from '../models/User';

const router = Router();

// Public routes
router.get('/', getAllBuses as any);
router.get('/:busId', getBusById as any);

// Driver routes
router.put('/:busId/location', authenticate as any, authorize(UserRole.DRIVER) as any, updateBusLocation as any);

// Admin routes
router.post('/', authenticate as any, authorize(UserRole.ADMIN) as any, createBus as any);
router.put('/:busId/assign-driver', authenticate as any, authorize(UserRole.ADMIN) as any, assignDriver as any);
router.put('/:busId/status', authenticate as any, authorize(UserRole.ADMIN) as any, updateBusStatus as any);

export default router;
