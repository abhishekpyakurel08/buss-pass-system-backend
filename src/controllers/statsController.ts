import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { Pass, PassStatus } from '../models/Pass';
import { User } from '../models/User';
import { ScanLog } from '../models/ScanLog';
import { Transaction, TransactionType, TransactionStatus } from '../models/Transaction';
import { logger } from '../utils/logger';

export const getSystemStats = async (
    _req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);

        // 1. User Stats
        const totalUsers = await User.countDocuments();
        const drivers = await User.countDocuments({ role: 'driver' });

        // 2. Revenue Stats (NPR)
        const revenueAggregate = await Transaction.aggregate([
            { $match: { type: TransactionType.RECHARGE, status: TransactionStatus.SUCCESS } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);
        const totalRevenue = revenueAggregate[0]?.total || 0;

        // 3. Scan Stats
        const totalScans = await ScanLog.countDocuments({ status: 'SUCCESS' });
        const scansToday = await ScanLog.countDocuments({
            status: 'SUCCESS',
            scannedAt: { $gte: startOfDay }
        });

        // 4. Pass Stats
        const activePasses = await Pass.countDocuments({ status: PassStatus.ACTIVE });
        const expiredPasses = await Pass.countDocuments({ status: PassStatus.EXPIRED });

        // 5. Revenue Breakdown by Payment Method
        const paymentDistribution = await Transaction.aggregate([
            { $match: { type: TransactionType.RECHARGE, status: TransactionStatus.SUCCESS } },
            { $group: { _id: '$paymentMethod', total: { $sum: '$amount' } } }
        ]);

        // 6. Pass Type Distribution
        const passDistribution = await Pass.aggregate([
            { $group: { _id: '$type', count: { $sum: 1 } } }
        ]);

        // 7. Recent Activity (Last 5 transactions)
        const recentActivity = await Transaction.find()
            .sort({ timestamp: -1 })
            .limit(5)
            .populate('userId', 'fullName email');

        res.status(200).json({
            overview: {
                totalRevenue,
                totalUsers,
                totalScans,
                activePasses,
            },
            daily: {
                scansToday,
            },
            fleet: {
                totalDrivers: drivers,
            },
            analytics: {
                payments: paymentDistribution,
                passes: passDistribution,
                health: {
                    expiredPasses,
                },
            },
            recentActivity
        });

    } catch (error: any) {
        logger.error('Get system stats error:', error);
        res.status(500).json({ error: 'Failed to fetch statistics' });
    }
};

/**
 * Advanced Hourly Trend for Scans
 */
export const getScanTrends = async (
    _req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const last24Hours = new Date();
        last24Hours.setHours(last24Hours.getHours() - 24);

        const trends = await ScanLog.aggregate([
            { $match: { scannedAt: { $gte: last24Hours }, status: 'SUCCESS' } },
            {
                $group: {
                    _id: { $hour: '$scannedAt' },
                    count: { $sum: 1 }
                }
            },
            { $sort: { '_id': 1 } }
        ]);

        res.status(200).json({ trends });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch trends' });
    }
};
