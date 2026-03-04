import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { Pass } from '../models/Pass';
import { Transaction, TransactionType, TransactionStatus, PaymentMethod } from '../models/Transaction';
import { User } from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { esewaService } from '../services/payment/esewaService';
import { connectIPSService } from '../services/payment/connectIPSService';
import { khaltiService } from '../services/payment/khaltiService';
import { sendTransactionConfirmation } from '../utils/emailService';
import { logger } from '../utils/logger';
import { cacheHelper } from '../config/redis';
import { withTransaction } from '../utils/errors';

// ========== eSewa Payment ==========

export const initiateEsewaPayment = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { amount, passId } = req.body;
        const user = req.user!;

        if (!amount || amount <= 0) {
            res.status(400).json({ error: 'Invalid amount' });
            return;
        }

        // Verify pass ownership
        const pass = await Pass.findOne({ passId, userId: user.userId });
        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        // Create pending transaction
        const transactionId = `TXN-${uuidv4()}`;
        await Transaction.create({
            transactionId,
            userId: user.userId,
            passId,
            type: TransactionType.RECHARGE,
            amount,
            balanceBefore: pass.balance,
            balanceAfter: pass.balance, // Will be updated on success
            status: TransactionStatus.PENDING,
            paymentMethod: PaymentMethod.ESEWA,
            timestamp: new Date(),
        });

        // Initiate eSewa payment
        const paymentResponse = await esewaService.initiatePayment({
            amount,
            transactionId,
            productName: `Bus Pass Recharge - ${passId}`,
        });

        res.status(200).json({
            paymentUrl: paymentResponse.paymentUrl,
            transactionId: paymentResponse.transactionId,
        });
    } catch (error: any) {
        logger.error('eSewa payment initiation error:', error);
        res.status(500).json({ error: 'Failed to initiate payment' });
    }
};

export const esewaCallback = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { oid, amt, refId } = req.query;

        if (!oid || !amt || !refId) {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
            return;
        }

        // Verify payment
        const isVerified = await esewaService.verifyPayment({
            oid: oid as string,
            amt: amt as string,
            refId: refId as string,
        });

        if (!isVerified) {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
            return;
        }

        // 🚀 ATOMIC TRANSACTION FOR RECHARGE
        const success = await withTransaction(async (session: any) => {
            const transaction = await Transaction.findOne({ transactionId: oid as string }).session(session);
            if (!transaction) return false;

            const pass = await Pass.findOne({ passId: transaction.passId }).session(session);
            if (!pass) return false;

            // Updated pass balance
            pass.balance += transaction.amount;
            await pass.save({ session });

            // Update transaction
            transaction.status = TransactionStatus.SUCCESS;
            transaction.balanceAfter = pass.balance;
            transaction.paymentGatewayData = { refId: refId as string };
            await transaction.save({ session });

            return { pass, transaction };
        });

        if (success) {
            const { pass, transaction } = success as any;
            // Post-commit: Cache & Messaging
            await cacheHelper.set(`pass:${pass.passId}`, pass, 3600);

            const user = await User.findOne({ userId: transaction.userId });
            if (user) {
                sendTransactionConfirmation(
                    user.email,
                    user.fullName,
                    transaction.amount,
                    pass.balance,
                    transaction.transactionId
                );
            }

            logger.info(`eSewa payment successful: ${oid}`);
            res.redirect(`${process.env.FRONTEND_URL}/payment/success?txn=${oid}`);
        } else {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
        }
    } catch (error: any) {
        logger.error('eSewa callback error:', error);
        res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
    }
};

// ========== Connect IPS Payment ==========

export const getBankList = async (
    _req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const banks = connectIPSService.getBankList();
        res.status(200).json({ banks });
    } catch (error: any) {
        logger.error('Get bank list error:', error);
        res.status(500).json({ error: 'Failed to get bank list' });
    }
};

export const initiateConnectIPSPayment = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { amount, passId, bankCode } = req.body;
        const user = req.user!;

        if (!amount || amount <= 0) {
            res.status(400).json({ error: 'Invalid amount' });
            return;
        }

        // Verify pass ownership
        const pass = await Pass.findOne({ passId, userId: user.userId });
        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        // Create pending transaction
        const transactionId = `TXN-${uuidv4()}`;
        await Transaction.create({
            transactionId,
            userId: user.userId,
            passId,
            type: TransactionType.RECHARGE,
            amount,
            balanceBefore: pass.balance,
            balanceAfter: pass.balance,
            status: TransactionStatus.PENDING,
            paymentMethod: PaymentMethod.CONNECTIPS,
            timestamp: new Date(),
        });

        // Initiate Connect IPS payment
        const paymentResponse = await connectIPSService.initiatePayment({
            amount,
            transactionId,
            productName: `Bus Pass Recharge - ${passId}`,
            bankCode,
        });

        res.status(200).json({
            paymentUrl: paymentResponse.paymentUrl,
            transactionId: paymentResponse.transactionId,
            token: paymentResponse.token,
        });
    } catch (error: any) {
        logger.error('Connect IPS payment initiation error:', error);
        res.status(500).json({ error: 'Failed to initiate payment' });
    }
};

