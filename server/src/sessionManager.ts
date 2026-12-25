/**
 * Tracks active Socket.io sessions per Supabase userId and enforces
 * single-session login, allowing an async Auto-Save hook BEFORE kicking
 * the older socket on duplicate login.
 */
import type { Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@game/shared';

export type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export class SessionManager {
  private readonly activeByUser = new Map<string, GameSocket>();

  getActive(userId: string): GameSocket | undefined {
    return this.activeByUser.get(userId);
  }

  /**
   * Registers a user's socket. If the same user already has an active socket,
   * awaits `beforeKick` (to Auto-Save the older character cleanly) before
   * emitting `session:kicked` and disconnecting the older socket.
   */
  async register(
    userId: string,
    socket: GameSocket,
    beforeKick?: (previous: GameSocket) => Promise<void> | void,
  ): Promise<boolean> {
    const previous = this.activeByUser.get(userId);
    let kickedPrevious = false;

    // Immediately claim the slot for the new socket to avoid race conditions.
    this.activeByUser.set(userId, socket);

    if (previous && previous.id !== socket.id) {
      if (beforeKick) {
        await beforeKick(previous);
      }
      previous.emit('session:kicked', { reason: 'duplicate_login' });
      previous.disconnect(true);
      kickedPrevious = true;
    }

    return kickedPrevious;
  }

  /**
   * Removes the socket only if it is still the registered active socket for
   * this user (prevents a kicked socket's disconnect event from evicting the new one).
   */
  unregister(userId: string, socketId: string): void {
    const current = this.activeByUser.get(userId);
    if (current && current.id === socketId) {
      this.activeByUser.delete(userId);
    }
  }

  kickAll(reason: 'server_shutdown'): void {
    for (const socket of this.activeByUser.values()) {
      socket.emit('session:kicked', { reason });
      socket.disconnect(true);
    }
    this.activeByUser.clear();
  }

  onlineCount(): number {
    return this.activeByUser.size;
  }
}
