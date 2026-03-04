import mongoose, { Document, Schema } from 'mongoose';

export enum PassType {
    DAILY = 'daily',
    WEEKLY = 'weekly',
    MONTHLY = 'monthly',
    YEARLY = 'yearly',
}

export enum PassStatus {
    ACTIVE = 'active',
    EXPIRED = 'expired',
    SUSPENDED = 'suspended',
    TRANSFER_PENDING = 'transfer_pending',
}

export interface IPass extends Document {
    passId: string;
    userId: string;
    type: PassType;
    status: PassStatus;
    balance: number;
    purchaseDate: Date;
    expiryDate: Date;
    qrCode: string;
    qrLastRefresh: Date;
    currentNonce?: string;
    nfcId?: string;
    redeemCode?: string;
    isTransferable: boolean;
    metadata: {
        isUnlimited: boolean;
        maxScansPerDay?: number;
        scansToday?: number;
        lastScanDate?: Date;
    };
    createdAt: Date;
    updatedAt: Date;
}

const passSchema = new Schema<IPass>(
    {
        passId: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },
        userId: {
            type: String,
            required: true,
            index: true,
        },
        type: {
            type: String,
            enum: Object.values(PassType),
            required: true,
        },
        status: {
            type: String,
            enum: Object.values(PassStatus),
            default: PassStatus.ACTIVE,
            index: true,
        },
        balance: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
        purchaseDate: {
            type: Date,
            required: true,
            default: Date.now,
        },
        expiryDate: {
            type: Date,
            required: true,
            index: true,
        },
        qrCode: {
            type: String,
            required: true,
        },
        qrLastRefresh: {
            type: Date,
            default: Date.now,
        },
        nfcId: {
            type: String,
            sparse: true,
            index: true,
        },
        currentNonce: {
            type: String,
        },
        redeemCode: {
            type: String,
            sparse: true,
            unique: true,
            index: true,
        },
        isTransferable: {
            type: Boolean,
            default: true,
        },
        metadata: {
            isUnlimited: {
                type: Boolean,
                default: false,
            },
            maxScansPerDay: Number,
            scansToday: {
                type: Number,
                default: 0,
            },
            lastScanDate: Date,
        },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true },
    }
);

// Virtual for user population
passSchema.virtual('user', {
    ref: 'User',
    localField: 'userId',
    foreignField: 'userId',
    justOne: true,
});

// Compound indexes
passSchema.index({ userId: 1, status: 1 });
passSchema.index({ expiryDate: 1, status: 1 });
passSchema.index({ status: 1, expiryDate: 1 });

export const Pass = mongoose.model<IPass>('Pass', passSchema);
