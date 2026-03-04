import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { Pass, PassType, PassStatus } from '../models/Pass';
import { Transaction, TransactionType, TransactionStatus, PaymentMethod } from '../models/Transaction';
import { AuthRequest } from '../middleware/auth';
import { generateQRCode, shouldRefreshQRCode } from '../utils/qrGenerator';
import { logger } from '../utils/logger';
import { cacheHelper } from '../config/redis';
import { generateNFCToken } from '../utils/nfcToken';

const PASS_PRICING = {
    [PassType.DAILY]: 100,
    [PassType.WEEKLY]: 500,
    [PassType.MONTHLY]: 1500,
    [PassType.YEARLY]: 15000,
};

const PASS_DURATION = {
    [PassType.DAILY]: 1,
    [PassType.WEEKLY]: 7,
    [PassType.MONTHLY]: 30,
    [PassType.YEARLY]: 365,
};

export const purchasePass = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { type, paymentMethod, initialBalance = 0 } = req.body;
        const user = req.user!;

        if (!Object.values(PassType).includes(type)) {
            res.status(400).json({ error: 'Invalid pass type' });
            return;
        }

        // Calculate expiry date
        const expiryDate = new Date();
        expiryDate.setDate(expiryDate.getDate() + PASS_DURATION[type as PassType]);

        // Generate pass ID and QR code
        const passId = `PASS-${uuidv4()}`;
        const { qrCode, nonce } = await generateQRCode(passId, user.userId);

        // Create pass
        const pass = await Pass.create({
            passId,
            userId: user.userId,
            type,
            status: PassStatus.ACTIVE,
            balance: initialBalance,
            purchaseDate: new Date(),
            expiryDate,
            qrCode,
            currentNonce: nonce,
            qrLastRefresh: new Date(),
            metadata: {
                isUnlimited: type === PassType.MONTHLY || type === PassType.YEARLY,
            },
        });

        // Create transaction record
        const transactionId = `TXN-${uuidv4()}`;
        await Transaction.create({
            transactionId,
            userId: user.userId,
            passId,
            type: TransactionType.RECHARGE,
            amount: PASS_PRICING[type as PassType],
            balanceBefore: 0,
            balanceAfter: initialBalance,
            status: TransactionStatus.SUCCESS,
            paymentMethod: paymentMethod || PaymentMethod.CASH,
            timestamp: new Date(),
        });

        // Cache the pass
        await cacheHelper.set(`pass:${passId}`, pass, 3600);

        logger.info(`Pass purchased: ${passId} by user ${user.userId}`);

        res.status(201).json({
            message: 'Pass purchased successfully',
            pass: {
                passId: pass.passId,
                type: pass.type,
                status: pass.status,
                balance: pass.balance,
                expiryDate: pass.expiryDate,
                qrCode: pass.qrCode,
            },
        });
    } catch (error: any) {
        logger.error('Purchase pass error:', error);
        res.status(500).json({ error: 'Failed to purchase pass' });
    }
};



export const getPassDetails = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { passId } = req.params;
        const user = req.user!;

        // Try cache first
        let pass = await cacheHelper.get<any>(`pass:${passId}`);

        if (!pass) {
            pass = await Pass.findOne({ passId });
            if (pass) {
                await cacheHelper.set(`pass:${passId}`, pass, 3600);
            }
        }

        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        // Check ownership (unless admin)
        if (pass.userId !== user.userId && user.role !== 'admin') {
            res.status(403).json({ error: 'Access denied' });
            return;
        }

        // Check if QR code needs refresh
        if (shouldRefreshQRCode(pass.qrLastRefresh)) {
            const { qrCode: newQRCode, nonce } = await generateQRCode(pass.passId, pass.userId);
            pass.qrCode = newQRCode;
            pass.currentNonce = nonce;
            pass.qrLastRefresh = new Date();

            if (pass.save) {
                await pass.save();
            } else {
                await Pass.updateOne({ passId }, { qrCode: newQRCode, currentNonce: nonce, qrLastRefresh: new Date() });
            }

            await cacheHelper.set(`pass:${passId}`, pass, 3600);
        }

        res.status(200).json({
            pass: {
                passId: pass.passId,
                type: pass.type,
                status: pass.status,
                balance: pass.balance,
                purchaseDate: pass.purchaseDate,
                expiryDate: pass.expiryDate,
                qrCode: pass.qrCode,
                nfcId: pass.nfcId,
                nfcToken: pass.nfcId ? generateNFCToken(pass.nfcId, pass.balance, pass.expiryDate) : null,
                metadata: pass.metadata,
            },
        });
    } catch (error: any) {
        logger.error('Get pass details error:', error);
        res.status(500).json({ error: 'Failed to get pass details' });
    }
};

