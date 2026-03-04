import { Request, Response, NextFunction } from 'express';
import { GovernmentSettings } from '../models/GovernmentSettings';
import { UserRole } from '../models/User';
import { logger } from '../utils/logger';

/**
 * Middleware to check system status and restrict access if needed.
 * Government and Admin roles are exempt from restrictions.
 */
export const checkSystemStatus = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const settings = await GovernmentSettings.findOne().sort({ createdAt: -1 });

        if (!settings || settings.systemStatus === 'normal') {
            return next();
        }

        const user = (req as any).user;
        const role = user?.role;

        // Exempt GOVERNEMENT and ADMIN from restrictions
        if (role === UserRole.GOVERNMENT || role === UserRole.ADMIN) {
            return next();
        }

        if (settings.systemStatus === 'emergency') {
            res.status(503).json({
                error: 'System in Emergency Mode',
                message: settings.emergencyMessage || 'The system is currently restricted due to a government-declared emergency. Only essential operations are permitted.',
                status: 'emergency'
            });
            return;
        }

        if (settings.systemStatus === 'maintenance') {
            res.status(503).json({
                error: 'System Maintenance',
                message: 'The system is currently undergoing scheduled maintenance. Please try again later.',
                status: 'maintenance'
            });
            return;
        }

        next();
    } catch (error) {
        logger.error('System status middleware error:', error);
        next(); // Allow request to proceed if check fails to avoid total lockout
    }
};
