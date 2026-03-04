import { Schema, model, Types, Document } from 'mongoose';

export interface IPassengerProfile extends Document {
    userId: Types.ObjectId;
    photo?: string;
    address?: string;
    dob?: Date;
    passType?: 'daily' | 'monthly';
    preferredBus?: Types.ObjectId;
}

const passengerProfileSchema = new Schema<IPassengerProfile>(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            unique: true,
            required: true,
            index: true
        },
        photo: { type: String, default: '' },
        address: String,
        dob: Date,
        passType: {
            type: String,
            enum: ['daily', 'monthly'],
        },
        preferredBus: {
            type: Schema.Types.ObjectId,
            ref: 'Bus',
        },
    },
    { timestamps: true }
);

export const PassengerProfile = model<IPassengerProfile>('PassengerProfile', passengerProfileSchema);
