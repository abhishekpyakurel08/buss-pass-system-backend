import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { User } from '../models/User';
import { Pass } from '../models/Pass';
import { Bus } from '../models/Bus';
import { Transaction, TransactionStatus, TransactionType } from '../models/Transaction';
import { ScanLog } from '../models/ScanLog';
import { logger } from '../utils/logger';

import { AuditLog, AuditAction } from '../models/AuditLog';

import { AdminAnalyticsService } from '../services/adminAnalyticsService';
import { withTransaction } from '../utils/errors';
import { ReportService } from '../services/reportService';

export const getDashboardStats = async (
    _req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);

        // Run heavy aggregations in parallel for scalability
        const [
            userStats,
            busStats,
            revenueData,
            scanStats,
            todayStats,
            projectedRevenue
        ] = await Promise.all([
            User.countDocuments(),
            Bus.countDocuments(),
            Transaction.aggregate([
                { $match: { status: TransactionStatus.SUCCESS, type: TransactionType.RECHARGE } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]),
            ScanLog.countDocuments({ status: 'SUCCESS' }),
            ScanLog.countDocuments({ status: 'SUCCESS', scannedAt: { $gte: startOfDay } }),
            AdminAnalyticsService.getProjectedRevenue()
        ]);

        const recentScans = await ScanLog.find()
            .sort({ scannedAt: -1 })
            .limit(10)
            .populate('userId', 'fullname email') // Selecting 'fullname' to allow 'fullName' virtual resolution
            .populate('busId', 'busNumber');

        res.status(200).json({
            summary: {
                totalUsers: userStats,
                totalBuses: busStats,
                totalRevenue: revenueData[0]?.total || 0,
                projectedRevenue: Math.round(projectedRevenue),
                totalScans: scanStats,
                scansToday: todayStats
            },
            recentActivity: recentScans
        });
    } catch (error: any) {
        logger.error('Admin Dashboard Stats Error:', error);
        res.status(500).json({ error: 'Analytics failure' });
    }
};

/**
 * Robust User Management with Search & Pagination
 */
export const getAllUsers = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { page = 1, limit = 20, search, role } = req.query;
        const query: any = {};

        if (search) {
            query.$or = [
                { fullName: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { phoneNumber: { $regex: search, $options: 'i' } }
            ];
        }

        if (role) query.role = role;

        const users = await User.find(query)
            .select('-password -otp')
            .sort({ createdAt: -1 })
            .limit(Number(limit))
            .skip((Number(page) - 1) * Number(limit));

        const total = await User.countDocuments(query);

        res.status(200).json({
            users,
            pagination: {
                total,
                page: Number(page),
                pages: Math.ceil(total / Number(limit))
            }
        });
    } catch (error: any) {
        res.status(500).json({ error: 'User fetch failed' });
    }
};

/**
 * Robust Action: Update User + Audit Log
 */
export const updateUserInfo = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const admin = req.user!;
        const { userId } = req.params;
        const updates = req.body;

        // 🚀 ATOMIC UPDATE
        const user = await withTransaction(async (session) => {
            const updatedUser = await User.findOneAndUpdate({ userId }, updates, { new: true, session });
            if (!updatedUser) return null;

            await AuditLog.create([{
                adminId: admin.id,
                action: AuditAction.USER_UPDATE,
                targetId: userId,
                details: `Updated fields: ${Object.keys(updates).join(', ')}`,
                ipAddress: req.ip,
                userAgent: req.get('user-agent')
            }], { session });

            return updatedUser;
        });

        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        res.status(200).json({ message: 'User updated successfully', user });
    } catch (error: any) {
        res.status(500).json({ error: 'Update failed' });
    }
};

/**
 * Robust Action: Manage Pass Status (Bulk/Single)
 */
export const managePassStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const admin = req.user!;
        const { passId, status, reason } = req.body;

        // 🚀 ATOMIC STATUS CHANGE
        const pass = await withTransaction(async (session) => {
            const updatedPass = await Pass.findOneAndUpdate({ passId }, { status }, { new: true, session });
            if (!updatedPass) return null;

            await AuditLog.create([{
                adminId: admin.id,
                action: status === 'suspended' ? AuditAction.PASS_SUSPEND : AuditAction.PASS_ACTIVATE,
                targetId: passId,
                details: `Reason: ${reason || 'Admin action'}`,
                ipAddress: req.ip
            }], { session });

            return updatedPass;
        });

        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        res.status(200).json({ message: `Pass ${status} successfully`, pass });
    } catch (error) {
        res.status(500).json({ error: 'Pass management failed' });
    }
};

/**
 * Advanced Audit Log Viewer
 */
export const getAuditLogs = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { page = 1, limit = 50, action } = req.query;
        const query: any = {};
        if (action) query.action = action;

        const logs = await AuditLog.find(query)
            .sort({ timestamp: -1 })
            .limit(Number(limit))
            .skip((Number(page) - 1) * Number(limit))
            .populate('adminId', 'fullname email'); // Standardizing on 'fullname'

        res.status(200).json({ logs });
    } catch (error) {
        res.status(500).json({ error: 'Audit log fetch failed' });
    }
};

/**
 * Enterprise Report Generation
 * Exports CSV data for government auditing
 */
export const downloadRecords = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
        const { type, startDate, endDate } = req.query;

        if (!type || !startDate || !endDate) {
            res.status(400).json({ error: 'Type, startDate, and endDate are required' });
            return;
        }

        const start = new Date(startDate as string);
        const end = new Date(endDate as string);

        let csvData = '';
        const filename = `${type}_report_${Date.now()}.csv`;

        if (type === 'transactions') {
            csvData = await ReportService.exportTransactions(start, end);
        } else if (type === 'scans') {
            csvData = await ReportService.exportScanLogs(start, end);
        } else {
            res.status(400).json({ error: 'Invalid report type' });
            return;
        }

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
        res.status(200).send(csvData);

    } catch (error) {
        logger.error('Report download error:', error);
        res.status(500).json({ error: 'Failed to generate report' });
    }
};
