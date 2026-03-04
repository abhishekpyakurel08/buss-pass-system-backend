import { logger } from './logger';
import os from 'os';

export interface SystemStats {
    memory: string;
    memUsagePercent: number;
    loadAvg1m: string;
    loadAvg5m: string;
    normalizedLoad: string;
    uptimeHours: string;
    platform: string;
    nodeVersion: string;
    pid: number;
}

export interface MonitorThresholds {
    memoryPercent: number;  // Warn when memory exceeds this %
    normalizedLoad: number; // Warn when normalized load avg exceeds this
}

const DEFAULT_THRESHOLDS: MonitorThresholds = {
    memoryPercent: 85,
    normalizedLoad: 0.8,
};

/**
 * Captures a snapshot of current system resource usage.
 */
export const getSystemStats = (): SystemStats => {
    const freeMem = os.freemem();
    const totalMem = os.totalmem();
    const memUsagePercent = ((totalMem - freeMem) / totalMem) * 100;
    const [load1, load5] = os.loadavg();
    const cpuCount = os.cpus().length;

    return {
        memory: `${memUsagePercent.toFixed(2)}%`,
        memUsagePercent,
        loadAvg1m: load1.toFixed(2),
        loadAvg5m: load5.toFixed(2),
        normalizedLoad: (load1 / cpuCount).toFixed(2),
        uptimeHours: `${(process.uptime() / 3600).toFixed(2)} hours`,
        platform: os.platform(),
        nodeVersion: process.version,
        pid: process.pid,
    };
};

/**
 * System Resource Health Monitor.
 * Periodically logs system health and emits warnings when resource thresholds
 * are breached (memory > 85%, normalized CPU load > 0.8 by default).
 *
 * @param intervalMs  - Polling interval in milliseconds (default: 60s)
 * @param thresholds  - Custom alert thresholds
 */
export const startHealthMonitor = (
    intervalMs: number = 60_000,
    thresholds: MonitorThresholds = DEFAULT_THRESHOLDS
) => {
    const timer = setInterval(() => {
        const stats = getSystemStats();

        if (stats.memUsagePercent > thresholds.memoryPercent) {
            logger.warn('🚨 HIGH MEMORY USAGE DETECTED', stats);
        }

        const normLoad = parseFloat(stats.normalizedLoad);
        if (normLoad > thresholds.normalizedLoad) {
            logger.warn('🚨 HIGH CPU LOAD DETECTED', stats);
        }

        logger.info('📊 System Health Heartbeat', stats);
    }, intervalMs);

    // Prevent the timer from keeping the process alive during tests/graceful shutdown
    timer.unref();

    logger.info(`✅ Health monitor started — interval ${intervalMs}ms`, {
        thresholds,
    });

    return timer;
};

/**
 * Event Loop Lag Monitor.
 * Detects when the Node.js event loop is blocked by synchronous work.
 * Logs a critical error if lag exceeds 200 ms.
 */
export const monitorEventLoop = () => {
    let start = Date.now();

    const timer = setInterval(() => {
        const now = Date.now();
        const lag = now - start - 1000;

        if (lag > 200) {
            logger.error(
                `🚨 CRITICAL: Event loop lag detected: ${lag}ms. ` +
                `System responsiveness may be degraded.`,
                { pid: process.pid, uptime: process.uptime() }
            );
        }

        start = now;
    }, 1000);

    timer.unref();
    return timer;
};

/**
 * Graceful shutdown hook — clears both monitor timers.
 */
export const stopMonitors = (...timers: NodeJS.Timeout[]) => {
    timers.forEach(t => clearInterval(t));
    logger.info('System monitors stopped.');
};
