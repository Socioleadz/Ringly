import { EventEmitter } from 'events';
import type { Server as SocketIOServer } from 'socket.io';

export interface RinglyDomainEvent {
  event: string;
  workspaceId: string;
  userId?: string; // If provided, deliver strictly to user:{userId} and workspace Admins (never other normal users)
  adminOnly?: boolean;
  publicToWorkspace?: boolean; // True only for shared workspace data (contacts, caller ID availability)
  payload: Record<string, unknown>;
}

export const domainEvents = new EventEmitter();
domainEvents.setMaxListeners(50);

let ioInstance: SocketIOServer | null = null;

export function attachSocketServer(io: SocketIOServer): void {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

// Route real-time events strictly to authorized rooms (never broadcast private data to the whole workspace).
export function broadcastDomainEvent(evt: RinglyDomainEvent): void {
  domainEvents.emit(evt.event, evt);
  if (!ioInstance) return;

  if (evt.publicToWorkspace) {
    ioInstance.to(`workspace:${evt.workspaceId}`).emit(evt.event, evt.payload);
    return;
  }

  if (evt.adminOnly) {
    ioInstance.to(`workspace:${evt.workspaceId}:admins`).emit(evt.event, evt.payload);
    return;
  }

  if (evt.userId) {
    ioInstance.to(`user:${evt.userId}`).emit(evt.event, evt.payload);
    ioInstance.to(`workspace:${evt.workspaceId}:admins`).emit(evt.event, evt.payload);
  }
}

export function disconnectUserSockets(userId: string): void {
  if (!ioInstance) return;
  ioInstance.in(`user:${userId}`).disconnectSockets(true);
}
