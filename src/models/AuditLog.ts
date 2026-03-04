import { Schema, model, Types, Document } from 'mongoose';

export enum AuditAction {
    USER_UPDATE = 'user_update',
    PASS_SUSPEND = 'pass_suspend',
    PASS_ACTIVATE = 'pass_activate',
    BUS_CREATE = 'bus_create',
    ROUTE_UPDATE = 'route_update',
    SETTINGS_CHANGE = 'settings_change',
    EMERGENCY_MODE = 'emergency_mode'
}

export interface IAuditLog extends Document {
    adminId: Types.ObjectId;
    action: AuditAction;
    targetId?: string; // ID of the user/pass/bus being modified
    details: string;
    ipAddress?: string;
    userAgent?: string;
    timestamp: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
    {
        adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        action: { type: String, enum: Object.values(AuditAction), required: true },
        targetId: String,
        details: { type: String, required: true },
        ipAddress: String,
        userAgent: String,
        timestamp: { type: Date, default: Date.now },
    },
    { timestamps: true }
);

// Index for fast searching by admin or target
auditLogSchema.index({ adminId: 1, timestamp: -1 });
auditLogSchema.index({ targetId: 1 });

export const AuditLog = model<IAuditLog>('AuditLog', auditLogSchema);
