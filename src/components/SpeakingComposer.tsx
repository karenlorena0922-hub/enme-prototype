import React, { useEffect, useRef, useState } from 'react';
import '../styles/speaking.css';
interface Engine { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: null | ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void); onend: null | (() => void); onerror: null | ((e: { error: string }) => void) }
export function SpeakingComposer({ disabled, status, onSend }: { disabled: boolean; status: string; onSend(text: string): void }) {
  const [draft, setDraft] = useState('');
  const [original, setOriginal] = useState('');
  const [state, setState] = useState<'idle' | 'listening' | 'processing' | 'review'>('idle');
  const [error, setError] = useState('');
  const engine = useRef<Engine | null>(null);
  useEffect(() => () => { const current = engine.current; if (current) { current.onend = null; current.onresult = null; current.onerror = null; current.abort(); } }, []);
  useEffect(() => { if (disabled && engine.current) engine.current.abort(); }, [disabled]);
  const start = () => {
    const host = window as Window & { SpeechRecognition?: new () => Engine; webkitSpeechRecognition?: new () => Engine };
    const Constructor = host.SpeechRecognition || host.webkitSpeechRecognition;
    if (!Constructor) { setError('Speech recognition is unavailable here. Type your message below.'); return; }
    const next = new Constructor(); engine.current = next;
    next.lang = 'en-US'; next.continuous = true; next.interimResults = true;
    next.onresult = e => { const text = Array.from(e.results).map(r => r[0].transcript).join(' '); setDraft(text); setOriginal(text); };
    next.onend = () => { engine.current = null; setState('review'); };
    next.onerror = e => { setError(`Transcription stopped (${e.error}). You can edit or type your message.`); setState('review'); };
    setError('');
    try { next.start(); setState('listening'); } catch { engine.current = null; setError('Microphone could not start. Type your message instead.'); }
  };
  return <section className="speaking" data-figma-node="1086:9169" aria-labelledby="speaking-title">
    <h2 id="speaking-title">{state === 'listening' ? 'Listening…' : state === 'processing' ? 'Processing…' : state === 'review' ? 'Review your message' : 'Reply now'}</h2>
    <div className="speaking__card"><label htmlFor="speaking-transcript">{state === 'listening' ? 'Live transcript' : 'Your message'}</label>
      <textarea id="speaking-transcript" value={draft} maxLength={2000} placeholder="Speak or type a message…" disabled={disabled || state === 'listening' || state === 'processing'} onChange={e => { setDraft(e.target.value); setState('review'); }} />
      <button type="button" disabled={disabled || state === 'processing'} aria-pressed={state === 'listening'} onClick={() => state === 'listening' ? (setState('processing'), engine.current?.stop()) : start()}>{state === 'listening' ? 'Stop and review' : 'Start microphone'}</button>
    </div>
    {original && original !== draft && <p>Original transcript: {original}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="speaking__actions"><button type="button" disabled={disabled || state === 'listening' || state === 'processing'} onClick={() => { setDraft(original); setState('review'); }}>Restore transcript</button><button type="button" disabled={disabled || !draft.trim() || state !== 'review'} onClick={() => onSend(draft.trim())}>Send</button></div>
    <p className="speaking__privacy">Your browser may use an online speech service. Review and edit before Send. Typing is always available.</p>
    <p role="status" data-testid="speaking-delivery">{status}</p>
  </section>;
}
