import { cap, IN_ARTIFACT } from './platform';
/**
 * Voice: speech-to-text (the browser's built-in recogniser, on iPhone that's
 * Apple's dictation service) and text-to-speech (system voices, on-device).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Rec = any;

function Ctor(): (new () => Rec) | null {
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// Inside Claude the page has no microphone of its own: Claude's dictation and voice stand in.
const dictCap = () => (IN_ARTIFACT ? cap('dictation') : null);
const ttsCap = () => (IN_ARTIFACT ? cap('tts') : null);

export const canListen = () => (IN_ARTIFACT ? !!dictCap() : !!Ctor());
/** Listening without a tap each time (hands-free quiz). Claude's dictation needs a tap to start. */
export const canListenHandsFree = () => !IN_ARTIFACT && !!Ctor();
export const canSpeak = () => (IN_ARTIFACT ? !!ttsCap() || (typeof window !== 'undefined' && 'speechSynthesis' in window) : typeof window !== 'undefined' && 'speechSynthesis' in window);

/** Medical English; keep the phone's own English variant if it has one. */
export function voiceLang(): string {
  const l = navigator.language || 'en-GB';
  return l.toLowerCase().startsWith('en') ? l : 'en-GB';
}

let current: Rec | null = null;

export function stopListening() {
  if (IN_ARTIFACT) void dictCap()?.stop?.().catch(() => undefined);
  try {
    current?.abort();
  } catch {
    /* ignore */
  }
  current = null;
}

/**
 * Continuous dictation. Calls onFinal for each finished phrase and onInterim
 * while you speak. Restarts itself if the phone stops after a pause, until stop() is called.
 */
export function dictate(h: { onFinal: (text: string) => void; onInterim?: (text: string) => void; onEnd?: (error?: string) => void }): () => void {
  const d = dictCap();
  if (IN_ARTIFACT && d) {
    // must start straight from the tap, nothing awaited before it
    let ended = false;
    const offs = [
      d.onPartial(({ text }: { text: string }) => h.onInterim?.(text)),
      d.onFinal(({ text }: { text: string }) => h.onFinal(text.trim())),
      d.onState(({ state, reason }: { state: string; reason?: string }) => {
        if (state === 'idle' && !ended) {
          ended = true;
          offs.forEach((f: () => void) => f());
          h.onInterim?.('');
          h.onEnd?.(reason === 'not_granted' ? 'denied' : reason && !['stopped', 'viewer_stopped', 'hidden'].includes(reason) ? 'error' : undefined);
        }
      }),
    ];
    d.start().catch((e: { code?: string }) => {
      if (ended) return;
      ended = true;
      offs.forEach((f: () => void) => f());
      h.onEnd?.(e?.code === 'not_granted' ? 'denied' : e?.code === 'dismissed' || e?.code === 'stopped' ? undefined : 'error');
    });
    return () => void d.stop().catch(() => undefined);
  }
  const C = Ctor();
  if (!C) {
    h.onEnd?.('unsupported');
    return () => {};
  }
  let stopped = false;
  let fails = 0;
  const start = () => {
    const r: Rec = new C();
    current = r;
    r.lang = voiceLang();
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e: any) => {
      fails = 0;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) h.onFinal(res[0].transcript);
        else interim += res[0].transcript;
      }
      h.onInterim?.(interim);
    };
    r.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        stopped = true;
        h.onEnd?.('denied');
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') fails++;
    };
    r.onend = () => {
      h.onInterim?.('');
      if (!stopped && fails < 3) setTimeout(() => !stopped && start(), 150);
      else if (!stopped) {
        stopped = true;
        h.onEnd?.('error');
      }
    };
    try {
      r.start();
    } catch {
      stopped = true;
      h.onEnd?.('error');
    }
  };
  start();
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      current?.stop();
    } catch {
      /* ignore */
    }
    h.onEnd?.();
  };
}

