import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Send,
  Volume2,
  Mic,
  Square,
  Camera,
  AudioLines,
  RotateCcw,
  Sparkles,
  Loader2,
} from 'lucide-react';
import type { BikeModel } from '../data/bikes';

export interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  photoUrl?: string;
}

interface BikeAiChatProps {
  selectedBike: BikeModel;
  wishlistIds: string[];
  compareIds: string[];
  engineRunning: boolean;
  onToggleSoundDemo: () => void;
  externalPromptTrigger: { prompt: string; seq: number } | null;
}

const SUGGESTED_QUESTIONS = [
  'Best Kawasaki Ninja under ₹16,00,000?',
  'Compare Ninja H2R vs Panigale V4 S',
  'Which BMW bike is best for street riding?',
  'Compare Yamaha YZF-R1M vs R1 vs R6',
  'Best Suzuki GSX bike for beginners?',
];

export function BikeAiChat({
  selectedBike,
  wishlistIds,
  compareIds,
  engineRunning,
  onToggleSoundDemo,
  externalPromptTrigger,
}: BikeAiChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'bot',
      text: `Welcome to BNL Showroom. You are viewing the ${selectedBike.name} (${selectedBike.priceFormatted}). Ask me about any of our 5 brands (Kawasaki, BMW Motorrad, Ducati, Suzuki, Yamaha), compare specs, or tap Voice to speak.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSeqRef = useRef<number>(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const ttsSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, isLoading, isTranscribing]);

  const stopMediaTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {}
      }
      stopMediaTracks();
    };
  }, [ttsSupported]);

  // Handle external prompts (e.g. "Ask BIKE AI to Compare" button)
  useEffect(() => {
    if (externalPromptTrigger && externalPromptTrigger.seq !== lastSeqRef.current) {
      lastSeqRef.current = externalPromptTrigger.seq;
      sendMessage(externalPromptTrigger.prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPromptTrigger]);

  const sendMessage = async (
    text: string,
    photoOpts?: { dataUrl: string; base64: string; mimeType: string }
  ) => {
    const trimmed = text.trim();
    if (!trimmed && !photoOpts) return;
    if (isLoading) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed || `Compare this photo with the ${selectedBike.shortName}.`,
      photoUrl: photoOpts?.dataUrl,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

    try {
      const resp = await fetch('/api/bike-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: userMsg.text,
          selectedBikeId: selectedBike.id,
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          wishlistIds,
          compareIds,
          imageBase64: photoOpts?.base64,
          imageMimeType: photoOpts?.mimeType,
        }),
      });

      const data = (await resp.json()) as { reply?: string; error?: string };
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'BIKE AI could not generate a response.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          text: data.reply!,
        },
      ]);
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const msg = isAbort
        ? 'BIKE AI timed out while generating a response. Please try again.'
        : err instanceof Error
        ? err.message
        : 'Unable to reach BIKE AI right now.';
      setErrorMsg(msg);
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) {
          reject(new Error('Failed to encode audio.'));
          return;
        }
        resolve(result.slice(commaIdx + 1));
      };
      reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
      reader.readAsDataURL(blob);
    });

  const transcribeAndSend = async (blob: Blob, mimeType: string) => {
    if (blob.size < 400) {
      setErrorMsg('Recording was too short. Tap Voice, speak your question, then tap Stop.');
      return;
    }

    setIsTranscribing(true);
    setErrorMsg(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType }),
      });
      const data = (await resp.json()) as { transcript?: string; error?: string };
      if (!resp.ok || !data.transcript) {
        throw new Error(data.error || 'Could not transcribe voice input.');
      }
      setInput(data.transcript);
      await sendMessage(data.transcript);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Voice transcription failed. Please try typing your question.'
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const startSpeechRecognitionFallback = () => {
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setErrorMsg(
        'Voice input is not supported in this browser. Please try Chrome or Edge, or type your question.'
      );
      return;
    }

    try {
      const rec = new SpeechRecCtor() as {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (e: { error?: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      speechRecRef.current = rec;
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setIsListening(true);
      setErrorMsg(null);

      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setInput(transcript);
          sendMessage(transcript);
        }
      };
      rec.onerror = (event) => {
        setIsListening(false);
        speechRecRef.current = null;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setErrorMsg('Microphone permission was blocked. Please allow microphone access in your browser.');
        } else if (event.error === 'no-speech') {
          setErrorMsg('No speech detected. Please tap Voice and speak clearly.');
        } else if (event.error === 'audio-capture') {
          setErrorMsg('No microphone detected on this device.');
        } else {
          setErrorMsg(`Voice input error (${event.error || 'unknown'}). Please try again.`);
        }
      };
      rec.onend = () => {
        setIsListening(false);
        speechRecRef.current = null;
      };
      rec.start();
    } catch {
      setIsListening(false);
      setErrorMsg('Could not start voice recognition. Please allow microphone access.');
    }
  };

  const handleVoice = async () => {
    if (isTranscribing || isLoading) return;

    // Stop active recording / recognition
    if (isListening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {}
      }
      setIsListening(false);
      return;
    }

    setErrorMsg(null);

    // Preferred path: MediaRecorder + Gemini 3.5 Transcribe (works reliably inside iframes)
    const canRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!canRecord) {
      startSpeechRecognitionFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime =
        preferredTypes.find((t) =>
          typeof MediaRecorder.isTypeSupported === 'function'
            ? MediaRecorder.isTypeSupported(t)
            : false
        ) || '';

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        stopMediaTracks();
        setIsListening(false);
        setErrorMsg('Microphone recording failed. Please check your mic and try again.');
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];
        stopMediaTracks();
        setIsListening(false);
        transcribeAndSend(blob, mime);
      };

      recorder.start();
      setIsListening(true);
    } catch (err) {
      stopMediaTracks();
      setIsListening(false);
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(
          'Microphone access denied. Please allow microphone permission in your browser site settings and tap Voice again.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No microphone found on your device.');
      } else {
        // Last-resort fallback to browser Web Speech API
        startSpeechRecognitionFallback();
      }
    }
  };

  const handlePhotoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const parts = dataUrl.split(',');
      if (parts.length !== 2) return;
      const mimeMatch = parts[0].match(/data:(.*?);base64/);
      const mimeType = mimeMatch ? mimeMatch[1] : file.type || 'image/jpeg';
      sendMessage(`Identify this motorcycle and compare it to the ${selectedBike.name}.`, {
        dataUrl,
        base64: parts[1],
        mimeType,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleReadAloud = () => {
    if (!ttsSupported) return;
    if (isSpeaking || window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const latestBot = [...messages].reverse().find((m) => m.role === 'bot');
    if (!latestBot) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(latestBot.text);
    utter.rate = 1.02;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleReset = () => {
    if (ttsSupported) window.speechSynthesis.cancel();
    setIsSpeaking(false);
    setErrorMsg(null);
    setMessages([
      {
        id: `reset-${Date.now()}`,
        role: 'bot',
        text: `Stage focused on the ${selectedBike.name} (${selectedBike.priceFormatted}). Ask me anything about our 5 brands, pricing, rivals, or track readiness.`,
      },
    ]);
  };

  return (
    <section
      aria-label="BIKE AI Showroom Concierge"
      className="flex flex-col h-[500px] lg:h-[600px] rounded-2xl border border-zinc-800 bg-[#0b0d12]/95 backdrop-blur-md overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-800/90 bg-[#0f1218]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#39FF14]/15 border border-[#39FF14]/40 text-[#39FF14]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-white leading-none">
              BIKE AI
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Concierge · Stage: {selectedBike.shortName}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          title="Reset conversation"
          aria-label="Reset BIKE AI conversation"
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-[#39FF14]/50 hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Chat
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3" role="log" aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#39FF14] text-black font-medium'
                  : 'bg-[#131720] text-zinc-200 border border-zinc-800'
              }`}
            >
              {m.photoUrl && (
                <img
                  src={m.photoUrl}
                  alt="Uploaded motorcycle"
                  className="mb-2 max-h-36 rounded-lg object-cover border border-black/20"
                />
              )}
              <p className="whitespace-pre-wrap">
                {m.text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                  part.startsWith('**') && part.endsWith('**') ? (
                    <strong
                      key={idx}
                      className={m.role === 'user' ? 'font-bold' : 'font-semibold text-white'}
                    >
                      {part.slice(2, -2)}
                    </strong>
                  ) : (
                    part
                  )
                )}
              </p>
            </div>
          </div>
        ))}

        {isTranscribing && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-xl bg-[#131720] border border-[#39FF14]/40 px-3.5 py-2.5 text-xs text-[#39FF14]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Transcribing your voice question…</span>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-xl bg-[#131720] border border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#39FF14]" />
              <span>BIKE AI is analyzing specs…</span>
            </div>
          </div>
        )}

        {isListening && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-xl bg-red-950/60 border border-red-500/50 px-3.5 py-2 text-xs text-red-200">
              <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
              <span>Listening… speak now, then tap Stop to ask.</span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Questions */}
      <div className="px-3.5 pt-2.5 pb-2 border-t border-zinc-800/80 bg-[#0d1016]">
        <div className="flex gap-1.5 overflow-x-auto pb-1.5 no-scrollbar">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={isLoading || isTranscribing}
              onClick={() => sendMessage(q)}
              className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-[#39FF14]/60 hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Media Bar */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pb-2">
          {selectedBike.has3d && (
            <button
              type="button"
              onClick={onToggleSoundDemo}
              aria-pressed={engineRunning}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                engineRunning
                  ? 'border-[#39FF14] bg-[#39FF14]/15 text-[#39FF14]'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
              }`}
            >
              <AudioLines className="h-3 w-3" />
              {engineRunning ? 'Stop Exhaust' : 'Exhaust'}
            </button>
          )}

          <button
            type="button"
            onClick={handleVoice}
            disabled={isTranscribing || isLoading}
            aria-pressed={isListening}
            title={isListening ? 'Stop recording and send question' : 'Speak your question'}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              isListening
                ? 'border-red-500 bg-red-600 text-white'
                : isTranscribing
                ? 'border-[#39FF14]/60 bg-[#39FF14]/15 text-[#39FF14]'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-[#39FF14]/60 hover:text-[#39FF14]'
            }`}
          >
            {isListening ? (
              <>
                <Square className="h-2.5 w-2.5 fill-current" />
                Stop
              </>
            ) : isTranscribing ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Transcribing
              </>
            ) : (
              <>
                <Mic className="h-3 w-3" />
                Voice
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="h-3 w-3" />
            Photo Check
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Upload motorcycle photo for BIKE AI comparison"
            onChange={(e) => {
              handlePhotoUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {ttsSupported && (
            <button
              type="button"
              onClick={handleReadAloud}
              aria-pressed={isSpeaking}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                isSpeaking
                  ? 'border-[#39FF14] bg-[#39FF14]/15 text-[#39FF14]'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
              }`}
            >
              <Volume2 className="h-3 w-3" />
              {isSpeaking ? 'Stop Reading' : 'Read Aloud'}
            </button>
          )}
        </div>

        {/* Form Input */}
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask BIKE AI about brands, budget, or comparisons…"
            aria-label="Ask BIKE AI a question"
            className="flex-1 rounded-xl border border-zinc-800 bg-[#07090d] px-3.5 py-2.5 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#39FF14] focus:outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={isLoading || isTranscribing || !input.trim()}
            aria-label="Send message to BIKE AI"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#39FF14] px-4 text-xs font-semibold text-black hover:bg-[#4dff2b] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </form>
      </div>
    </section>
  );
}
