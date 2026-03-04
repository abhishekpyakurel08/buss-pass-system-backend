import { Schema, model, Types, Document } from 'mongoose';

export enum BusStatus {
    ACTIVE = 'active',
    INACTIVE = 'inactive',
    MAINTENANCE = 'maintenance',
}

export interface IBus extends Document {
    busNumber: string;
    driverId?: Types.ObjectId;
    routeId?: Types.ObjectId;
    capacity: number;
    currentPassengers: number;
    currentLocation?: {
        lat: number;
        lng: number;
    };
    status: BusStatus;
    lastUpdated: Date;
}

const busSchema = new Schema<IBus>(
    {
        busNumber: { type: String, required: true, unique: true },
        driverId: { type: Schema.Types.ObjectId, ref: 'User' },
        routeId: { type: Schema.Types.ObjectId, ref: 'Route' },
        capacity: { type: Number, required: true },
        currentPassengers: { type: Number, default: 0 },
        currentLocation: {
            lat: Number,
            lng: Number
        },
        status: {
            type: String,
            enum: Object.values(BusStatus),
            default: BusStatus.INACTIVE
        },
        lastUpdated: { type: Date, default: Date.now }
    },
    { timestamps: true }
);

export const Bus = model<IBus>('Bus', busSchema);
