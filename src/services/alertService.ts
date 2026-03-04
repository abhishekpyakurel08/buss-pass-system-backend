import { IRoute, IStop } from '../models/Route';
import { AlertSubscription, SubscriptionStatus, AlertType } from '../models/AlertSubscription';
import { ScanLog } from '../models/ScanLog';
import { emitToUser } from '../socket';
import { logger } from '../utils/logger';

const PROXIMITY_THRESHOLD_METERS = 200; // Distance to consider "at stop"

export class AlertService {
    /**
     * Called whenever a bus location is updated
     */
    static async handleLocationUpdate(busId: string, latitude: number, longitude: number) {
        try {
            // 1. Find all active subscriptions for this bus
            const subscriptions = await AlertSubscription.find({
                busId,
                status: SubscriptionStatus.ACTIVE
            }).populate<{ routeId: IRoute }>('routeId');

            if (subscriptions.length === 0) return;

            for (const sub of subscriptions) {
                const route = sub.routeId;
                const stop = route.stops.find(s => s.stopId === sub.stopId);

                if (!stop) continue;

                const distance = this.calculateDistance(
                    latitude,
                    longitude,
                    stop.lat,
                    stop.lng
                );

                if (distance <= PROXIMITY_THRESHOLD_METERS) {
                    await this.processProximityAlert(sub, stop);
                } else if (sub.notifiedAt && distance > PROXIMITY_THRESHOLD_METERS * 2) {
                    // Bus moved away from stop after notification
                    await this.checkMissedAlert(sub);
                }
            }
        } catch (error) {
            logger.error('AlertService handleLocationUpdate error:', error);
        }
    }

    private static async processProximityAlert(sub: any, stop: IStop) {
        // If already notified in the last 15 minutes, skip
        const bufferTime = new Date(Date.now() - 15 * 60 * 1000);
        if (sub.notifiedAt && sub.notifiedAt > bufferTime) return;

        if (sub.alertType.includes(AlertType.ARRIVAL)) {
            emitToUser(sub.userId, 'bus:arriving', {
                busId: sub.busId,
                stopId: sub.stopId,
                stopName: stop.name,
                message: `Bus ${sub.busId} is arriving at ${stop.name}!`
            });
            logger.info(`Arrival alert sent to ${sub.userId} for bus ${sub.busId}`);
        }

        sub.notifiedAt = new Date();
        await sub.save();
    }

    private static async checkMissedAlert(sub: any) {
        // Only check if arrival was notified recently
        if (!sub.notifiedAt) return;

        // Wait a bit before checking scan log to ensure scan had time to sync
        setTimeout(async () => {
            try {
                const freshSub = await AlertSubscription.findById(sub._id);
                if (!freshSub || freshSub.status !== SubscriptionStatus.ACTIVE) return;

                // Check if user scanned on this bus since notification
                const scan = await ScanLog.findOne({
                    userId: sub.userId,
                    busId: sub.busId,
                    timestamp: { $gte: sub.notifiedAt }
                });

                if (!scan && sub.alertType.includes(AlertType.MISSED)) {
                    emitToUser(sub.userId, 'bus:missed', {
                        busId: sub.busId,
                        stopId: sub.stopId,
                        message: `It looks like you missed bus ${sub.busId} at your stop.`
                    });
                    logger.info(`Missed bus alert sent to ${sub.userId} for bus ${sub.busId}`);

                    // Complete this subscription as it's handled
                    sub.status = SubscriptionStatus.COMPLETED;
                    await sub.save();
                } else if (scan) {
                    // User successfully boarded
                    sub.status = SubscriptionStatus.COMPLETED;
                    await sub.save();
                }
            } catch (err) {
                logger.error('Error in checkMissedAlert:', err);
            }
        }, 30000); // 30 second grace period
    }

    // Haversine formula to calculate distance in meters
    private static calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
        const R = 6371e3; // Earth radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }
}
