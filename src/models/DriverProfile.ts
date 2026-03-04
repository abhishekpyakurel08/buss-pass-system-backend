import { Schema, model, Types, Document } from 'mongoose';

export interface IDriverProfile extends Document {
    userId: Types.ObjectId;
    photo?: string;
    address?: string;
    dob?: Date;
    licenseNumber: string;
    licenseExpiry?: Date;
    vehicleNumber?: string;
    assignedRoutes: Types.ObjectId[];
    shiftStart?: string;
    shiftEnd?: string;
}

const driverProfileSchema = new Schema<IDriverProfile>(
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
        licenseNumber: {
            type: String,
            required: true,
            unique: true,
        },
        licenseExpiry: Date,
        vehicleNumber: String,
        assignedRoutes: [
            {
                type: Schema.Types.ObjectId,
                ref: 'Route',
            },
        ],
        shiftStart: String,
        shiftEnd: String,
    },
    { timestamps: true }
);

export const DriverProfile = model<IDriverProfile>('DriverProfile', driverProfileSchema);