export const connectIPSCallback = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { TXNID, TOKEN } = req.query;

        if (!TXNID || !TOKEN) {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
            return;
        }

        // Verify payment
        const isVerified = await connectIPSService.verifyPayment(
            TXNID as string,
            TOKEN as string
        );

        if (!isVerified) {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
            return;
        }

        // Update transaction and pass balance
        const transaction = await Transaction.findOne({ transactionId: TXNID as string });
        if (transaction) {
            const pass = await Pass.findOne({ passId: transaction.passId });
            if (pass) {
                pass.balance += transaction.amount;
                await pass.save();

                transaction.status = TransactionStatus.SUCCESS;
                transaction.balanceAfter = pass.balance;
                await transaction.save();

                await cacheHelper.set(`pass:${pass.passId}`, pass, 3600);

                logger.info(`Connect IPS payment successful: ${TXNID}`);
            }
        }

        res.redirect(`${process.env.FRONTEND_URL}/payment/success?txn=${TXNID}`);
    } catch (error: any) {
        logger.error('Connect IPS callback error:', error);
        res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
    }
};

// ========== Khalti Payment ==========

export const initiateKhaltiPayment = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { amount, passId } = req.body;
        const user = req.user!;

        if (!amount || amount <= 0) {
            res.status(400).json({ error: 'Invalid amount' });
            return;
        }

        // Verify pass ownership
        const pass = await Pass.findOne({ passId, userId: user.userId });
        if (!pass) {
            res.status(404).json({ error: 'Pass not found' });
            return;
        }

        // Create pending transaction
        const transactionId = `TXN-${uuidv4()}`;
        await Transaction.create({
            transactionId,
            userId: user.userId,
            passId,
            type: TransactionType.RECHARGE,
            amount,
            balanceBefore: pass.balance,
            balanceAfter: pass.balance,
            status: TransactionStatus.PENDING,
            paymentMethod: PaymentMethod.KHALTI,
            timestamp: new Date(),
        });

        // Initiate Khalti payment
        const paymentResponse = await khaltiService.initiatePayment({
            amount,
            transactionId,
            productName: `Bus Pass Recharge - ${passId}`,
        });

        res.status(200).json({
            pidx: paymentResponse.pidx,
            payment_url: paymentResponse.payment_url,
            transactionId,
        });
    } catch (error: any) {
        logger.error('Khalti payment initiation error:', error);
        res.status(500).json({ error: 'Failed to initiate payment' });
    }
};

export const khaltiCallback = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const { pidx, transaction_id } = req.query;

        if (!pidx) {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
            return;
        }

        // Verify payment
        const verificationResult = await khaltiService.verifyPayment(pidx as string);

        if (!verificationResult || verificationResult.status !== 'Completed') {
            res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
            return;
        }

        // Update transaction and pass balance
        const transaction = await Transaction.findOne({
            transactionId: transaction_id as string || verificationResult.transaction_id,
        });

        if (transaction) {
            const pass = await Pass.findOne({ passId: transaction.passId });
            if (pass) {
                pass.balance += transaction.amount;
                await pass.save();

                transaction.status = TransactionStatus.SUCCESS;
                transaction.balanceAfter = pass.balance;
                transaction.paymentGatewayData = { pidx: pidx as string };
                await transaction.save();

                await cacheHelper.set(`pass:${pass.passId}`, pass, 3600);

                logger.info(`Khalti payment successful: ${pidx}`);
            }
        }

        res.redirect(`${process.env.FRONTEND_URL}/payment/success?txn=${transaction_id || pidx}`);
    } catch (error: any) {
        logger.error('Khalti callback error:', error);
        res.redirect(`${process.env.FRONTEND_URL}/payment/failed`);
    }
};

// ========== Transaction History ==========

export const getTransactionHistory = async (
    req: AuthRequest,
    res: Response
): Promise<void> => {
    try {
        const user = req.user!;
        const { limit = 50, skip = 0, type } = req.query;

        const filter: any = { userId: user.userId };
        if (type) {
            filter.type = type;
        }

        const transactions = await Transaction.find(filter)
            .sort({ timestamp: -1 })
            .limit(Number(limit))
            .skip(Number(skip));

        const total = await Transaction.countDocuments(filter);

        res.status(200).json({
            transactions,
            total,
            limit: Number(limit),
            skip: Number(skip),
        });
    } catch (error: any) {
        logger.error('Get transaction history error:', error);
        res.status(500).json({ error: 'Failed to get transaction history' });
    }
};
