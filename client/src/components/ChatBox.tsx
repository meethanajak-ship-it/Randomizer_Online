import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { CHAT_MAX_LENGTH } from '@game/shared';
import type { ChatMessage } from '@game/shared';
import { RpgPanel } from './ui';

interface ChatBoxProps {
  readonly history: readonly ChatMessage[];
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onFocusInput: () => void;
  readonly onSendMessage: (text: string) => void;
  readonly onHide?: () => void;
}

export function ChatBox({ history, inputRef, onFocusInput, onSendMessage, onHide }: ChatBoxProps) {
  const [text, setText] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [history]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length > 0) {
      onSendMessage(trimmed.slice(0, CHAT_MAX_LENGTH));
      setText('');
    }
    inputRef.current?.blur();
  };

  return (
    <RpgPanel variant="hud" className="w-72 sm:w-80 p-3">
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--ui-border-gold-dark)]/70">
        <span className="font-display text-[11px] font-bold tracking-wider text-amber-200">
          💬 แชต (CHAT)
        </span>
        {onHide && (
          <button
            type="button"
            title="ซ่อนกล่องแชต"
            onClick={onHide}
            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--ui-text-muted)] hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>
      <div
        ref={scrollRef}
        className="h-28 overflow-y-auto space-y-1 pr-1 text-xs leading-relaxed"
      >
        {history.length === 0 ? (
          <p className="text-[var(--ui-text-muted)] italic text-[11px]">
            คลิกมอนตีออโต้ • E เก็บของ • M แผนที่โลก • T เทรด • B ตั้งร้าน
          </p>
        ) : (
          history.map((msg) => (
            <div key={msg.id} className="break-words">
              <span className="font-bold text-[var(--ui-accent)]">{msg.senderName}: </span>
              <span className="text-[var(--ui-text-main)]">{msg.text}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-2 flex gap-1.5">
        <input
          ref={inputRef}
          type="text"
          maxLength={CHAT_MAX_LENGTH}
          value={text}
          onFocus={onFocusInput}
          onChange={(e) => setText(e.target.value)}
          placeholder="กด Enter เพื่อแชต..."
          className="flex-1 rounded-lg border border-[var(--ui-border-gold-dark)] bg-[var(--ui-bg-inset)] px-3 py-1.5 text-xs text-[var(--ui-text-main)] placeholder-slate-500 focus:border-[var(--ui-accent)] focus:outline-none select-text"
        />
        <button
          type="submit"
          className="rounded-lg border border-amber-300/70 bg-gradient-to-b from-amber-400 via-amber-500 to-amber-700 px-3 py-1.5 text-xs font-black text-slate-950 hover:brightness-110 cursor-pointer"
        >
          ส่ง
        </button>
      </form>
    </RpgPanel>
  );
}
