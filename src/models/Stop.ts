import mongoose, { Document, Schema } from 'mongoose';

export interface IStop extends Document {
    name: string;
    location: {
        type: string;
        coordinates: [number, number]; // [longitude, latitude]
        address?: string;
    };
    routes: mongoose.Types.ObjectId[]; // Routes passing through
    isActive: boolean;
}

const stopSchema = new Schema<IStop>(
    {
        name: { type: String, required: true },
        location: {
            type: {
                type: String,
                enum: ['Point'],
                default: 'Point',
            },
            coordinates: {
                type: [Number],
                required: true,
            },
            address: String,
        },
        routes: [{ type: Schema.Types.ObjectId, ref: 'Route' }],
        isActive: { type: Boolean, default: true },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
    }
);

// Virtuals for easier access
stopSchema.virtual('lat').get(function () {
    return this.location.coordinates[1];
});

stopSchema.virtual('lng').get(function () {
    return this.location.coordinates[0];
});

stopSchema.index({ location: '2dsphere' });

export const Stop = mongoose.model<IStop>('Stop', stopSchema);
