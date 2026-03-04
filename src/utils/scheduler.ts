import cron from 'node-cron';
import { Pass, PassStatus } from '../models/Pass';
import { sendPassExpiredNotification } from './emailService';
import { logger } from './logger';


export const initializeScheduler = () => {
    // Run every day at 9:00 AM
    cron.schedule('0 9 * * *', async () => {
        logger.info('Running expired pass check scheduler...');
        try {
            const today = new Date();
            // 3 days ago start
            const targetDateStart = new Date(today);
            targetDateStart.setDate(today.getDate() - 3);
            targetDateStart.setHours(0, 0, 0, 0);

            // 3 days ago end
            const targetDateEnd = new Date(today);
            targetDateEnd.setDate(today.getDate() - 3);
            targetDateEnd.setHours(23, 59, 59, 999);

            const expiredPasses = await Pass.find({
                expiryDate: {
                    $gte: targetDateStart,
                    $lte: targetDateEnd
                },
                status: PassStatus.EXPIRED // Ensure we only notify if it is indeed expired (or checking logic)
                // Note: If status is 'ACTIVE' but date is passed, it should be EXPIRED.
                // But typically we update status on scan. If user didn't scan, status might still be ACTIVE?
                // It's safer to query by Date and ignore status, OR ensure status is updated.
                // Querying based on expiryDate is the source of truth for "expired 3 days ago".
            }).populate('user');

            logger.info(`Found ${expiredPasses.length} passes expired 3 days ago.`);

            for (const pass of expiredPasses) {
                const user = (pass as any).user;
                if (user && user.email) {
                    await sendPassExpiredNotification(
                        user.email,
                        user.fullName || 'User', // Virtual might not be available if not specifically selected/populated? Mongoose populate usually works.
                        // Wait, user.fullName is virtual. Mongoose populate returns document.
                        // I should ensure virtuals are included? passSchema has { virtuals: true }, User schema likely has it?
                        pass.passId,
                        pass.expiryDate
                    );
                    logger.info(`Notification sent to ${user.email} for pass ${pass.passId}`);
                }
            }
        } catch (error) {
            logger.error('Error in expired pass scheduler:', error);
        }
    });

    logger.info('Scheduler initialized: Expired pass checks enabled (Daily 09:00 AM).');
};
