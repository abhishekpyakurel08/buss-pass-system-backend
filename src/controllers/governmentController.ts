import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { GovernmentSettings } from '../models/GovernmentSettings';
import { User, UserRole } from '../models/User';
import { Transaction, TransactionStatus } from '../models/Transaction';
import { ScanLog } from '../models/ScanLog';
import { logger } from '../utils/logger';
import { io } from '../socket';

export const getSystemOverview = async (
    _req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const totalRevenue = await Transaction.aggregate([
            { $match: { status: TransactionStatus.SUCCESS } },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ]);

        const totalPassengers = await User.countDocuments({ role: UserRole.PASSENGER });
        const systemSettings = await GovernmentSettings.findOne().sort({ createdAt: -1 });

        const occupancyStats = await ScanLog.aggregate([
            {
                $group: {
                    _id: '$routeId',
                    totalScans: { $sum: 1 },
                    avgFare: { $avg: '$fareDeducted' }
                }
            },
            { $limit: 10 }
        ]);

        res.status(200).json({
            overview: {
                totalRevenue: totalRevenue[0]?.total || 0,
                totalPassengers,
                systemStatus: systemSettings?.systemStatus || 'normal',
            },
            occupancyStats,
            settings: systemSettings
        });
    } catch (error: any) {
        logger.error('Government overview error:', error);
        res.status(500).json({ error: 'Failed to get system overview' });
    }
};

export const updateSystemSettings = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const updates = req.body;
        const user = req.user!;

        let settings = await GovernmentSettings.findOne();
        if (!settings) {
            settings = new GovernmentSettings({ ...updates, lastUpdatedBy: user.userId });
        } else {
            Object.assign(settings, updates);
            settings.lastUpdatedBy = user.userId;
        }

        await settings.save();

        // If status changed to emergency, broadcast message
        if (updates.systemStatus === 'emergency' && updates.emergencyMessage) {
            io.emit('system:emergency', {
                message: updates.emergencyMessage,
                timestamp: new Date()
            });
        }

        res.status(200).json({ message: 'System settings updated successfully', settings });
    } catch (error: any) {
        logger.error('Update system settings error:', error);
        res.status(500).json({ error: 'Failed to update system settings' });
    }
};

export const broadcastMessage = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { message, target } = req.body; // target: 'all', 'drivers', 'passengers'

        if (!message) {
            res.status(400).json({ error: 'Message is required' });
            return;
        }

        if (target === 'drivers') {
            io.to('role:driver').emit('system:broadcast', { message });
        } else if (target === 'passengers') {
            io.to('role:passenger').emit('system:broadcast', { message });
        } else {
            io.emit('system:broadcast', { message });
        }

        res.status(200).json({ message: 'Broadcast sent successfully' });
    } catch (error: any) {
        logger.error('Broadcast error:', error);
        res.status(500).json({ error: 'Failed to send broadcast' });
    }
};
