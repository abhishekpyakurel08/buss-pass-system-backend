import { Schema, model, Types, Document } from 'mongoose';

export interface IRenewHistory extends Document {
    passId: Types.ObjectId;
    previousExpiry: Date;
    newExpiry: Date;
    transactionId: Types.ObjectId;
    renewedAt: Date;
}

const renewHistorySchema = new Schema<IRenewHistory>(
    {
        passId: { type: Schema.Types.ObjectId, ref: 'Pass', required: true },
        previousExpiry: { type: Date, required: true },
        newExpiry: { type: Date, required: true },
        transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction' },
        renewedAt: { type: Date, default: Date.now },
    },
    { timestamps: true }
);

export const RenewHistory = model<IRenewHistory>('RenewHistory', renewHistorySchema);
