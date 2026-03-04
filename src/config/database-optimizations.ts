import mongoose from 'mongoose';
import { logger } from '../utils/logger';

export const createOptimizedIndexes = async () => {
  try {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection not established');
    }
    
    // User collection indexes for faster queries
    await db.collection('users').createIndexes([
      { key: { email: 1 }, unique: true },
      { key: { phone: 1 }, unique: true },
      { key: { userId: 1 }, unique: true },
      { key: { role: 1, verified: 1 } },
      { key: { 'defaultLocation': '2dsphere' }, sparse: true }, // For geospatial queries
      { key: { createdAt: -1 } }, // For sorting by creation date
    ]);

    // Bus collection indexes for real-time tracking
    await db.collection('buses').createIndexes([
      { key: { busId: 1 }, unique: true },
      { key: { routeId: 1 }, sparse: true },
      { key: { 'location': '2dsphere' }, sparse: true }, // For location-based queries
      { key: { status: 1, lastUpdated: -1 } }, // For active bus queries
      { key: { driverId: 1 }, sparse: true },
    ]);

    // Route collection indexes
    await db.collection('routes').createIndexes([
      { key: { routeId: 1 }, unique: true },
      { key: { isActive: 1, priority: -1 } }, // For active routes
      { key: { 'stops.stopId': 1 } }, // For stop-based queries
      { key: { origin: 1, destination: 1 } }, // For route search
    ]);

    // Pass/Ticket collection indexes
    await db.collection('passes').createIndexes([
      { key: { passId: 1 }, unique: true },
      { key: { userId: 1, status: 1 } }, // For user's active passes
      { key: { userId: 1, expiryDate: -1 } }, // For user's valid passes
      { key: { qrCode: 1 }, unique: true, sparse: true },
      { key: { status: 1, createdAt: -1 } }, // For recent passes
    ]);

    // Transaction collection indexes
    await db.collection('transactions').createIndexes([
      { key: { transactionId: 1 }, unique: true },
      { key: { userId: 1, createdAt: -1 } }, // For user transaction history
      { key: { status: 1, createdAt: -1 } }, // For pending transactions
      { key: { type: 1, createdAt: -1 } }, // For transaction analytics
    ]);

    // Scan collection indexes for QR/NFC validation
    await db.collection('scans').createIndexes([
      { key: { scanId: 1 }, unique: true },
      { key: { passId: 1, timestamp: -1 } }, // For pass usage history
      { key: { busId: 1, timestamp: -1 } }, // For bus scan history
      { key: { userId: 1, timestamp: -1 } }, // For user scan history
      { key: { timestamp: -1 } }, // For recent scans
    ]);

    // Alert collection indexes
    await db.collection('alerts').createIndexes([
      { key: { alertId: 1 }, unique: true },
      { key: { targetUsers: 1, isActive: 1 } }, // For user-specific alerts
      { key: { type: 1, createdAt: -1 } }, // For alert analytics
      { key: { isActive: 1, expiresAt: 1 } }, // For active alerts
    ]);

    logger.info('✅ Database indexes created successfully');
  } catch (error) {
    logger.error('❌ Error creating database indexes:', error);
    throw error;
  }
};

export const optimizeConnectionPool = () => {
  // These options should be passed in the connect() call, not set globally
  const options: Record<string, any> = {
    maxPoolSize: 20, // Increased from 10
    minPoolSize: 5,  // Minimum connections
    maxIdleTimeMS: 30000, // Close idle connections after 30s
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    bufferMaxEntries: 0, // Fail fast when buffer is full
    bufferCommands: false, // Disable mongoose buffering
  };
  return options;
};

// Query optimization helpers
export const leanQuery = <T>(model: mongoose.Model<T>) => {
  return model.find().lean().exec(); // Faster, returns plain JavaScript objects
};

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

export const paginatedQuery = async <T>(
  model: mongoose.Model<T>,
  filter: any = {},
  options: {
    page?: number;
    limit?: number;
    sort?: any;
    select?: string;
  } = {}
): Promise<PaginatedResult<T>> => {
  const page = options.page || 1;
  const limit = Math.min(options.limit || 20, 100); // Max 100 items
  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    model
      .find(filter)
      .lean()
      .select(options.select || '')
      .sort(options.sort || { createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .exec() as any,
    model.countDocuments(filter).exec()
  ]);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1
    }
  };
};
