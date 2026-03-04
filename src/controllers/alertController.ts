import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { AlertSubscription, SubscriptionStatus, AlertType } from '../models/AlertSubscription';
import { AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { Bus } from '../models/Bus';

export const subscribeToAlert = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user!;
        const { busId, stopId, routeId, alertTypes } = req.body;

        if (!busId || !stopId || !routeId) {
            res.status(400).json({ error: 'Bus ID, Stop ID, and Route ID are required' });
            return;
        }

        // Check if bus exists
        const bus = await Bus.findOne({ busId });
        if (!bus) {
            res.status(404).json({ error: 'Bus not found' });
            return;
        }

        // Create subscription
        const subscriptionId = `SUB-${uuidv4()}`;
        const subscription = await AlertSubscription.create({
            subscriptionId,
            userId: user.userId,
            busId,
            stopId,
            routeId,
            alertType: alertTypes || [AlertType.ARRIVAL, AlertType.MISSED],
            status: SubscriptionStatus.ACTIVE,
        });

        logger.info(`User ${user.userId} subscribed to alerts for bus ${busId} at stop ${stopId}`);

        res.status(201).json({
            message: 'Subscribed to alerts successfully',
            subscription,
        });
    } catch (error: any) {
        logger.error('Subscribe to alert error:', error);
        res.status(500).json({ error: 'Failed to subscribe to alerts' });
    }
};

export const getUserSubscriptions = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user!;
        const subscriptions = await AlertSubscription.find({
            userId: user.userId,
            status: SubscriptionStatus.ACTIVE
        }).populate('bus').populate('route');

        res.status(200).json({ subscriptions });
    } catch (error: any) {
        logger.error('Get user subscriptions error:', error);
        res.status(500).json({ error: 'Failed to get subscriptions' });
    }
};

export const cancelSubscription = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { subscriptionId } = req.params;
        const user = req.user!;

        const subscription = await AlertSubscription.findOneAndUpdate(
            { subscriptionId, userId: user.userId },
            { status: SubscriptionStatus.CANCELLED },
            { new: true }
        );

        if (!subscription) {
            res.status(404).json({ error: 'Subscription not found' });
            return;
        }

        res.status(200).json({ message: 'Subscription cancelled successfully' });
    } catch (error: any) {
        logger.error('Cancel subscription error:', error);
        res.status(500).json({ error: 'Failed to cancel subscription' });
    }
};
