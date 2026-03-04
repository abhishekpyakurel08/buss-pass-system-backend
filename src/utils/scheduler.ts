import cron, { ScheduledTask, TaskOptions } from 'node-cron';
import { Pass, PassStatus } from '../models/Pass';
import { sendPassExpiredNotification } from './emailService';
import { logger } from './logger';

// Registry to allow graceful shutdown of all scheduled tasks
const taskRegistry: Map<string, ScheduledTask> = new Map();

/**
 * Wraps a scheduled job with structured error handling and retry logic.
 * @param taskName  Human-readable label used in logs
 * @param fn        Async job function
 * @param retries   Number of retry attempts on failure (default: 2)
 */
const withRetry = async (
    taskName: string,
    fn: () => Promise<void>,
    retries = 2
): Promise<void> => {
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
        try {
            await fn();
            return;
        } catch (error) {
            const isLastAttempt = attempt === retries + 1;
            if (isLastAttempt) {
                logger.error(`[Scheduler] "${taskName}" failed after ${retries + 1} attempts:`, error);
            } else {
                logger.warn(`[Scheduler] "${taskName}" attempt ${attempt} failed, retrying...`, error);
                await new Promise(res => setTimeout(res, 2000 * attempt)); // exponential backoff
            }
        }
    }
};

/**
 * Daily task — marks overdue passes as EXPIRED and notifies users.
 * Runs at 09:00 AM every day (Nepal Standard Time).
 */
const expiredPassTask = async () => {
    logger.info('[Scheduler] Running expired pass check...');

    const today = new Date();

    // Target: passes that expired exactly 3 days ago (full day window)
    const targetDateStart = new Date(today);
    targetDateStart.setDate(today.getDate() - 3);
    targetDateStart.setHours(0, 0, 0, 0);

    const targetDateEnd = new Date(today);
    targetDateEnd.setDate(today.getDate() - 3);
    targetDateEnd.setHours(23, 59, 59, 999);

    const expiredPasses = await Pass.find({
        expiryDate: { $gte: targetDateStart, $lte: targetDateEnd },
        status: PassStatus.EXPIRED,
    }).populate('user');

    logger.info(`[Scheduler] Found ${expiredPasses.length} passes expired 3 days ago.`);

    let notified = 0;
    for (const pass of expiredPasses) {
        const user = (pass as any).user;
        if (user?.email) {
            await sendPassExpiredNotification(
                user.email,
                user.fullName || 'Passenger',
                pass.passId
            );
            notified++;
            logger.info(`[Scheduler] Notified ${user.email} for pass ${pass.passId}`);
        }
    }

    logger.info(`[Scheduler] Expired pass task complete — notified ${notified}/${expiredPasses.length} users.`);
};

/**
 * Initializes all cron-scheduled tasks and registers them in the task registry.
 * Call once during application bootstrap (after DB connection is established).
 *
 * node-cron v4: tasks start automatically; no `scheduled` option needed.
 */
export const initializeScheduler = () => {
    // ── Task 1: Expired pass notifications ─────────────────────────────────
    const options: TaskOptions = { timezone: 'Asia/Kathmandu', name: 'expiredPassTask' };

    const expiredPassJob = cron.schedule('0 9 * * *', () => {
        withRetry('expiredPassTask', expiredPassTask);
    }, options);

    taskRegistry.set('expiredPassTask', expiredPassJob);

    // ── Future tasks can be registered here ────────────────────────────────
    // e.g. cron.schedule('0 0 * * *', () => withRetry('dailyReport', dailyReportTask));

    logger.info(
        '[Scheduler] Initialized tasks:',
        Array.from(taskRegistry.keys())
    );
};

/**
 * Gracefully stops all registered scheduled tasks.
 * Should be called in the SIGTERM / SIGINT shutdown handler.
 */
export const stopScheduler = () => {
    for (const [name, task] of taskRegistry.entries()) {
        task.stop();
        logger.info(`[Scheduler] Stopped task: ${name}`);
    }
    taskRegistry.clear();
};
