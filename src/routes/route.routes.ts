import { Router } from 'express';
import { getRoutes, getStops, getRouteDetails } from '../controllers/routeController';

const router = Router();

router.get('/', getRoutes as any);
router.get('/stops', getStops as any);
router.get('/:id', getRouteDetails as any);

export default router;
