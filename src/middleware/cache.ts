import { Request, Response, NextFunction } from 'express';
import { redisClient } from '../config/redis';
import { logger } from '../utils/logger';

interface CacheOptions {
  ttl?: number; // Time to live in seconds
  key?: string; // Custom cache key
  skipIf?: (req: Request) => boolean; // Condition to skip caching
}

export const cacheMiddleware = (options: CacheOptions = {}) => {
  const { ttl = 300, key, skipIf } = options; // Default 5 minutes

  return async (req: Request, res: Response, next: NextFunction) => {
    // Skip caching for non-GET requests or if condition is met
    if (req.method !== 'GET' || (skipIf && skipIf(req))) {
      return next();
    }

    const cacheKey = key || `cache:${req.originalUrl}:${(req as any).user?.userId || 'anonymous'}`;
    
    try {
      // Try to get cached response
      const cachedData = await redisClient.get(cacheKey);
      
      if (cachedData) {
        logger.debug(`Cache hit for ${cacheKey}`);
        const parsedData = JSON.parse(cachedData);
        return res.json(parsedData);
      }

      // Override res.json to cache the response
      const originalJson = res.json;
      res.json = function(data: any) {
        // Only cache successful responses
        if (res.statusCode >= 200 && res.statusCode < 300) {
          redisClient.setEx(cacheKey, ttl, JSON.stringify(data))
            .catch((err: any) => logger.error('Cache set error:', err));
        }
        return originalJson.call(this, data);
      };

      next();
    } catch (error) {
      logger.error('Cache middleware error:', error);
      next(); // Continue without caching if Redis fails
    }
  };
};

export const invalidateCache = async (pattern: string) => {
  try {
    const keys = await redisClient.keys(pattern);
    if (keys.length > 0) {
      await redisClient.del(keys);
      logger.info(`Invalidated ${keys.length} cache keys matching pattern: ${pattern}`);
    }
  } catch (error) {
    logger.error('Cache invalidation error:', error);
  }
};
