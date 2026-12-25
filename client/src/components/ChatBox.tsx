import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { CHAT_MAX_LENGTH } from '@game/shared';
import type { ChatMessage } from '@game/shared';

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
    <section className="pointer-events-auto absolute bottom-4 left-4 z-20 w-72 sm:w-80 rounded-2xl border border-slate-700/80 bg-slate-950/75 backdrop-blur-md p-3 shadow-xl">
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1 border-b border-slate-800/80">
        <span className="text-[11px] font-black text-cyan-300">💬 แชต (Chat)</span>
        {onHide && (
          <button
            type="button"
            title="ซ่อนกล่องแชต"
            onClick={onHide}
            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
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
          <p className="text-slate-500 italic">
            คลิกมอนตีออโต้ • คลิกของ/กด E เก็บดรอป • กด C สเตตัส • I กระเป๋า
          </p>
        ) : (
          history.map((msg) => (
            <div key={msg.id} className="break-words">
              <span className="font-bold text-cyan-300">{msg.senderName}: </span>
              <span className="text-slate-100">{msg.text}</span>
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
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none select-text"
        />
        <button
          type="submit"
          className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
        >
          ส่ง
        </button>
      </form>
    </section>
  );
}