export const getUserPasses = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user!;

        const passes = await Pass.find({ userId: user.userId }).sort({ createdAt: -1 });

        res.status(200).json({ passes });
    } catch (error: any) {
        logger.error('Get user passes error:', error);
        res.status(500).json({ error: 'Failed to get passes' });
    }
};

export const rechargePass = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { passId } = req.params;
        const { amount, paymentMethod, gatewayData } = req.body;
        const user = req.user!;

        if (!amount || amount <= 0) {
            res.status(400).json({ error: 'Invalid amount' });
            return;
        }

        const pass = await Pass.findOne({ passId });

        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        if (pass.userId !== user.userId) {
            res.status(403).json({ error: 'Access denied' });
            return;
        }

        if (pass.status !== PassStatus.ACTIVE) {
            res.status(400).json({ error: 'Pass is not active' });
            return;
        }

        const balanceBefore = pass.balance;
        pass.balance += amount;

        // Flag abnormal top-ups
        if (amount >= 50000) { // Rs 50,000 or equivalent large amount
            logger.warn(`🚩 ABNORMAL TOP-UP: User ${user.userId} recharged ${amount} for pass ${passId}. Flagged for review.`);
        }

        await pass.save();

        // Create transaction record
        const transactionId = `TXN-${uuidv4()}`;
        await Transaction.create({
            transactionId,
            userId: user.userId,
            passId,
            type: TransactionType.RECHARGE,
            amount,
            balanceBefore,
            balanceAfter: pass.balance,
            status: TransactionStatus.SUCCESS,
            paymentMethod: paymentMethod || PaymentMethod.CASH,
            paymentGatewayData: gatewayData,
            timestamp: new Date(),
        });

        // Update cache
        await cacheHelper.set(`pass:${passId}`, pass, 3600);

        logger.info(`Pass recharged: ${passId}, amount: ${amount}`);

        res.status(200).json({
            message: 'Pass recharged successfully',
            balance: pass.balance,
            transactionId,
        });
    } catch (error: any) {
        logger.error('Recharge pass error:', error);
        res.status(500).json({ error: 'Failed to recharge pass' });
    }
};

export const linkNFCCard = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { passId } = req.params;
        const { nfcId } = req.body;
        const user = req.user!;

        if (!nfcId) {
            res.status(400).json({ error: 'NFC ID is required' });
            return;
        }

        const pass = await Pass.findOne({ passId });

        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        if (pass.userId !== user.userId) {
            res.status(403).json({ error: 'Access denied' });
            return;
        }

        // Check if NFC ID already exists
        const existingPass = await Pass.findOne({ nfcId });
        if (existingPass) {
            res.status(409).json({ error: 'NFC card already linked to another pass' });
            return;
        }

        pass.nfcId = nfcId;
        await pass.save();

        // Update cache
        await cacheHelper.set(`pass:${passId}`, pass, 3600);

        logger.info(`NFC card linked to pass: ${passId}`);

        res.status(200).json({
            message: 'NFC card linked successfully',
            nfcId: pass.nfcId,
            nfcToken: generateNFCToken(pass.nfcId as string, pass.balance, pass.expiryDate),
        });
    } catch (error: any) {
        logger.error('Link NFC card error:', error);
        res.status(500).json({ error: 'Failed to link NFC card' });
    }
};

export const refreshQRCode = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { passId } = req.params;
        const user = req.user!;

        const pass = await Pass.findOne({ passId });

        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        if (pass.userId !== user.userId) {
            res.status(403).json({ error: 'Access denied' });
            return;
        }

        const { qrCode: newQRCode, nonce } = await generateQRCode(pass.passId, pass.userId);
        pass.qrCode = newQRCode;
        pass.currentNonce = nonce;
        pass.qrLastRefresh = new Date();
        await pass.save();

        // Update cache
        await cacheHelper.set(`pass:${passId}`, pass, 3600);

        res.status(200).json({
            qrCode: newQRCode,
            refreshedAt: pass.qrLastRefresh,
        });
    } catch (error: any) {
        logger.error('Refresh QR code error:', error);
        res.status(500).json({ error: 'Failed to refresh QR code' });
    }
};
// ... (existing code)

