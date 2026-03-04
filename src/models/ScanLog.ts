import { Schema, model, Types, Document } from 'mongoose';

export enum ScanMethod {
    QR = 'QR',
    NFC = 'NFC'
}

export interface IScanLog extends Document {
    passId: Types.ObjectId;
    userId: Types.ObjectId;
    busId: Types.ObjectId;
    routeId: Types.ObjectId;
    driverId?: Types.ObjectId;
    stopFrom?: string;
    stopTo?: string;
    fare?: number;
    scannedAt: Date;
    method: ScanMethod;
    status: string; // SUCCESS, EXPIRED_PASS, etc
    balanceBefore?: number;
    balanceAfter?: number;
    location?: {
        type: string;
        coordinates: [number, number];
    };
    createdAt: Date;
    updatedAt: Date;
}

const scanLogSchema = new Schema<IScanLog>(
    {
        passId: { type: Schema.Types.ObjectId, ref: 'Pass', required: true },
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        busId: { type: Schema.Types.ObjectId, ref: 'Bus', required: true },
        routeId: { type: Schema.Types.ObjectId, ref: 'Route', required: true },
        driverId: { type: Schema.Types.ObjectId, ref: 'User' },
        stopFrom: String,
        stopTo: String,
        fare: Number,
        scannedAt: { type: Date, default: Date.now },
        method: { type: String, enum: Object.values(ScanMethod), default: ScanMethod.QR },
        status: { type: String, default: 'SUCCESS' },
        balanceBefore: Number,
        balanceAfter: Number,
        location: {
            type: { type: String, enum: ['Point'], default: 'Point' },
            coordinates: { type: [Number], default: [0, 0] }
        }
    },
    { timestamps: true }
);

export const ScanLog = model<IScanLog>('ScanLog', scanLogSchema);
