import { ScanLog } from '../models/ScanLog';
import { Transaction } from '../models/Transaction';
import { logger } from '../utils/logger';

export class ReportService {
    /**
     * Generates a CSV string from an array of objects
     */
    private static toCSV(data: any[]): string {
        if (data.length === 0) return '';
        const headers = Object.keys(data[0]);
        const rows = data.map(obj =>
            headers.map(header => {
                const val = obj[header];
                return typeof val === 'string' ? `"${val.replace(/"/g, '""')}"` : val;
            }).join(',')
        );
        return [headers.join(','), ...rows].join('\n');
    }

    /**
     * Exports transaction report for a given date range
     */
    static async exportTransactions(startDate: Date, endDate: Date): Promise<string> {
        try {
            const transactions = await Transaction.find({
                createdAt: { $gte: startDate, $lte: endDate }
            }).lean();

            const flattened = transactions.map(t => ({
                TransactionID: t.transactionId,
                User: t.userId,
                Amount: t.amount,
                Type: t.type,
                Status: t.status,
                Method: t.paymentMethod,
                Date: t.createdAt.toISOString()
            }));

            return this.toCSV(flattened);
        } catch (error) {
            logger.error('Transaction export failed:', error);
            throw error;
        }
    }

    /**
     * Exports scan logs for route analysis
     */
    static async exportScanLogs(startDate: Date, endDate: Date): Promise<string> {
        try {
            const scans = await ScanLog.find({
                scannedAt: { $gte: startDate, $lte: endDate }
            }).lean();

            const flattened = scans.map(s => ({
                ScanID: s._id,
                Pass: s.passId,
                Bus: s.busId,
                Route: s.routeId,
                Method: s.method,
                Fare: s.fare,
                Status: s.status,
                Timestamp: s.scannedAt.toISOString()
            }));

            return this.toCSV(flattened);
        } catch (error) {
            logger.error('Scan log export failed:', error);
            throw error;
        }
    }
}
