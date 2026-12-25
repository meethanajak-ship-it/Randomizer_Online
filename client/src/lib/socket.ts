/**
 * Typed Socket.io client wrapper that authenticates with the user's Supabase JWT.
 */
import { io, type Socket } from 'socket.io-client';
import type {
  Ack,
  AckResult,
  ClientToServerEvents,
  ServerToClientEvents,
  SocketAuth,
} from '@game/shared';
import { SERVER_URL } from './supabase';

export type GameClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createGameSocket(token: string): GameClientSocket {
  const auth: SocketAuth = { token };
  return io(SERVER_URL, {
    auth,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1_000,
    transports: ['websocket', 'polling'],
  });
}

/**
 * Wraps a Socket.io event acknowledgement with a timeout so UI actions never hang.
 */
export function requestWithAck<T>(
  send: (ack: Ack<T>) => void,
  timeoutMs = 10_000,
): Promise<AckResult<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: 'เซิร์ฟเวอร์ไม่ตอบสนองภายในเวลาที่กำหนด' });
      }
    }, timeoutMs);

    send((result) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(result);
      }
    });
  });
}
