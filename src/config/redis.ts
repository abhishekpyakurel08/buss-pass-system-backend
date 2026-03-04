import { createClient } from 'redis';
import { logger } from '../utils/logger';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

export const redisClient = createClient({
    url: redisUrl,
    socket: {
        reconnectStrategy: (retries) => {
            if (retries > 10) {
                logger.error('Redis: Max reconnection attempts reached');
                return new Error('Max reconnection attempts reached');
            }
            return Math.min(retries * 100, 3000);
        },
    },
});

redisClient.on('error', (err) => {
    logger.error('Redis Client Error:', err);
});

redisClient.on('connect', () => {
    logger.info('✅ Redis connected successfully');
});

redisClient.on('reconnecting', () => {
    logger.warn('Redis reconnecting...');
});

redisClient.on('ready', () => {
    logger.info('Redis client ready');
});

export const connectRedis = async (): Promise<void> => {
    try {
        await redisClient.connect();
    } catch (error: any) {
        logger.error('Failed to connect to Redis:', error);
        // Don't exit process, allow app to run without cache
    }
};

export const disconnectRedis = async (): Promise<void> => {
    try {
        await redisClient.quit();
        logger.info('Redis disconnected');
    } catch (error: any) {
        logger.error('Error disconnecting from Redis:', error);
    }
};

// Helper functions for common cache operations
export const cacheHelper = {
    async get<T>(key: string): Promise<T | null> {
        try {
            const data = await redisClient.get(key);
            return data ? JSON.parse(data) : null;
        } catch (error) {
            logger.error(`Cache get error for key ${key}:`, error);
            return null;
        }
    },

    async set(key: string, value: any, ttlSeconds?: number): Promise<void> {
        try {
            const stringValue = JSON.stringify(value);
            if (ttlSeconds) {
                await redisClient.setEx(key, ttlSeconds, stringValue);
            } else {
                await redisClient.set(key, stringValue);
            }
        } catch (error) {
            logger.error(`Cache set error for key ${key}:`, error);
        }
    },

    async del(key: string): Promise<void> {
        try {
            await redisClient.del(key);
        } catch (error) {
            logger.error(`Cache delete error for key ${key}:`, error);
        }
    },

    async delPattern(pattern: string): Promise<void> {
        try {
            const keys = await redisClient.keys(pattern);
            if (keys.length > 0) {
                await redisClient.del(keys);
            }
        } catch (error) {
            logger.error(`Cache delete pattern error for ${pattern}:`, error);
        }
    },
};
