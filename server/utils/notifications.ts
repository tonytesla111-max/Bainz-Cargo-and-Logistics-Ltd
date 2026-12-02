import type { Server as SocketIOServer } from 'socket.io';
import { config } from '../config.ts';
import { db, newId } from '../db.ts';

let ioRef: SocketIOServer | null = null;

export function bindNotificationSocket(io: SocketIOServer): void {
  ioRef = io;
}

export interface DispatchNotificationInput {
  eventType: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  recipientUserIds?: string[];
  recipientRoles?: string[];
  customerId?: string | null;
  transporterId?: string | null;
  driverId?: string | null;
  clearingAgentId?: string | null;
  requestedExternalChannels?: Array<'EMAIL' | 'SMS' | 'WHATSAPP'>;
}

/**
 * Event-driven notification dispatcher.
 * - Always creates persistent in-app notifications for targeted users and pushes via Socket.io.
 * - Records honest external channel adapter status ('PROVIDER_UNCONFIGURED' when SMTP/SMS/WhatsApp keys are absent).
 * - Never falsely claims an external email/SMS/WhatsApp message was delivered when unconfigured.
 */
export function dispatchNotification(input: DispatchNotificationInput): void {
  try {
    const userIds = new Set<string>(input.recipientUserIds || []);

    if (input.recipientRoles && input.recipientRoles.length > 0) {
      const placeholders = input.recipientRoles.map(() => '?').join(',');
      const rows = db
        .prepare(`SELECT id FROM users WHERE isActive = 1 AND role IN (${placeholders})`)
        .all(...input.recipientRoles) as Array<{ id: string }>;
      rows.forEach((r) => userIds.add(r.id));
    }

    if (input.customerId) {
      const rows = db
        .prepare(`SELECT id FROM users WHERE isActive = 1 AND customerId = ?`)
        .all(input.customerId) as Array<{ id: string }>;
      rows.forEach((r) => userIds.add(r.id));
    }

    if (input.transporterId) {
      const rows = db
        .prepare(`SELECT id FROM users WHERE isActive = 1 AND transporterId = ?`)
        .all(input.transporterId) as Array<{ id: string }>;
      rows.forEach((r) => userIds.add(r.id));
    }

    if (input.driverId) {
      const rows = db
        .prepare(`SELECT id FROM users WHERE isActive = 1 AND driverId = ?`)
        .all(input.driverId) as Array<{ id: string }>;
      rows.forEach((r) => userIds.add(r.id));
    }

    if (input.clearingAgentId) {
      const rows = db
        .prepare(`SELECT id FROM users WHERE isActive = 1 AND clearingAgentId = ?`)
        .all(input.clearingAgentId) as Array<{ id: string }>;
      rows.forEach((r) => userIds.add(r.id));
    }

    const externalStatus: Record<string, string> = {};
    for (const ch of input.requestedExternalChannels || []) {
      if (ch === 'EMAIL') {
        externalStatus.EMAIL = config.providers.emailConfigured ? 'QUEUED' : 'PROVIDER_UNCONFIGURED';
      } else if (ch === 'SMS') {
        externalStatus.SMS = config.providers.smsConfigured ? 'QUEUED' : 'PROVIDER_UNCONFIGURED';
      } else if (ch === 'WHATSAPP') {
        externalStatus.WHATSAPP = config.providers.whatsappConfigured ? 'QUEUED' : 'PROVIDER_UNCONFIGURED';
      }
    }

    const channelSummary =
      Object.keys(externalStatus).length > 0 ? JSON.stringify(externalStatus) : JSON.stringify({ IN_APP: 'DELIVERED' });

    const insertStmt = db.prepare(`
      INSERT INTO notifications (id, userId, eventType, title, message, entityType, entityId, channelStatus, isRead)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    `);

    for (const uid of userIds) {
      const id = newId();
      insertStmt.run(
        id,
        uid,
        input.eventType,
        input.title,
        input.message,
        input.entityType ?? null,
        input.entityId ?? null,
        channelSummary
      );
      if (ioRef) {
        ioRef.to(`user:${uid}`).emit('notification', {
          id,
          eventType: input.eventType,
          title: input.title,
          message: input.message,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          channelStatus: externalStatus,
          createdAt: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    console.error('Notification dispatch failed:', err);
  }
}
