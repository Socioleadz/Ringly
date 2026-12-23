import { io, Socket } from 'socket.io-client';

export const SYNC_EVENTS = [
  'CallerIDReserved',
  'CallerIDReleased',
  'ContactCreated',
  'ContactUpdated',
  'ContactArchived',
  'CallStarted',
  'CallCompleted',
  'FollowUpCreated',
  'FollowUpDue',
  'MeetingBooked',
  'IncomingCall',
  'VoicemailReceived',
  'TargetUpdated',
  'UserInvited',
  'UserDeactivated',
  'SpendingLimitReached',
  'CompanyUpdated',
  'CategoryUpdated',
  'ReminderDue',
] as const;

export type SyncEventName = (typeof SYNC_EVENTS)[number];

export interface SyncEventPayload {
  notification?: { title?: string; message?: string };
  reminder?: { title?: string };
}

export function createSocketConnection(
  token: string,
  handlers: {
    onEvent: (event: SyncEventName, payload: SyncEventPayload) => void;
    onServerDisconnect: () => void;
  }
): Socket {
  const socket = io({ auth: { token }, path: '/socket.io', transports: ['websocket', 'polling'] });
  for (const evt of SYNC_EVENTS) {
    socket.on(evt, (payload: SyncEventPayload) => handlers.onEvent(evt, payload));
  }
  socket.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') handlers.onServerDisconnect();
  });
  return socket;
}
