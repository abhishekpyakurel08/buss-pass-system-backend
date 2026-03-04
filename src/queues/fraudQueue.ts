import Queue from 'bull';
import { FraudDetectionService } from '../services/fraudService';
import { Pass, PassStatus } from '../models/Pass';
import { cacheHelper } from '../config/redis';
import { logger } from '../utils/logger';

// Initialize Fraud Queue with Redis
const fraudQueue = new Queue('fraud-detection', process.env.REDIS_URL || 'redis://localhost:6379');

/**
 * Define the structure of a fraud detection job
 */
interface FraudJobData {
    userId: string;
    busId: string;
    location?: {
        lat: number;
        lng: number;
    };
}

/**
 * Worker Process
 */
fraudQueue.process(async (job) => {
    const { userId, busId, location } = job.data as FraudJobData;

    try {
        logger.info(`🔍 Processing fraud check for user ${userId} in background...`);

        // Run checks in parallel
        const results = await Promise.all([
            FraudDetectionService.checkRapidScanning(userId),
            location ? FraudDetectionService.checkImpossibleTravel(userId, location) : Promise.resolve(false),
            location ? FraudDetectionService.checkBusProximity(busId, location) : Promise.resolve(false)
        ]);

        const isFraudulent = results.some(res => res === true);

        if (isFraudulent) {
            logger.warn(`🚨 FRAUD VERIFIED for user ${userId}. Auto-suspending pass in background.`);

            // Auto-suspending the pass
            await Pass.updateMany({ userId }, { status: PassStatus.SUSPENDED });

            // Clear pattern in cache to force fresh DB fetch everywhere
            await cacheHelper.delPattern(`pass:*`);
        }
    } catch (error) {
        logger.error(`Error in fraud background worker for user ${userId}:`, error);
        throw error; // Let Bull handle retries
    }
});

// Event listeners for monitoring
fraudQueue.on('failed', (job, err) => {
    logger.error(`Fraud Job ${job.id} failed: ${err.message}`);
});

fraudQueue.on('completed', (job) => {
    logger.debug(`Fraud Job ${job.id} finalized successfully.`);
});

export default fraudQueue;