/** Listens for one answer. Resolves with what was said, or null after silence. */
export function listenOnce(timeoutMs = 9000): Promise<string | null> {
  const C = Ctor();
  if (!C) return Promise.resolve(null);
  return new Promise((resolve) => {
    const r: Rec = new C();
    current = r;
    r.lang = voiceLang();
    r.continuous = false;
    r.interimResults = false;
    let text: string | null = null;
    const t = setTimeout(() => {
      try {
        r.stop();
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    r.onresult = (e: any) => {
      text = Array.from(e.results as ArrayLike<any>)
        .map((x: any) => x[0].transcript)
        .join(' ')
        .trim();
    };
    r.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') text = '__denied__';
    };
    r.onend = () => {
      clearTimeout(t);
      if (current === r) current = null;
      resolve(text || null);
    };
    try {
      r.start();
    } catch {
      clearTimeout(t);
      resolve(null);
    }
  });
}

/** Reads text aloud; resolves when finished (or cancelled). */
export function speak(text: string): Promise<void> {
  const t = ttsCap();
  if (t && text.trim()) return t.speak(text.slice(0, 2000)).catch(() => undefined);
  if (!canSpeak() || !text.trim()) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voiceLang();
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => x.lang === u.lang && /enhanced|premium/i.test(x.name)) ?? voices.find((x) => x.lang === u.lang);
    if (v) u.voice = v;
    u.rate = 1;
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    u.onend = finish;
    u.onerror = finish;
    // iOS sometimes never fires onend: fall back to a generous estimate
    setTimeout(finish, 2000 + text.length * 90);
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  ttsCap()?.stop?.();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/** Spoken punctuation and layout commands for dictating essays. */
export function applySpokenCommands(t: string): { text: string; newParagraph: boolean } {
  let s = ` ${t} `;
  const newParagraph = /\bnew paragraph\b/i.test(s);
  s = s
    .replace(/\bnew paragraph\b/gi, ' ')
    .replace(/\bnew line\b/gi, '\n')
    .replace(/\s*\b(full stop|period)\b/gi, '.')
    .replace(/\s*\bcomma\b/gi, ',')
    .replace(/\s*\bquestion mark\b/gi, '?')
    .replace(/\s*\bcolon\b/gi, ':')
    .replace(/\s*\bsemicolon\b/gi, ';')
    .replace(/\bopen bracket\s*/gi, '(')
    .replace(/\s*\bclose bracket\b/gi, ')')
    .replace(/[ \t]+/g, ' ')
    .trim();
  // capitalise after sentence ends
  s = s.replace(/(^|[.?!]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  return { text: s, newParagraph };
}

// ---------------------------------------------------------------------------
// Understanding spoken answers in hands-free quizzes
// ---------------------------------------------------------------------------

const LETTERS: Record<string, number> = { a: 0, ay: 0, eh: 0, b: 1, be: 1, bee: 1, c: 2, see: 2, sea: 2, si: 2, d: 3, dee: 3, de: 3, e: 4, ee: 4 };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Which MCQ option was said: a letter ("B", "option C", "the answer is D") or the option's words. */
export function matchOption(said: string, options: string[]): number | null {
  const s = norm(said);
  const m = /^(?:(?:it s|its|i think|the answer is|answer|option|letter|choice)\s+)*([a-e]|ay|eh|bee|be|see|sea|si|dee|de|ee)(?:\s|$)/.exec(s);
  if (m && LETTERS[m[1]] !== undefined && LETTERS[m[1]] < options.length) return LETTERS[m[1]];
  const words = new Set(s.split(' ').filter((w) => w.length > 2));
  let best = -1;
  let bestScore = 0;
  options.forEach((o, i) => {
    const ow = norm(o).split(' ').filter((w) => w.length > 2);
    if (!ow.length) return;
    const hit = ow.filter((w) => words.has(w)).length / ow.length;
    if (hit > bestScore) {
      bestScore = hit;
      best = i;
    }
  });
  return bestScore >= 0.6 ? best : null;
}

export type Spoken = 'again' | 'hard' | 'good' | 'easy' | 'next' | 'repeat' | 'show' | 'stop' | null;

export function matchCommand(said: string): Spoken {
  const s = norm(said);
  if (/\b(stop|end|exit|pause)\b/.test(s)) return 'stop';
  if (/\b(repeat|say (it )?again|pardon|what)\b/.test(s)) return 'repeat';
  if (/\b(again|wrong|forgot|didn t know|no idea)\b/.test(s)) return 'again';
  if (/\b(hard|difficult)\b/.test(s)) return 'hard';
  if (/\b(easy)\b/.test(s)) return 'easy';
  if (/\b(good|ok|okay|fine|correct|right)\b/.test(s)) return 'good';
  if (/\b(next|continue|skip)\b/.test(s)) return 'next';
  if (/\b(show|reveal|answer|don t know|i don t know)\b/.test(s)) return 'show';
  return null;
}

/** iPhone only lets a page start speaking from a tap: call this inside the tap that turns voice on. */
export function unlockSpeech() {
  if (ttsCap() || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}

/** Text tidied for reading aloud: blanks are read as "blank". */
export function forSpeech(t: string): string {
  return t
    .replace(/_{3,}|\[(?:\.\.\.|…)\]|\[\s*\]/g, ' blank ')
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
