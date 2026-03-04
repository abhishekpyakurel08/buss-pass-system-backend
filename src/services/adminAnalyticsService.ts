import { Transaction, TransactionType, TransactionStatus } from '../models/Transaction';

/**
 * Robust Revenue Analytics Service
 */
export class AdminAnalyticsService {
    /**
     * Calculate Projected Revenue based on last 30 days growth
     */
    static async getProjectedRevenue(): Promise<number> {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const sixtyDaysAgo = new Date();
        sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

        const [currentPeriod, previousPeriod] = await Promise.all([
            Transaction.aggregate([
                {
                    $match: {
                        status: TransactionStatus.SUCCESS,
                        type: TransactionType.RECHARGE,
                        createdAt: { $gte: thirtyDaysAgo }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]),
            Transaction.aggregate([
                {
                    $match: {
                        status: TransactionStatus.SUCCESS,
                        type: TransactionType.RECHARGE,
                        createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ])
        ]);

        const current = currentPeriod[0]?.total || 0;
        const previous = previousPeriod[0]?.total || 0;

        if (previous === 0) return current * 1.1; // Default 10% projection if no history

        const growthRate = (current - previous) / previous;
        return current * (1 + growthRate);
    }

    /**
     * Get Route Performance (Revenue per Route)
     */
    static async getRoutePerformance() {
        // This would join with ScanLog and Routes
        // Simplified version
        return Transaction.aggregate([
            { $match: { status: TransactionStatus.SUCCESS, type: TransactionType.DEDUCTION } },
            { $group: { _id: '$passId', total: { $sum: '$amount' } } },
            { $limit: 10 }
        ]);
    }
}
