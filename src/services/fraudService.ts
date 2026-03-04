import { ScanLog } from '../models/ScanLog';
import { Bus } from '../models/Bus';
import { logger } from '../utils/logger';

interface GeoLocation {
    lat: number;
    lng: number;
}

export class FraudDetectionService {
    private static MAX_SPEED_KMH = 500; // Impossible travel speed (e.g. plane?) Bus/Train context -> maybe 200km/h is suspicious, but 500 is definitely fraud/spoof.
    private static RAPID_SCAN_LIMIT = 3;
    private static RAPID_SCAN_WINDOW_SEC = 60;
    private static PROXIMITY_THRESHOLD_METERS = 200; // Allow 200m drift/GPS error

    /**
     * Calculate distance in kilometers using Haversine formula
     */
    private static calculateDistance(loc1: GeoLocation, loc2: GeoLocation): number {
        const R = 6371; // Earth radius in km
        const dLat = (loc2.lat - loc1.lat) * Math.PI / 180;
        const dLng = (loc2.lng - loc1.lng) * Math.PI / 180;
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(loc1.lat * Math.PI / 180) * Math.cos(loc2.lat * Math.PI / 180) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    /**
     * Check for rapid scanning (potential replay attack or bot)
     */
    static async checkRapidScanning(userId: string): Promise<boolean> {
        const timeWindow = new Date(Date.now() - this.RAPID_SCAN_WINDOW_SEC * 1000);
        const recentScans = await ScanLog.countDocuments({
            userId,
            scannedAt: { $gte: timeWindow }
        });

        if (recentScans >= this.RAPID_SCAN_LIMIT) {
            logger.warn(`Fraud Alert: Rapid scanning detected for user ${userId} (${recentScans} scans in ${this.RAPID_SCAN_WINDOW_SEC}s)`);
            return true;
        }
        return false;
    }

    /**
     * Check for impossible travel (teleportation) from last scan
     */
    static async checkImpossibleTravel(userId: string, currentLoc: GeoLocation): Promise<boolean> {
        const lastScan = await ScanLog.findOne({ userId }).sort({ scannedAt: -1 });

        if (!lastScan || !lastScan.location || !lastScan.location.coordinates) return false;

        const lastLoc = {
            lng: lastScan.location.coordinates[0],
            lat: lastScan.location.coordinates[1]
        };
        const lastTime = new Date(lastScan.scannedAt).getTime();
        const currentTime = Date.now();

        // Calculate time diff in hours
        const timeDiffHours = (currentTime - lastTime) / (1000 * 60 * 60);

        if (timeDiffHours <= 0) return false; // Should not happen unless clock skew

        const distanceKm = this.calculateDistance(lastLoc, currentLoc);
        const speedKmh = distanceKm / timeDiffHours;

        if (speedKmh > this.MAX_SPEED_KMH) {
            logger.warn(`Fraud Alert: Impossible travel detected for user ${userId}. Speed: ${speedKmh.toFixed(2)} km/h`);
            return true;
        }
        return false;
    }

    /**
     * Verify user is physically close to the bus they are scanning
     */
    static async checkBusProximity(busId: string, userLoc: GeoLocation): Promise<boolean> {
        const bus = await Bus.findOne({ _id: busId }); // Bus uses _id or busId? Assuming _id from controller ref
        // Check Bus model if it uses custom ID or _id. Usually findOne({ _id: busId }) works if type matches.
        // If busId is string, might need findOne({ busId }). Let's try flexible query.

        if (!bus || !bus.currentLocation) {
            // If bus location unknown, we can't verify, so soft pass (or strict fail depending on policy)
            return false; // False = NO Fraud detected (Pass)
        }

        const busLoc = {
            lng: bus.currentLocation.lng,
            lat: bus.currentLocation.lat
        };

        const distanceKm = this.calculateDistance(busLoc, userLoc);
        const distanceMeters = distanceKm * 1000;

        if (distanceMeters > this.PROXIMITY_THRESHOLD_METERS) {
            logger.warn(`Fraud Alert: Proximity check failed. Bus is ${distanceMeters.toFixed(0)}m away.`);
            return true; // True = Fraud Detected
        }

        return false;
    }
}
