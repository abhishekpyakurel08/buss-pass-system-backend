import dotenv from 'dotenv';
dotenv.config();
import { createServer } from 'http';
import app from './app';
import { connectDatabase } from './config/database';
import { connectRedis } from './config/redis';
import { initializeSocket } from './socket';
import { logger } from './utils/logger';
import { initializeScheduler } from './utils/scheduler';
import { startHealthMonitor, monitorEventLoop } from './utils/monitor';
import { BusSimulatorService } from './services/busSimulatorService';

// START SYSTEM MONITORS
startHealthMonitor();
monitorEventLoop();

import { validateEnv } from './config/env';
import mongoose from 'mongoose';

// PRE-START VALIDATION
validateEnv();

const PORT = parseInt(process.env.PORT || '5000', 10);
const HOST = process.env.HOST || '0.0.0.0';

const server = createServer(app);
initializeSocket(server);
initializeScheduler();

const startServer = async () => {
    try {
        await connectDatabase();
        await connectRedis();
        BusSimulatorService.start();

        server.listen(PORT, HOST, () => {
            logger.info(`
╔════════════════════════════════════════════╗
║   Smart Bus Pass System - Backend API     ║
╠════════════════════════════════════════════╣
║  🚀 Server running on port ${PORT}          ║
║  🌍 Environment: ${process.env.NODE_ENV}           ║
║  📡 API Version: ${process.env.API_VERSION || 'v1'}              ║
║  🔗 URL: http://${HOST}:${PORT}              ║
╚════════════════════════════════════════════╝
      `);
        });
    } catch (error: any) {
        logger.error('Failed to start server:', error);
        process.exit(1);
    }
};

// GRACEFUL SHUTDOWN ENGINE
const shutdown = async (signal: string) => {
    logger.info(`${signal} received. Initiating graceful shutdown...`);

    // Close HTTP Server
    server.close(async () => {
        logger.info('HTTP server closed.');

        try {
            // Close database connections
            await mongoose.connection.close();
            logger.info('MongoDB connection closed.');

            // Exit process
            process.exit(0);
        } catch (err) {
            logger.error('Error during shutdown:', err);
            process.exit(1);
        }
    });

    // Timeout if shutdown takes too long
    setTimeout(() => {
        logger.error('Could not close connections in time, forcefully shutting down');
        process.exit(1);
    }, 10000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('uncaughtException', (error: Error) => {
    logger.error('Uncaught Exception:', error);
    shutdown('UncaughtException');
});

process.on('unhandledRejection', (reason: any) => {
    logger.error('Unhandled Rejection:', reason);
    shutdown('UnhandledRejection');
});

startServer();