export const sharePass = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { passId } = req.params;
        const user = req.user!;

        const pass = await Pass.findOne({ passId });

        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        if (pass.userId !== user.userId) {
            res.status(403).json({ error: 'Access denied' });
            return;
        }

        if (pass.status !== PassStatus.ACTIVE) {
            res.status(400).json({ error: 'Only active passes can be shared' });
            return;
        }

        if (!pass.isTransferable) {
            res.status(400).json({ error: 'This pass is not transferable' });
            return;
        }

        // Generate a 6-digit redeem code
        const redeemCode = Math.floor(100000 + Math.random() * 900000).toString();

        pass.redeemCode = redeemCode;
        pass.status = PassStatus.TRANSFER_PENDING;
        await pass.save();

        logger.info(`Pass shared: ${passId} by user ${user.userId}`);

        res.status(200).json({
            message: 'Pass sharing initiated',
            redeemCode,
            expiresIn: '24h', // Logic for expiry could be added
        });
    } catch (error: any) {
        logger.error('Share pass error:', error);
        res.status(500).json({ error: 'Failed to share pass' });
    }
};

export const redeemPass = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { redeemCode } = req.body;
        const user = req.user!;

        if (!redeemCode) {
            res.status(400).json({ error: 'Redeem code is required' });
            return;
        }

        const pass = await Pass.findOne({ redeemCode, status: PassStatus.TRANSFER_PENDING });

        if (!pass) {
            res.status(404).json({ error: 'Invalid or expired redeem code' });
            return;
        }

        if (pass.userId === user.userId) {
            res.status(400).json({ error: 'You cannot redeem your own pass' });
            return;
        }

        // Transfer ownership
        const previousOwnerId = pass.userId;
        pass.userId = user.userId;
        pass.status = PassStatus.ACTIVE;
        pass.redeemCode = undefined; // Clear code

        // Refresh QR Code for new user
        const { qrCode: newQRCode, nonce } = await generateQRCode(pass.passId, user.userId);
        pass.qrCode = newQRCode;
        pass.currentNonce = nonce;
        pass.qrLastRefresh = new Date();

        await pass.save();

        // Update cache
        await cacheHelper.set(`pass:${pass.passId}`, pass, 3600);

        logger.info(`Pass redeemed: ${pass.passId} by user ${user.userId} from ${previousOwnerId}`);

        res.status(200).json({
            message: 'Pass redeemed successfully',
            pass,
        });
    } catch (error: any) {
        logger.error('Redeem pass error:', error);
        res.status(500).json({ error: 'Failed to redeem pass' });
    }
};

export const validateScan = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { qrData } = req.body;
        const user = req.user!;

        if (!qrData) {
            res.status(400).json({ error: 'QR data is required' });
            return;
        }

        let data: any;
        try {
            data = JSON.parse(qrData);
        } catch (e) {
            res.status(400).json({ error: 'Invalid QR format' });
            return;
        }

        const { passId, nonce } = data;

        if (!passId || !nonce) {
            res.status(400).json({ error: 'Invalid QR data structure' });
            return;
        }

        const pass = await Pass.findOne({ passId });

        if (!pass) {
            res.status(404).json({ valid: false, message: 'Pass not found' });
            return;
        }

        if (pass.status !== PassStatus.ACTIVE) {
            res.status(400).json({ valid: false, message: `Pass is ${pass.status}` });
            return;
        }

        if (new Date() > pass.expiryDate) {
            pass.status = PassStatus.EXPIRED;
            await pass.save();
            res.status(400).json({ valid: false, message: 'Pass expired' });
            return;
        }

        // SINGLE USE CHECK: Compare Nonces
        if (pass.currentNonce && pass.currentNonce !== nonce) {
            logger.warn(`Double scan attempt for pass ${passId}. Expected ${pass.currentNonce}, got ${nonce}`);
            res.status(400).json({ valid: false, message: 'QR code already used or invalid. Please refresh.' });
            return;
        }

        // Rotate nonce
        const { qrCode: newQRCode, nonce: newNonce } = await generateQRCode(pass.passId, pass.userId);
        pass.qrCode = newQRCode;
        pass.currentNonce = newNonce;
        pass.qrLastRefresh = new Date();

        // Update metadata
        pass.metadata.scansToday = (pass.metadata.scansToday || 0) + 1;
        pass.metadata.lastScanDate = new Date();

        await pass.save();
        await cacheHelper.set(`pass:${passId}`, pass, 3600);

        logger.info(`Pass validated: ${passId} by scanner ${user.userId}`);

        res.status(200).json({
            valid: true,
            message: 'Scan successful',
            passengerId: pass.userId,
            balance: pass.balance,
            type: pass.type
        });

    } catch (error: any) {
        logger.error('Validate scan error:', error);
        res.status(500).json({ error: 'Failed to validate scan' });
    }
};
