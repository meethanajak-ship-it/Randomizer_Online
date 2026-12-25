import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { GAME_TITLE } from '@game/shared';
import type { CharacterSummary, CreateCharacterPayload, SelfState, WorldSnapshot } from '@game/shared';
import { AuthScreen, type KickedReason } from './components/AuthScreen';
import {
  CharacterSelectScreen,
  type SocketStatus,
} from './components/CharacterSelectScreen';
import { GameWorldScreen } from './components/GameWorldScreen';
import {
  createGameSocket,
  requestWithAck,
  type GameClientSocket,
} from './lib/socket';
import {
  isSupabaseConfigured,
  missingClientEnvVars,
  supabase,
} from './lib/supabase';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [kickedReason, setKickedReason] = useState<KickedReason>(null);

  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [socketError, setSocketError] = useState<string | null>(null);
  const [socketNonce, setSocketNonce] = useState(0);

  const [characters, setCharacters] = useState<CharacterSummary[]>([]);
  const [loadingCharacters, setLoadingCharacters] = useState(false);
  const [busyCharacterId, setBusyCharacterId] = useState<string | null>(null);
  const [selfState, setSelfState] = useState<SelfState | null>(null);

  const socketRef = useRef<GameClientSocket | null>(null);
  const latestSnapshotRef = useRef<WorldSnapshot | null>(null);

  const fetchCharacters = useCallback(async (socket: GameClientSocket): Promise<void> => {
    setLoadingCharacters(true);
    const res = await requestWithAck<CharacterSummary[]>((ack) => {
      socket.emit('character:list', ack);
    });
    setLoadingCharacters(false);

    if (res.ok) {
      setCharacters(res.data);
      setSocketError(null);
    } else {
      setSocketError(res.error);
    }
  }, []);

  // Subscribe to Supabase Auth session lifecycle.
  useEffect(() => {
    if (!supabase) return;
    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAuthReady(true);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (event === 'SIGNED_IN' && nextSession) {
        setKickedReason(null);
        if (window.location.search.includes('code=') || window.location.hash.includes('access_token=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
      if (!nextSession) {
        setSelfState(null);
        setCharacters([]);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  // Manage Socket.io lifecycle tied to the active Supabase access token.
  // If this tab was kicked, stay on AuthScreen until the user explicitly signs in again.
  const accessToken = kickedReason ? null : (session?.access_token ?? null);

  useEffect(() => {
    if (!accessToken) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocketStatus('disconnected');
      setSocketError(null);
      return;
    }

    setSocketStatus('connecting');
    setSocketError(null);

    const socket = createGameSocket(accessToken);
    socketRef.current = socket;

    const handleConnect = (): void => {
      setSocketStatus('connected');
      setSocketError(null);
      void fetchCharacters(socket);
    };

    const handleConnectError = (err: Error): void => {
      setSocketStatus('error');
      const msg = err.message.startsWith('AUTH_')
        ? 'การยืนยันตัวตน JWT ไม่ผ่าน กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่'
        : `ไม่สามารถเชื่อมต่อ Game Server ได้ (${err.message})`;
      setSocketError(msg);
    };

    const handleDisconnect = (): void => {
      setSocketStatus('disconnected');
    };

    const handleKicked = (payload: {
      reason: 'duplicate_login' | 'banned' | 'server_shutdown';
    }): void => {
      // Stop auto-reconnecting so kicked tabs never fight the newer session in a loop.
      socket.io.opts.reconnection = false;
      socket.disconnect();
      socketRef.current = null;
      setSelfState(null);
      latestSnapshotRef.current = null;
      setCharacters([]);
      setSocketStatus('disconnected');
      setKickedReason(payload.reason);
    };

    const handleSelfUpdate = (nextState: SelfState): void => {
      setSelfState(nextState);
    };

    const handleWorldSnapshot = (snapshot: WorldSnapshot): void => {
      latestSnapshotRef.current = snapshot;
    };

    socket.on('connect', handleConnect);
    socket.on('connect_error', handleConnectError);
    socket.on('disconnect', handleDisconnect);
    socket.on('session:kicked', handleKicked);
    socket.on('self:update', handleSelfUpdate);
    socket.on('world:snapshot', handleWorldSnapshot);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('connect_error', handleConnectError);
      socket.off('disconnect', handleDisconnect);
      socket.off('session:kicked', handleKicked);
      socket.off('self:update', handleSelfUpdate);
      socket.off('world:snapshot', handleWorldSnapshot);
      socket.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [accessToken, socketNonce, fetchCharacters]);

  const handleLogout = useCallback((): void => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    setSelfState(null);
    setCharacters([]);
    setKickedReason(null);
    if (supabase) {
      // Scope 'local' so logging out one tab does not revoke other sessions unintentionally.
      void supabase.auth.signOut({ scope: 'local' });
    }
  }, []);

  const handleCreateCharacter = useCallback(
    async (payload: CreateCharacterPayload): Promise<string | null> => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        return 'ยังไม่ได้เชื่อมต่อกับ Game Server';
      }
      const res = await requestWithAck<CharacterSummary>((ack) => {
        socket.emit('character:create', payload, ack);
      });
      if (!res.ok) return res.error;
      setCharacters((prev) => [...prev, res.data].sort((a, b) => a.slot - b.slot));
      return null;
    },
    [],
  );

  const handleDeleteCharacter = useCallback(async (characterId: string): Promise<string | null> => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      return 'ยังไม่ได้เชื่อมต่อกับ Game Server';
    }
    const res = await requestWithAck<{ characterId: string }>((ack) => {
      socket.emit('character:delete', { characterId }, ack);
    });
    if (!res.ok) return res.error;
    setCharacters((prev) => prev.filter((c) => c.id !== res.data.characterId));
    return null;
  }, []);

  const handleSelectCharacter = useCallback(async (characterId: string): Promise<string | null> => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      return 'ยังไม่ได้เชื่อมต่อกับ Game Server';
    }
    setBusyCharacterId(characterId);
    const res = await requestWithAck<SelfState>((ack) => {
      socket.emit('character:select', { characterId }, ack);
    });
    setBusyCharacterId(null);
    if (!res.ok) return res.error;
    setSelfState(res.data);
    return null;
  }, []);

  const handleChangeCharacter = useCallback((): void => {
    socketRef.current?.emit('character:deselect');
    setSelfState(null);
    latestSnapshotRef.current = null;
  }, []);

  // Missing client/.env setup helper (prevents unhandled crashes).
  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-lg w-full rounded-2xl border border-amber-500/40 bg-slate-950/90 p-6 shadow-2xl">
          <h1 className="text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300">
            {GAME_TITLE}
          </h1>
          <h2 className="mt-3 text-base font-bold text-amber-300">
            ยังไม่ได้ตั้งค่าไฟล์ client/.env
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            กรุณาคัดลอก <code className="text-cyan-300">client/.env.example</code> เป็น{' '}
            <code className="text-cyan-300">client/.env</code> แล้วกรอกค่าต่อไปนี้ให้ครบ จากนั้นรีสตาร์ต Vite:
          </p>
          <ul className="mt-3 space-y-1 rounded-xl border border-slate-800 bg-slate-900/90 p-3 font-mono text-xs text-amber-200">
            {missingClientEnvVars.map((envName) => (
              <li key={envName}>• {envName}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-400">
            * ใช้เฉพาะ Anon Key ฝั่ง Client ห้ามใส่ Service Role Key ใน client/.env เด็ดขาด
          </p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center">
          <div className="text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300">
            {GAME_TITLE}
          </div>
          <p className="mt-2 text-sm text-slate-400 animate-pulse">กำลังตรวจสอบสถานะบัญชี...</p>
        </div>
      </div>
    );
  }

  if (!session || kickedReason !== null) {
    return (
      <AuthScreen
        kickedReason={kickedReason}
        onClearKicked={() => setKickedReason(null)}
        onAuthSuccess={() => setSocketNonce((n) => n + 1)}
      />
    );
  }

  if (selfState && socketRef.current) {
    const providerRaw = session.user.app_metadata?.['provider'];
    const provider = typeof providerRaw === 'string' ? providerRaw : 'email';
    return (
      <GameWorldScreen
        socket={socketRef.current}
        selfState={selfState}
        account={{
          userId: session.user.id,
          email: session.user.email ?? null,
          provider,
        }}
        initialSnapshot={latestSnapshotRef.current}
        onChangeCharacter={handleChangeCharacter}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <CharacterSelectScreen
      email={session.user.email ?? session.user.id}
      userId={session.user.id}
      socketStatus={socketStatus}
      socketError={socketError}
      characters={characters}
      loading={loadingCharacters}
      busyCharacterId={busyCharacterId}
      onReconnect={() => setSocketNonce((n) => n + 1)}
      onRefresh={() => {
        if (socketRef.current) void fetchCharacters(socketRef.current);
      }}
      onCreateCharacter={handleCreateCharacter}
      onDeleteCharacter={handleDeleteCharacter}
      onSelectCharacter={handleSelectCharacter}
      onLogout={handleLogout}
    />
  );
}
