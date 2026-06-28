import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { NotificationType } from '@nexus/shared-types';
import { PrismaService } from '@/database/prisma.service';

interface SendEmailOptions {
  to: string;
  type: NotificationType;
  data: Record<string, unknown>;
}

interface SaveNotificationOptions {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private transporter: nodemailer.Transporter;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.transporter = nodemailer.createTransport({
      host: config.get<string>('email.host'),
      port: config.get<number>('email.port', 587),
      auth: {
        user: config.get<string>('email.user'),
        pass: config.get<string>('email.pass'),
      },
    });
  }

  async sendEmail(options: SendEmailOptions): Promise<void> {
    try {
      const { subject, html } = this.buildEmailTemplate(options.type, options.data);
      const fromName = this.config.get<string>('email.fromName', 'Nexus Commerce');
      const fromEmail = this.config.get<string>('email.fromEmail', 'no-reply@nexuscommerce.com');

      await this.transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: options.to,
        subject,
        html,
      });
    } catch (error) {
      // Non-fatal: log and continue — don't throw so auth flows don't break
      this.logger.error(`Failed to send email (${options.type}): ${(error as Error).message}`);
    }
  }

  async saveNotification(options: SaveNotificationOptions): Promise<void> {
    await this.prisma.notification.create({
      data: {
        userId: options.userId,
        type: options.type,
        title: options.title,
        body: options.body,
        data: options.data ?? {},
      },
    });
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, isRead: false },
    });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }

  // ── Email Templates ───────────────────────────────────────────────────────

  private buildEmailTemplate(
    type: NotificationType,
    data: Record<string, unknown>,
  ): { subject: string; html: string } {
    const baseStyle = `
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      max-width: 600px; margin: 0 auto; background: #ffffff;
    `;
    const headerBg = '#0f172a';
    const accentColor = '#6366f1';

    const wrap = (subject: string, body: string) => ({
      subject,
      html: `
        <div style="${baseStyle}">
          <div style="background:${headerBg};padding:24px 32px;">
            <h1 style="color:#fff;font-size:22px;margin:0;font-weight:600;">Nexus Commerce</h1>
          </div>
          <div style="padding:32px;">${body}</div>
          <div style="background:#f8fafc;padding:16px 32px;text-align:center;color:#94a3b8;font-size:12px;">
            © ${new Date().getFullYear()} Nexus Commerce. All rights reserved.
          </div>
        </div>`,
    });

    const btn = (text: string, url: string) =>
      `<a href="${url}" style="display:inline-block;background:${accentColor};color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;margin:16px 0;">${text}</a>`;

    switch (type) {
      case NotificationType.EMAIL_VERIFICATION:
        return wrap('Verify your email — Nexus Commerce', `
          <h2 style="color:#0f172a;">Verify Your Email</h2>
          <p>Hi there! Use the code below to verify your email address.</p>
          <div style="background:#f1f5f9;border-radius:12px;padding:24px;text-align:center;margin:24px 0;">
            <span style="font-size:36px;font-weight:700;letter-spacing:8px;color:#0f172a;">${data.otp}</span>
          </div>
          <p style="color:#64748b;font-size:14px;">This code expires in 15 minutes. If you didn't create an account, ignore this email.</p>
        `);

      case NotificationType.PASSWORD_RESET:
        return wrap('Reset your password — Nexus Commerce', `
          <h2 style="color:#0f172a;">Reset Your Password</h2>
          <p>Hi ${data.firstName},</p>
          <p>We received a request to reset your password. Click below to choose a new one.</p>
          ${btn('Reset Password', String(data.resetUrl))}
          <p style="color:#64748b;font-size:14px;">This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
        `);

      case NotificationType.ORDER_CREATED:
        return wrap(`Order Confirmed — #${data.orderNumber}`, `
          <h2 style="color:#0f172a;">Order Confirmed</h2>
          <p>Hi ${data.firstName},</p>
          <p>Your order <strong>#${data.orderNumber}</strong> has been received and is being processed.</p>
          <p><strong>Total:</strong> $${data.total}</p>
          ${btn('View Order', String(data.orderUrl))}
        `);

      case NotificationType.ORDER_STATUS_UPDATED:
        return wrap(`Order Update — #${data.orderNumber}`, `
          <h2 style="color:#0f172a;">Order Status Updated</h2>
          <p>Hi ${data.firstName},</p>
          <p>Your order <strong>#${data.orderNumber}</strong> status has changed to <strong>${data.status}</strong>.</p>
          ${data.trackingUrl ? btn('Track Package', String(data.trackingUrl)) : ''}
        `);

      case NotificationType.PAYMENT_SUCCEEDED:
        return wrap('Payment Successful', `
          <h2 style="color:#0f172a;">Payment Received</h2>
          <p>Hi ${data.firstName},</p>
          <p>Your payment of <strong>$${data.amount}</strong> for order <strong>#${data.orderNumber}</strong> was successful.</p>
        `);

      case NotificationType.SELLER_APPROVED:
        return wrap('Your seller account is approved!', `
          <h2 style="color:#0f172a;">Welcome to the Marketplace</h2>
          <p>Hi ${data.firstName},</p>
          <p>Your seller account <strong>${data.storeName}</strong> has been approved. You can now list products.</p>
          ${btn('Go to Dashboard', String(data.dashboardUrl))}
        `);

      case NotificationType.LOW_STOCK_ALERT:
        return wrap('Low Stock Alert', `
          <h2 style="color:#0f172a;">Low Stock Alert</h2>
          <p>The following product variant is running low:</p>
          <p><strong>${data.productName}</strong> (${data.variantLabel}): <strong>${data.quantity} units remaining</strong></p>
          ${btn('Manage Inventory', String(data.inventoryUrl))}
        `);

      default:
        return wrap('Notification from Nexus Commerce', `
          <h2>${data.title ?? 'Notification'}</h2>
          <p>${data.body ?? ''}</p>
        `);
    }
  }
}
