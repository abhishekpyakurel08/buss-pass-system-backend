import { Schema, model, Types, Document } from 'mongoose';

export interface IAdminProfile extends Document {
    userId: Types.ObjectId;
    photo?: string;
    address?: string;
    dob?: Date;
    department?: string;
}

const adminProfileSchema = new Schema<IAdminProfile>(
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
        department: String,
    },
    { timestamps: true }
);

export const AdminProfile = model<IAdminProfile>('AdminProfile', adminProfileSchema);
