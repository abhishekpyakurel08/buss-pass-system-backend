import { Response } from 'express';
import { Pass, PassStatus } from '../models/Pass';
import { ScanLog, ScanMethod } from '../models/ScanLog';
import { Transaction, TransactionType, TransactionStatus, PaymentMethod } from '../models/Transaction';
import { Route } from '../models/Route';
import { AuthRequest } from '../middleware/auth';
import { parseQRCode } from '../utils/qrGenerator';
import { FareService } from '../services/fareService';
import { logger } from '../utils/logger';
import { cacheHelper } from '../config/redis';
import fraudQueue from '../queues/fraudQueue';
import { generateNFCToken, verifyCardAuthenticity } from '../utils/nfcToken';
import { TransitAuthorityLink } from '../services/transitAuthorityLink';

/**
 * Background fraud detection submission
 */
const submitFraudCheck = (userId: string, busId: string, location?: any) => {
    fraudQueue.add({
        userId,
        busId,
        location
    }, {
        attempts: 3,
        backoff: 5000,
        removeOnComplete: true
    });
};

export const syncOfflineScans = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { scans, busId } = req.body;

        if (!scans || !Array.isArray(scans)) {
            res.status(400).json({ error: 'Array of scans is required' });
            return;
        }

        logger.info(`Processing batch upload of ${scans.length} scans from bus ${busId}`);

        const results = {
            processed: 0,
            skipped: 0,
            errors: 0
        };

        for (const scanData of scans) {
            try {
                const { nfcId, scannedAt, fare, routeId, userId } = scanData;

                // 1. Check for duplicates (same card, same time)
                const existing = await ScanLog.findOne({
                    userId,
                    scannedAt: new Date(scannedAt)
                });

                if (existing) {
                    results.skipped++;
                    continue;
                }

                // 2. Resolve pass
                const pass = await Pass.findOne({ nfcId });
                if (!pass) {
                    results.errors++;
                    continue;
                }

                // 3. Deduct from server balance (Source of truth)
                if (!pass.metadata.isUnlimited) {
                    pass.balance -= fare;
                    await pass.save();
                }

                // 4. Create log
                await createSuccessfulScanLog({
                    passId: pass.passId,
                    userId: pass.userId,
                    busId,
                    routeId,
                    scanType: ScanMethod.NFC,
                    fareDeducted: fare,
                    balanceBefore: pass.balance + fare,
                    balanceAfter: pass.balance,
                    scannedAt: new Date(scannedAt)
                });

                results.processed++;
            } catch (err) {
                logger.error('Error processing single offline scan:', err);
                results.errors++;
            }
        }

        res.status(200).json({
            message: 'Batch sync completed',
            summary: results
        });

    } catch (error: any) {
        logger.error('Sync offline scans error:', error);
        res.status(500).json({ error: 'Sync failed' });
    }
};

export const getBlacklist = async (
    _req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        // Blacklist contains IDs of cards that are:
        // 1. Suspended
        // 2. Expired
        // 3. Belong to deleted users (handled by suspended status usually)

        const blacklistedPasses = await Pass.find({
            $or: [
                { status: PassStatus.SUSPENDED },
                { expiryDate: { $lt: new Date() } }
            ]
        }).select('nfcId passId');

        const blacklist = blacklistedPasses
            .filter(p => !!p.nfcId)
            .map(p => p.nfcId);

        res.status(200).json({
            count: blacklist.length,
            blacklist,
            updatedAt: new Date()
        });
    } catch (error: any) {
        logger.error('Get blacklist error:', error);
        res.status(500).json({ error: 'Failed to fetch blacklist' });
    }
};

