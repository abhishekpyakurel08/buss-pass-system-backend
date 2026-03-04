import { Schema, model, Types, Document } from 'mongoose';

export enum TransactionType {
    PURCHASE = 'purchase',
    RECHARGE = 'recharge',
    REFUND = 'refund',
    DEDUCTION = 'deduction'
}

export enum TransactionStatus {
    PENDING = 'pending',
    SUCCESS = 'success',
    FAILED = 'failed'
}

export enum PaymentMethod {
    CREDIT_CARD = 'credit_card',
    UPI = 'upi',
    WALLET = 'wallet',
    CASH = 'cash',
    ESEWA = 'esewa',
    KHALTI = 'khalti',
    CONNECTIPS = 'connectips',
    PASS_BALANCE = 'pass_balance'
}

export interface ITransaction extends Document {
    userId: Types.ObjectId;
    passId?: Types.ObjectId;
    amount: number;
    type: TransactionType;
    paymentMethod: PaymentMethod;
    status: TransactionStatus;
    transactionId: string; // External Gateway ID
    balanceBefore?: number;
    balanceAfter?: number;
    paymentGatewayData?: Record<string, any>;
    createdAt: Date;
    updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
    {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        passId: { type: Schema.Types.ObjectId, ref: 'Pass' },
        amount: { type: Number, required: true },
        type: { type: String, enum: Object.values(TransactionType), required: true },
        paymentMethod: { type: String, enum: Object.values(PaymentMethod), required: true },
        status: { type: String, enum: Object.values(TransactionStatus), default: TransactionStatus.PENDING },
        transactionId: String,
        balanceBefore: Number,
        balanceAfter: Number,
        paymentGatewayData: { type: Schema.Types.Mixed },
    },
    { timestamps: true }
);

export const Transaction = model<ITransaction>('Transaction', transactionSchema);
