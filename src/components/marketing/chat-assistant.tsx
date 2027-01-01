"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bot, Loader2, Send, Sparkles, X } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = ["E-commerce website আছে?", "Membership-এ কী পাবো?", "bKash দিয়ে কিভাবে কিনবো?", "Laravel projects"];
const STORE_KEY = "sh_chat";

/** Turns /paths and https:// URLs in a reply into links; keeps everything else as plain text (no HTML injection). */
function linkify(text: string): ReactNode[] {
  const parts = text.split(/(https?:\/\/[^\s)]+|\/(?:products|categories|membership|reviews|cart|checkout|account|pages)[^\s),]*)/g);
  return parts.map((part, i) => {
    if (/^https?:\/\//.test(part)) {
      return (
        <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="break-all font-semibold text-brand-700 underline">
          {part.replace(/^https?:\/\//, "")}
        </a>
      );
    }
    if (part.startsWith("/")) {
      return (
        <Link key={i} href={part} className="break-all font-semibold text-brand-700 underline">
          {part}
        </Link>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function ChatAssistant({ name, greeting }: { name: string; greeting: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "[]") as Msg[];
      if (Array.isArray(saved) && saved.length) setTimeout(() => setMessages(saved.slice(-12)), 0);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-12)));
    } catch {
      /* ignore */
    }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function send(text: string) {
    const q = text.trim().slice(0, 1000);
    if (!q || busy) return;
    const next: Msg[] = [...messages, { role: "user" as const, content: q }].slice(-12);
    // The API needs the conversation to start with a user turn.
    while (next.length && next[0].role !== "user") next.shift();
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }) });
      const data = (await res.json().catch(() => null)) as { reply?: string } | null;
      setMessages((m) => [...m, { role: "assistant", content: data?.reply ?? "Sorry, something went wrong. Please try again." }]);
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: "Network problem — please try again." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="brand-gradient fixed bottom-20 right-4 z-40 inline-flex h-14 items-center gap-2 rounded-full px-4 font-semibold text-white shadow-lg transition hover:scale-105 md:bottom-5 md:right-5"
          aria-label={`Open ${name}`}
        >
          <Sparkles className="size-5" aria-hidden /> <span className="hidden sm:inline">Message</span>
        </button>
      ) : (
        <div role="dialog" aria-label={name} className="fixed inset-x-3 bottom-20 z-50 flex max-h-[75dvh] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl sm:inset-x-auto sm:right-5 sm:w-[380px] md:bottom-5">
          <div className="brand-gradient flex items-center justify-between px-4 py-3 text-white">
            <p className="flex items-center gap-2 font-semibold">
              <Bot className="size-5" aria-hidden /> {name}
            </p>
            <button type="button" onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-full hover:bg-white/15" aria-label="Close chat">
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-surface p-4 text-sm" aria-live="polite">
            <div className="font-bangla max-w-[85%] whitespace-pre-line rounded-2xl rounded-tl-sm bg-white p-3 shadow-sm ring-1 ring-line">{greeting}</div>
            {messages.length === 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => void send(s)} className="font-bangla rounded-full border border-brand-100 bg-white px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`font-bangla max-w-[85%] whitespace-pre-line rounded-2xl p-3 ${m.role === "user" ? "ml-auto rounded-tr-sm bg-brand-600 text-white" : "rounded-tl-sm bg-white shadow-sm ring-1 ring-line"}`}
              >
                {m.role === "assistant" ? linkify(m.content) : m.content}
              </div>
            ))}
            {busy ? (
              <div className="inline-flex items-center gap-2 rounded-2xl bg-white p-3 text-muted shadow-sm ring-1 ring-line">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Typing…
              </div>
            ) : null}
          </div>
          <form
            className="flex items-end gap-2 border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <label htmlFor="chat-input" className="sr-only">
              Your message
            </label>
            <textarea
              id="chat-input"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              maxLength={1000}
              placeholder="বাংলা বা English-এ লিখুন…"
              className="font-bangla max-h-28 min-h-10 flex-1 resize-none rounded-lg border border-line px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <button type="submit" disabled={busy || !input.trim()} className="brand-gradient grid size-10 place-items-center rounded-lg text-white disabled:opacity-50" aria-label="Send">
              <Send className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
