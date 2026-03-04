import { logger } from './logger';
import os from 'os';

/**
 * System Resource Health Monitor
 * Periodically logs system health and warns on resource exhaustion.
 */
export const startHealthMonitor = (intervalMs: number = 60000) => {
    setInterval(() => {
        const freeMem = os.freemem();
        const totalMem = os.totalmem();
        const memUsagePercent = ((totalMem - freeMem) / totalMem) * 100;
        const loadAvg = os.loadavg()[0]; // 1 min load average
        const cpuCount = os.cpus().length;

        const stats = {
            memory: `${memUsagePercent.toFixed(2)}%`,
            loadAvg1m: loadAvg.toFixed(2),
            normalizedLoad: (loadAvg / cpuCount).toFixed(2),
            uptime: `${(process.uptime() / 3600).toFixed(2)} hours`
        };

        if (memUsagePercent > 85) {
            logger.warn('🚨 HIGH MEMORY USAGE DETECTED', stats);
        }

        if (loadAvg / cpuCount > 0.8) {
            logger.warn('🚨 HIGH CPU LOAD DETECTED', stats);
        }

        logger.info('📊 System Health Heartbeat', stats);

    }, intervalMs);
};

/**
 * Event Loop Lag Monitor
 */
export const monitorEventLoop = () => {
    let start = Date.now();
    setInterval(() => {
        const now = Date.now();
        const lag = now - start - 1000;
        if (lag > 200) {
            logger.error(`🚨 CRITICAL: Event loop lag detected: ${lag}ms. System responsiveness may be degraded.`);
        }
        start = now;
    }, 1000).unref();
};