export const scanQRCode = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const driver = req.user!;
        const { qrData, busId, routeId, location, locationName } = req.body;

        if (!qrData || !busId || !routeId) {
            res.status(400).json({ error: 'QR data, bus ID, and route ID are required' });
            return;
        }

        // Parse QR code
        const qrCodeData = parseQRCode(qrData);
        if (!qrCodeData) {
            res.status(400).json({ error: 'Invalid or expired QR code' });
            return;
        }

        // Get pass
        const pass = await Pass.findOne({ passId: qrCodeData.passId });
        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        // Validate pass status (FAST CHECK FIRST)
        if (pass.status === PassStatus.EXPIRED || new Date() > pass.expiryDate) {
            if (pass.status !== PassStatus.EXPIRED) {
                pass.status = PassStatus.EXPIRED;
                await pass.save();
            }
            res.status(403).json({ error: 'Pass has expired' });
            await createFailedScanLog({
                passId: pass.passId,
                userId: pass.userId,
                busId,
                routeId,
                driverId: driver.userId,
                scanType: ScanMethod.QR,
                balanceBefore: pass.balance,
                status: 'EXPIRED'
            });
            return;
        }

        if (pass.status === PassStatus.SUSPENDED) {
            res.status(403).json({ error: 'Pass is suspended' });
            await createFailedScanLog({
                passId: pass.passId,
                userId: pass.userId,
                busId,
                routeId,
                driverId: driver.userId,
                scanType: ScanMethod.QR,
                balanceBefore: pass.balance,
                status: 'SUSPENDED'
            });
            return;
        }

        // Get route for fare calculation
        const route = await Route.findOne({ routeId });
        if (!route) {
            res.status(404).json({ error: 'Route not found' });
            return;
        }

        // Calculate fare
        const fareResult = await FareService.calculateFare({
            baseFare: route.baseFare,
            distance: route.distances.reduce((a, b) => a + b, 0),
            route,
            userId: pass.userId,
            passType: pass.type,
        });

        const fareToDeduct = fareResult.finalFare;

        // Check balance
        if (!pass.metadata.isUnlimited && pass.balance < fareToDeduct) {
            res.status(400).json({ error: 'Insufficient balance' });
            return;
        }

        const balanceBefore = pass.balance;

        // 🚀 DATABASE ATOMIC TRANSACTION
        const { scanLog } = await withTransaction(async (session) => {
            if (!pass.metadata.isUnlimited) {
                pass.balance -= fareToDeduct;
                await pass.save({ session });
            }

            const log = await createSuccessfulScanLog({
                passId: pass.passId,
                userId: pass.userId,
                busId,
                routeId,
                driverId: driver.userId,
                scanType: ScanMethod.QR,
                fareDeducted: fareToDeduct,
                balanceBefore,
                balanceAfter: pass.balance,
                location,
                locationName,
            });

            await Transaction.create([{
                userId: pass.userId,
                passId: (pass as any)._id,
                amount: fareToDeduct,
                type: TransactionType.DEDUCTION,
                paymentMethod: PaymentMethod.PASS_BALANCE,
                status: TransactionStatus.SUCCESS,
                transactionId: `SCAN-${log._id}`,
                balanceBefore,
                balanceAfter: pass.balance
            }], { session });

            return { scanLog: log };
        });

        // Post-Commit: Async Tasks
        submitFraudCheck(pass.userId.toString(), busId, location);
        TransitAuthorityLink.broadcastScan(scanLog); // 📡 Sync with Government
        await cacheHelper.set(`pass:${pass.passId}`, pass, 3600);

        res.status(200).json({
            success: true,
            message: 'Scan successful',
            scanId: scanLog._id,
            balance: pass.balance,
            fareDeducted: fareToDeduct,
        });
    } catch (error: any) {
        logger.error('Robust QR scan error:', error);
        res.status(500).json({ error: 'Secure scan process failed.' });
    }
};

import { withTransaction } from '../utils/errors';

