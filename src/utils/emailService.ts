import { Resend } from 'resend';
import { logger } from './logger';

const resend = new Resend(process.env.RESEND_API_KEY || 're_your_api_key_here');

/**
 * CORE ACTIONS
 */

export const sendEmail = async (to: string, subject: string, html: string) => {
  try {
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || 'onboarding@resend.dev',
      to: [to],
      subject,
      html,
    });
    if (error) throw error;
    logger.info(`Email sent: ${data?.id}`);
    return data;
  } catch (error) {
    logger.error('Resend Send error:', error);
    return null;
  }
};

export const sendBatchEmails = async (payload: any[]) => {
  try {
    const formatted = payload.map(p => ({
      from: process.env.EMAIL_FROM || 'onboarding@resend.dev',
      ...p
    }));
    const { data, error } = await resend.batch.send(formatted);
    if (error) throw error;
    return data;
  } catch (error) {
    logger.error('Resend Batch error:', error);
    return null;
  }
};

export const getEmailStatus = async (id: string) => {
  return await resend.emails.get(id);
};

export const updateScheduledEmail = async (id: string, scheduledAt: string) => {
  return await resend.emails.update({ id, scheduledAt });
};

export const cancelScheduledEmail = async (id: string) => {
  return await resend.emails.cancel(id);
};

export const listEmails = async (params = {}) => {
  return await resend.emails.list(params);
};

/**
 * ATTACHMENT MANAGEMENT
 */
export const listAttachments = async (emailId: string) => {
  return await resend.emails.attachments.list({ emailId });
};

export const getAttachment = async (emailId: string, attachmentId: string) => {
  return await resend.emails.attachments.get({ id: attachmentId, emailId });
};

/**
 * BUSINESS TEMPLATES (Localized NPR)
 */

export const sendOTPEmail = async (email: string, otp: string, name: string) => {
  const html = `
    <div style="font-family: sans-serif; max-width: 500px; margin: auto; border: 1px solid #eee; padding: 20px; border-radius: 10px;">
        <h2 style="color: #667eea; text-align: center;">🚌 Smart Bus Pass</h2>
        <p>Namaste <b>${name}</b>,</p>
        <p>Your verification code is:</p>
        <div style="background: #f8fafc; padding: 20px; text-align: center; font-size: 30px; font-weight: bold; color: #667eea; letter-spacing: 4px; border: 2px dashed #cbd5e1;">
            ${otp}
        </div>
        <p style="font-size: 12px; color: #64748b; margin-top: 20px;">This code expires in 10 minutes. If you didn't request this, please ignore this email.</p>
    </div>`;
  return sendEmail(email, 'Verify your Account', html);
};

export const sendTransactionConfirmation = async (email: string, name: string, amount: number, balance: number, txId: string) => {
  const html = `
    <div style="font-family: sans-serif; max-width: 500px; margin: auto; padding: 20px;">
        <div style="background: #10b981; color: white; padding: 20px; border-radius: 10px 10px 0 0; text-align: center;">
            <h1 style="margin:0;">Rs. ${amount}</h1>
            <p style="margin:0;">Recharge Successful</p>
        </div>
        <div style="border: 1px solid #eee; border-top: none; padding: 20px; border-radius: 0 0 10px 10px;">
            <p>Hi ${name}, your bus pass has been topped up.</p>
            <hr style="border:none; border-top: 1px solid #eee; margin: 20px 0;">
            <div style="display:flex; justify-content: space-between; margin-bottom: 10px;">
                <span>Transaction ID</span> <b>${txId}</b>
            </div>
            <div style="display:flex; justify-content: space-between; margin-bottom: 10px;">
                <span>New Balance</span> <b style="color: #10b981;">Rs. ${balance}</b>
            </div>
        </div>
    </div>`;
  return sendEmail(email, `Payment Receipt: NPR ${amount}`, html);
};

export const sendPassExpiredNotification = async (email: string, name: string, passId: string) => {
  const html = `
    <div style="font-family: sans-serif; background: #fff5f5; padding: 30px; border-radius: 12px; border: 1px solid #feb2b2;">
        <h3 style="color: #c53030;">⚠️ Pass Expired</h3>
        <p>Hi ${name}, your pass <b>${passId}</b> has expired. Please renew to continue your journey.</p>
        <a href="${process.env.FRONTEND_URL}/renew" style="background: #c53030; color: white; padding: 10px 20px; text-decoration: none; border-radius: 6px; display: inline-block; margin-top: 10px;">Renew Now</a>
    </div>`;
  return sendEmail(email, 'Your Bus Pass has Expired', html);
};

export const sendPasswordResetEmail = async (email: string, token: string, name: string) => {
  const url = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;
  const html = `
    <div style="font-family: sans-serif; padding: 20px;">
        <h3>Reset Password</h3>
        <p>Hi ${name}, use the link below to reset your password:</p>
        <a href="${url}" style="color: #667eea;">${url}</a>
        <p>If you didn't request this, no action is needed.</p>
    </div>`;
  return sendEmail(email, 'Secure Password Reset', html);
};
