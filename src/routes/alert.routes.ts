import { Router } from 'express';
import {
    subscribeToAlert,
    getUserSubscriptions,
    cancelSubscription
} from '../controllers/alertController';
import { authenticate } from '../middleware/auth';

const router = Router();

// Protect all routes
router.use(authenticate as any);

router.post('/subscribe', subscribeToAlert as any);
router.get('/my-subscriptions', getUserSubscriptions as any);
router.delete('/:subscriptionId', cancelSubscription as any);

export default router;
