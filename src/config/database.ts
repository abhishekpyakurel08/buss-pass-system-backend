import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import { createOptimizedIndexes, optimizeConnectionPool } from './database-optimizations';

export const connectDatabase = async (): Promise<void> => {
    try {
        const mongoUri =
            process.env.NODE_ENV === 'test'
                ? process.env.MONGODB_TEST_URI!
                : process.env.MONGODB_URI!;

        if (!mongoUri) {
            throw new Error('MongoDB URI is not defined in environment variables');
        }

        const options = optimizeConnectionPool();

        await mongoose.connect(mongoUri, options);

        logger.info('✅ MongoDB connected successfully');

        // Create optimized indexes after connection
        await createOptimizedIndexes();

        // Handle connection events
        mongoose.connection.on('error', (err) => {
            logger.error('MongoDB connection error:', err);
        });

        mongoose.connection.on('disconnected', () => {
            logger.warn('MongoDB disconnected. Attempting to reconnect...');
        });

        mongoose.connection.on('reconnected', () => {
            logger.info('MongoDB reconnected successfully');
        });

        // Graceful shutdown
        process.on('SIGINT', async () => {
            await mongoose.connection.close();
            logger.info('MongoDB connection closed due to app termination');
            process.exit(0);
        });
    } catch (error: any) {
        logger.error('Failed to connect to MongoDB:', error);
        process.exit(1);
    }
};

export const disconnectDatabase = async (): Promise<void> => {
    try {
        await mongoose.connection.close();
        logger.info('MongoDB disconnected');
    } catch (error: any) {
        logger.error('Error disconnecting from MongoDB:', error);
    }
};