export const scanNFCCard = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const driver = req.user!;
        const { nfcId, balance, expiry, token, busId, routeId, location, locationName } = req.body;

        if (!nfcId || !busId || !routeId) {
            res.status(400).json({ error: 'NFC ID, bus ID, and route ID are required' });
            return;
        }

        // 1. Resolve Pass (Source of Truth)
        const pass = await Pass.findOne({ nfcId });
        if (!pass) {
            res.status(404).json({ error: 'NFC card not registered' });
            return;
        }

        // 2. Security: Verify Card Authenticity
        if (token) {
            const isValid = verifyCardAuthenticity(nfcId, balance, new Date(expiry), token);
            if (!isValid) {
                logger.warn(`Potential NFC cloning detected for card ${nfcId}`);
                res.status(403).json({ error: 'Security verification failed.', isFraud: true });
                return;
            }
        }

        // 3. Status Checks
        if (pass.status === PassStatus.SUSPENDED) {
            await createFailedScanLog({ passId: pass.passId, userId: pass.userId, busId, routeId, driverId: driver.userId, scanType: ScanMethod.NFC, balanceBefore: balance, status: 'SUSPENDED' });
            res.status(403).json({ error: 'Pass is suspended' });
            return;
        }

        if (new Date() > pass.expiryDate) {
            pass.status = PassStatus.EXPIRED;
            await pass.save();
            res.status(403).json({ error: 'Pass has expired' });
            return;
        }

        // 4. Calculate Fare
        const route = await Route.findOne({ routeId });
        if (!route) {
            res.status(404).json({ error: 'Route not found' });
            return;
        }

        const fareResult = await FareService.calculateFare({
            baseFare: route.baseFare,
            distance: 0,
            route,
            userId: pass.userId,
            passType: pass.type,
        });

        const fareToDeduct = fareResult.finalFare;

        if (!pass.metadata.isUnlimited && pass.balance < fareToDeduct) {
            res.status(400).json({ error: 'Insufficient balance' });
            return;
        }

        const balanceBefore = pass.balance;

        // 🚀 DATABASE ATOMIC TRANSACTION
        const { scanLog, newToken } = await withTransaction(async (session) => {
            if (!pass.metadata.isUnlimited) {
                pass.balance -= fareToDeduct;
                await pass.save({ session });
            }

            const log = await createSuccessfulScanLog({
                passId: pass.passId,
                userId: pass.userId,
                busId,
                routeId,
                driverId: driver.userId,
                scanType: ScanMethod.NFC,
                fareDeducted: fareToDeduct,
                balanceBefore,
                balanceAfter: pass.balance,
                location,
                locationName,
            });

            await Transaction.create([{
                userId: pass.userId,
                passId: (pass as any)._id,
                amount: fareToDeduct,
                type: TransactionType.DEDUCTION,
                paymentMethod: PaymentMethod.PASS_BALANCE,
                status: TransactionStatus.SUCCESS,
                transactionId: `SCAN-${log._id}`,
                balanceBefore,
                balanceAfter: pass.balance
            }], { session });

            const token = generateNFCToken(nfcId, pass.balance, pass.expiryDate);
            return { scanLog: log, newToken: token };
        });

        // 5. Post-Commit Actions (Scalable Async tasks)
        submitFraudCheck(pass.userId.toString(), busId, location);
        TransitAuthorityLink.broadcastScan(scanLog);
        await cacheHelper.set(`pass:${pass.passId}`, pass, 3600);

        res.status(200).json({
            success: true,
            message: 'NFC Scan successful',
            newBalance: pass.balance,
            newToken,
            scanId: scanLog._id,
            fareDeducted: fareToDeduct
        });

    } catch (error: any) {
        logger.error('Robust NFC scan error:', error);
        res.status(500).json({ error: 'Secure scan process failed. Please retry.' });
    }
};

export const getScanHistory = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user!;
        const { limit = 50, skip = 0 } = req.query;

        const scans = await ScanLog.find({ userId: user.userId })
            .sort({ timestamp: -1 })
            .limit(Number(limit))
            .skip(Number(skip))
            .populate('bus', 'busNumber')
            .populate('route', 'routeName routeNumber');

        const total = await ScanLog.countDocuments({ userId: user.userId });

        res.status(200).json({
            scans,
            total,
            limit: Number(limit),
            skip: Number(skip),
        });
    } catch (error: any) {
        logger.error('Get scan history error:', error);
        res.status(500).json({ error: 'Failed to get scan history' });
    }
};

// Helper functions (updated to support scannedAt override)
async function createSuccessfulScanLog(data: any) {
    return await ScanLog.create({
        passId: data.passId,
        userId: data.userId,
        busId: data.busId,
        routeId: data.routeId,
        driverId: data.driverId,
        method: data.scanType === ScanMethod.QR ? ScanMethod.QR : ScanMethod.NFC,
        fare: data.fareDeducted,
        balanceBefore: data.balanceBefore,
        balanceAfter: data.balanceAfter,
        location: data.location || {
            type: 'Point',
            coordinates: [0, 0],
        },
        scannedAt: data.scannedAt || new Date(),
        status: 'SUCCESS',
    });
}

async function createFailedScanLog(data: any) {
    return await ScanLog.create({
        passId: data.passId,
        userId: data.userId,
        busId: data.busId,
        routeId: data.routeId,
        driverId: data.driverId,
        method: data.scanType === ScanMethod.QR ? ScanMethod.QR : ScanMethod.NFC,
        fare: 0,
        balanceBefore: data.balanceBefore,
        balanceAfter: data.balanceBefore,
        location: data.location || {
            type: 'Point',
            coordinates: [0, 0],
        },
        scannedAt: new Date(),
        status: data.status,
    });
}
