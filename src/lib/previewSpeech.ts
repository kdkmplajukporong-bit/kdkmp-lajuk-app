const PREVIEW_WELCOME_SPOKEN_KEY = 'kdkmp_preview_welcome_spoken';
const PREVIEW_VOICE_MUTED_KEY = 'kdkmp_preview_voice_muted';
const PREVIEW_VOICE_URI_KEY = 'kdkmp_preview_voice_uri';

// Natural breathing pauses between the 3 welcome sentences (ms)
const CHUNK_PAUSES_MS = [380, 420];

let activePlaybackId = 0;
let activePauseTimer: number | null = null;
let activeVoicesListener: (() => void) | null = null;
let activeVoicesTimer: number | null = null;

export interface PreviewVoiceOption {
  uri: string;
  name: string;
  lang: string;
  rank: number;
}

export function formatPreviewVisitorName(raw: string): string {
  const collapsed = (raw || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!collapsed) return '';
  return collapsed
    .split(' ')
    .map((word) => {
      if (!word) return '';
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function buildPreviewWelcomeChunks(rawName: string): string[] {
  const cleanName = formatPreviewVisitorName(rawName);
  if (!cleanName) return [];
  return [
    `Selamat datang, ${cleanName}.`,
    'Ini mode pratinjau Ka De Ka Em Pe, Glagaharum.',
    'Silakan melihat-lihat, data tidak bisa diubah di mode ini.',
  ];
}

export function buildPreviewWelcomeText(rawName: string): string {
  const cleanName = formatPreviewVisitorName(rawName);
  if (!cleanName) return '';
  return `Selamat datang, ${cleanName}. Ini mode pratinjau KDKMP Glagaharum. Silakan melihat-lihat, data tidak bisa diubah di mode ini.`;
}

export function isSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'speechSynthesis' in window &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function isPreviewVoiceMuted(): boolean {
  try {
    return sessionStorage.getItem(PREVIEW_VOICE_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPreviewVoiceMuted(muted: boolean): void {
  try {
    if (muted) {
      sessionStorage.setItem(PREVIEW_VOICE_MUTED_KEY, '1');
    } else {
      sessionStorage.removeItem(PREVIEW_VOICE_MUTED_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getSelectedPreviewVoiceUri(): string {
  try {
    return (sessionStorage.getItem(PREVIEW_VOICE_URI_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setSelectedPreviewVoiceUri(uri: string): void {
  try {
    const clean = (uri || '').trim();
    if (clean) {
      sessionStorage.setItem(PREVIEW_VOICE_URI_KEY, clean);
    } else {
      sessionStorage.removeItem(PREVIEW_VOICE_URI_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasPreviewWelcomeSpoken(): boolean {
  try {
    return sessionStorage.getItem(PREVIEW_WELCOME_SPOKEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPreviewWelcomeSpoken(): void {
  try {
    sessionStorage.setItem(PREVIEW_WELCOME_SPOKEN_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

function clearPendingTimers(): void {
  if (activePauseTimer !== null) {
    window.clearTimeout(activePauseTimer);
    activePauseTimer = null;
  }
  if (activeVoicesTimer !== null) {
    window.clearTimeout(activeVoicesTimer);
    activeVoicesTimer = null;
  }
  if (activeVoicesListener && isSpeechSupported()) {
    try {
      window.speechSynthesis.removeEventListener('voiceschanged', activeVoicesListener);
    } catch {
      // Ignore listener removal errors
    }
    activeVoicesListener = null;
  }
}

export function cancelPreviewSpeech(): void {
  activePlaybackId += 1;
  clearPendingTimers();
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis errors
  }
}

export function resetPreviewSpeechSession(): void {
  cancelPreviewSpeech();
  try {
    sessionStorage.removeItem(PREVIEW_WELCOME_SPOKEN_KEY);
    sessionStorage.removeItem(PREVIEW_VOICE_MUTED_KEY);
    sessionStorage.removeItem(PREVIEW_VOICE_URI_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function primePreviewSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.getVoices();
  } catch {
    // Ignore speech synthesis errors
  }
}

function normalizeLang(lang?: string): string {
  return (lang || '').toLowerCase().replace('_', '-').trim();
}

export function rankIndonesianVoice(voice: SpeechSynthesisVoice): number {
  const lang = normalizeLang(voice.lang);
  const name = (voice.name || '').toLowerCase();

  // Never allow English voices to read Indonesian sentences
  if (lang.startsWith('en') && !name.includes('indonesia')) {
    return -1;
  }

  const isExactIdId = lang === 'id-id';
  const isIdPrefix = lang === 'id' || lang.startsWith('id-');
  const isIdByName =
    name.includes('indonesia') || name.includes('gadis') || name.includes('damayanti');

  if (!isExactIdId && !isIdPrefix && !isIdByName) {
    return -1;
  }

  // Priority 1: Google Bahasa Indonesia
  if (name.includes('google')) {
    return isExactIdId ? 310 : 300;
  }

  // Priority 2: Microsoft Gadis / Indonesian female voices
  const isFemaleHint =
    name.includes('gadis') ||
    name.includes('female') ||
    name.includes('perempuan') ||
    name.includes('damayanti') ||
    name.includes('siti') ||
    name.includes('putri') ||
    name.includes('ayu') ||
    name.includes('rani');

  if (name.includes('gadis')) {
    return 260;
  }
  if (name.includes('microsoft') && isFemaleHint) {
    return 240;
  }
  if (isFemaleHint) {
    return name.includes('natural') ? 225 : 210;
  }

  // Priority 3: Other id-ID voices
  if (name.includes('microsoft') && isExactIdId) {
    return 170;
  }
  if (isExactIdId) {
    return name.includes('natural') ? 150 : 120;
  }
  return 80;
}

export function getIndonesianVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    const ranked = voices
      .map((voice) => ({ voice, rank: rankIndonesianVoice(voice) }))
      .filter((entry) => entry.rank > 0)
      .sort((a, b) => {
        if (b.rank !== a.rank) return b.rank - a.rank;
        return (a.voice.name || '').localeCompare(b.voice.name || '');
      });

    const seen = new Set<string>();
    const unique: SpeechSynthesisVoice[] = [];
    for (const item of ranked) {
      const key = item.voice.voiceURI || item.voice.name;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(item.voice);
    }
    return unique;
  } catch {
    return [];
  }
}

export function getIndonesianVoiceOptions(): PreviewVoiceOption[] {
  return getIndonesianVoices().map((voice) => ({
    uri: voice.voiceURI || voice.name,
    name: voice.name,
    lang: voice.lang,
    rank: rankIndonesianVoice(voice),
  }));
}

export function resolveSelectedIndonesianVoice(
  preferredUri?: string
): SpeechSynthesisVoice | null {
  const idVoices = getIndonesianVoices();
  if (idVoices.length === 0) return null;

  const target = (preferredUri || getSelectedPreviewVoiceUri()).trim();
  if (target) {
    const match = idVoices.find(
      (v) => v.voiceURI === target || v.name === target
    );
    if (match) return match;
  }
  return idVoices[0];
}

export function speakPreviewWelcome(
  rawName: string,
  preferredVoiceUri?: string
): boolean {
  const chunks = buildPreviewWelcomeChunks(rawName);
  if (chunks.length === 0 || !isSpeechSupported()) return false;

  cancelPreviewSpeech();
  const playbackId = activePlaybackId;
  const synth = window.speechSynthesis;

  const speakChunks = () => {
    if (playbackId !== activePlaybackId) return;

    const allVoices = (() => {
      try {
        return synth.getVoices() || [];
      } catch {
        return [];
      }
    })();

    const selectedVoice = resolveSelectedIndonesianVoice(preferredVoiceUri);

    // If the browser already exposes its voice list and has NO Indonesian voice at all,
    // skip speaking rather than letting an English voice butcher Indonesian text.
    if (allVoices.length > 0 && !selectedVoice) {
      return;
    }

    const speakAt = (index: number) => {
      if (playbackId !== activePlaybackId || index >= chunks.length) return;
      try {
        const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
        utterance.lang = 'id-ID';
        utterance.rate = 0.92;
        utterance.pitch = 1.05;
        utterance.volume = 1;

        if (selectedVoice) {
          utterance.voice = selectedVoice;
          utterance.lang = selectedVoice.lang || 'id-ID';
        }

        const scheduleNext = () => {
          if (playbackId !== activePlaybackId) return;
          const nextIdx = index + 1;
          if (nextIdx >= chunks.length) return;
          const delayMs = CHUNK_PAUSES_MS[index] ?? 380;
          activePauseTimer = window.setTimeout(() => {
            activePauseTimer = null;
            speakAt(nextIdx);
          }, delayMs);
        };

        utterance.onend = scheduleNext;
        utterance.onerror = () => {
          if (playbackId === activePlaybackId) {
            clearPendingTimers();
          }
        };

        synth.speak(utterance);
      } catch {
        clearPendingTimers();
      }
    };

    try {
      synth.cancel();
    } catch {
      // Ignore cancel errors
    }
    speakAt(0);
  };

  try {
    const initialVoices = synth.getVoices() || [];
    if (initialVoices.length > 0) {
      speakChunks();
      return true;
    }

    // Some browsers load voice lists asynchronously on first call
    let started = false;
    const finish = () => {
      if (started || playbackId !== activePlaybackId) return;
      started = true;
      clearPendingTimers();
      speakChunks();
    };
    activeVoicesListener = finish;
    synth.addEventListener('voiceschanged', finish);
    activeVoicesTimer = window.setTimeout(finish, 350);
    return true;
  } catch {
    return false;
  }
}
