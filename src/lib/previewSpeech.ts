const PREVIEW_WELCOME_SPOKEN_KEY = 'kdkmp_preview_welcome_spoken';
const PREVIEW_VOICE_MUTED_KEY = 'kdkmp_preview_voice_muted';

export const WELCOME_AUDIO_URL =
  'https://raw.githubusercontent.com/kdkmplajukporong-bit/kdkmp-lajuk-app/main/public/VID-20261222-WA0000.mp4';

let activeAudio: HTMLAudioElement | null = null;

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
  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    }
  } catch {
    // Ignore audio stop errors
  }
}

export function resetPreviewSpeechSession(): void {
  cancelPreviewSpeech();
  try {
    sessionStorage.removeItem(PREVIEW_WELCOME_SPOKEN_KEY);
    sessionStorage.removeItem(PREVIEW_VOICE_MUTED_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Memutar audio sambutan dari GitHub menggunakan HTMLAudioElement.
 * Jika audio sebelumnya masih diputar, dihentikan lalu diputar ulang dari awal.
 * Jika gagal diputar, gagal secara diam-diam agar aplikasi tetap berjalan normal.
 */
export function putarSuaraSambutan(): void {
 return; if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } else {
      activeAudio = new Audio(WELCOME_AUDIO_URL);
      activeAudio.preload = 'auto';
    }
    activeAudio.volume = 1;
    const playPromise = activeAudio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore playback failures silently so preview keeps working
      });
    }
  } catch {
    // Ignore audio errors silently
  }
}

export function bicara(_nama?: string): boolean {
  putarSuaraSambutan();
  return true;
}
