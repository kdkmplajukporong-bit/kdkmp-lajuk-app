const PREVIEW_WELCOME_SPOKEN_KEY = 'kdkmp_preview_welcome_spoken';
const PREVIEW_VOICE_MUTED_KEY = 'kdkmp_preview_voice_muted';
const PREVIEW_VOICE_URI_KEY = 'kdkmp_preview_voice_uri';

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

export function buildPreviewWelcomeText(rawName: string): string {
  const cleanName = formatPreviewVisitorName(rawName);
  if (!cleanName) return '';
  return `Selamat datang, ${cleanName}. Ini mode pratinjau Ka De Ka Em Pe Glagaharum.`;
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

export function clearPreviewWelcomeSpoken(): void {
  try {
    sessionStorage.removeItem(PREVIEW_WELCOME_SPOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function cancelPreviewSpeech(): void {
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

function normalizeLang(lang?: string): string {
  return (lang || '').toLowerCase().replace('_', '-').trim();
}

export function rankIndonesianVoice(voice: SpeechSynthesisVoice): number {
  const lang = normalizeLang(voice.lang);
  const name = (voice.name || '').toLowerCase();

  // Never pick English voices to read Indonesian sentences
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

/**
 * Langsung memanggil window.speechSynthesis secara sinkron
 * agar diizinkan oleh browser HP / Chrome saat dipanggil dari onClick.
 */
export function bicara(nama: string, preferredVoiceUri?: string): boolean {
  const cleanName = formatPreviewVisitorName(nama);
  if (!cleanName || !isSpeechSupported()) return false;

  const kalimat = `Selamat datang, ${cleanName}. Ini mode pratinjau Ka De Ka Em Pe Glagaharum.`;

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const ucapan = new window.SpeechSynthesisUtterance(kalimat);
    ucapan.lang = 'id-ID';
    ucapan.rate = 0.92;
    ucapan.pitch = 1.05;
    ucapan.volume = 1;

    const allVoices = synth.getVoices() || [];
    const suaraId = resolveSelectedIndonesianVoice(preferredVoiceUri);

    // Jika daftar suara sudah termuat dan TIDAK ada suara Indonesia sama sekali,
    // jangan pakai suara Inggris untuk membaca kalimat Indonesia.
    if (allVoices.length > 0 && !suaraId) {
      return false;
    }

    if (suaraId) {
      ucapan.voice = suaraId;
      ucapan.lang = suaraId.lang || 'id-ID';
    }

    synth.speak(ucapan);
    return true;
  } catch {
    return false;
  }
}
