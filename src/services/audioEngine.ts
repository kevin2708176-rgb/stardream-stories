import { Platform } from 'react-native';
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import * as Speech from 'expo-speech';
import { BgmTrackId, TtsProvider, VoicePreset } from '../types/story';

let audioModeReady = false;
let bgmSound: Audio.Sound | null = null;
let voiceSound: Audio.Sound | null = null;

const GEMINI_TTS_FALLBACKS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
];
const rateLimitedTtsModels = new Set<string>();

/**
 * Configures iOS/iPadOS & Android background audio session so playback
 * continues seamlessly even when the iPad screen turns off or locks.
 */
export async function ensureBackgroundAudioMode(): Promise<void> {
  if (audioModeReady) return;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
    });
    audioModeReady = true;
  } catch {
    // Web or simulator fallback
  }
}

function simpleHash(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = (h * 33) ^ input.charCodeAt(i);
  }
  return (h >>> 0).toString(16);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = Math.floor((clean.length * 3) / 4) - padding;
  const out = new Uint8Array(outLen);
  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = chars.indexOf(clean[i]);
    const c2 = chars.indexOf(clean[i + 1]);
    const c3 = chars.indexOf(clean[i + 2]);
    const c4 = chars.indexOf(clean[i + 3]);
    const triplet = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    if (outIdx < outLen) out[outIdx++] = (triplet >> 16) & 255;
    if (outIdx < outLen) out[outIdx++] = (triplet >> 8) & 255;
    if (outIdx < outLen) out[outIdx++] = triplet & 255;
  }
  return out;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b1 << 16) | (b2 << 8) | b3;
    result += chars[(triplet >> 18) & 63];
    result += chars[(triplet >> 12) & 63];
    result += i + 1 < bytes.length ? chars[(triplet >> 6) & 63] : '=';
    result += i + 2 < bytes.length ? chars[triplet & 63] : '=';
  }
  return result;
}

function buildWavFromPcmBytes(pcmBytes: Uint8Array, sampleRate: number): ArrayBuffer {
  const dataSize = pcmBytes.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  new Uint8Array(buffer, 44).set(pcmBytes);
  return buffer;
}

/**
 * Generates soft, looping offline bedtime BGM WAV files locally on disk
 * (zero external server needed, works offline & when iPad screen is locked).
 */
async function getOrCreateBgmUri(track: BgmTrackId): Promise<string | null> {
  if (track === 'none') return null;
  if (Platform.OS === 'web') return null;

  const dir = `${FileSystem.documentDirectory}stardream_bgm/`;
  const fileUri = `${dir}${track}_v1.wav`;
  const info = await FileSystem.getInfoAsync(fileUri);
  if (info.exists) return fileUri;

  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });

  const sampleRate = 16000;
  const durationSec = 8;
  const numSamples = sampleRate * durationSec;
  const pcm = new Int16Array(numSamples);

  if (track === 'musicbox') {
    const notes = [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 880.0, 783.99];
    const stepSamples = sampleRate;
    for (let i = 0; i < numSamples; i++) {
      const noteIdx = Math.floor(i / stepSamples) % notes.length;
      const localT = (i % stepSamples) / sampleRate;
      const freq = notes[noteIdx];
      const env = Math.exp(-localT * 3.2) * Math.min(1, localT * 45);
      const sample = Math.sin(2 * Math.PI * freq * localT) * 0.22 * env;
      pcm[i] = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    }
  } else {
    let last = 0;
    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      let mod = 0.28;
      if (track === 'ocean') {
        mod = 0.16 + 0.14 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.125 * t));
      } else if (track === 'forest') {
        mod = 0.12 + 0.08 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.25 * t));
      }
      const sample = last * 2.4 * mod;
      pcm[i] = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    }
  }

  const wavBuffer = buildWavFromPcmBytes(new Uint8Array(pcm.buffer), sampleRate);
  await FileSystem.writeAsStringAsync(fileUri, arrayBufferToBase64(wavBuffer), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return fileUri;
}

export async function startBgmTrack(track: BgmTrackId, volume: number): Promise<void> {
  await stopBgmTrack();
  if (track === 'none') return;
  await ensureBackgroundAudioMode();
  const uri = await getOrCreateBgmUri(track);
  if (!uri) return;
  const { sound } = await Audio.Sound.createAsync(
    { uri },
    { shouldPlay: true, isLooping: true, volume: Math.max(0, Math.min(1, volume)) }
  );
  bgmSound = sound;
}

export async function setBgmVolume(volume: number): Promise<void> {
  if (bgmSound) {
    try {
      await bgmSound.setVolumeAsync(Math.max(0, Math.min(1, volume)));
    } catch {}
  }
}

export async function stopBgmTrack(): Promise<void> {
  if (bgmSound) {
    try {
      await bgmSound.stopAsync();
      await bgmSound.unloadAsync();
    } catch {}
    bgmSound = null;
  }
}

/**
 * Optional Gemini Native TTS: synthesizes entire story in ONE single request
 * (pure story text only, zero extra prompts) and caches the WAV permanently on iPad disk.
 */
async function synthesizeGeminiStoryToCache(params: {
  text: string;
  voice: VoicePreset;
  apiKey: string;
  preferredModel: string;
}): Promise<{ uri: string; modelUsed: string }> {
  const { text, voice, apiKey, preferredModel } = params;
  const cacheKey = simpleHash(`gemini|${voice.geminiVoice}|${text}`);

  if (Platform.OS !== 'web') {
    const dir = `${FileSystem.documentDirectory}stardream_tts_cache/`;
    const fileUri = `${dir}${cacheKey}.wav`;
    const info = await FileSystem.getInfoAsync(fileUri);
    if (info.exists) return { uri: fileUri, modelUsed: '本地已缓存' };
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }

  const allCandidates = Array.from(new Set([preferredModel, ...GEMINI_TTS_FALLBACKS].filter(Boolean)));
  const tryList = allCandidates.filter((m) => !rateLimitedTtsModels.has(m));
  const modelsToTry = tryList.length > 0 ? tryList : allCandidates;

  let data: {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
    }>;
  } | null = null;
  let usedModel = preferredModel;
  let lastErr: Error | null = null;

  for (const modelId of modelsToTry) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelId
      )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: text.trim() }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voice.geminiVoice },
              },
            },
          },
        }),
      }
    );

    if (res.ok) {
      data = await res.json();
      usedModel = modelId;
      break;
    }

    const errData = await res.json().catch(() => ({}));
    const errMsg = errData?.error?.message || `HTTP ${res.status}`;
    lastErr = new Error(errMsg);
    if (res.status === 429 || /quota|rate.?limit|exceeded/i.test(errMsg)) {
      rateLimitedTtsModels.add(modelId);
      continue;
    }
    if (res.status === 404 || res.status === 400 || /no longer available|not found/i.test(errMsg)) {
      continue;
    }
    throw lastErr;
  }

  if (!data) {
    throw lastErr || new Error('Gemini TTS 免费额度已用完');
  }

  const parts = data.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((p) => p.inlineData?.data);
  if (!audioPart?.inlineData?.data) {
    throw new Error('Gemini 未返回音频数据');
  }

  const mime = audioPart.inlineData.mimeType || '';
  const rateMatch = mime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const pcmBytes = base64ToUint8Array(audioPart.inlineData.data);
  const wavBuf = buildWavFromPcmBytes(pcmBytes, sampleRate);

  if (Platform.OS === 'web') {
    const blob = new Blob([wavBuf], { type: 'audio/wav' });
    return { uri: URL.createObjectURL(blob), modelUsed: usedModel };
  }

  const dir = `${FileSystem.documentDirectory}stardream_tts_cache/`;
  const fileUri = `${dir}${cacheKey}.wav`;
  await FileSystem.writeAsStringAsync(fileUri, arrayBufferToBase64(wavBuf), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { uri: fileUri, modelUsed: usedModel };
}

export async function stopVoicePlayback(): Promise<void> {
  Speech.stop();
  if (voiceSound) {
    try {
      await voiceSound.stopAsync();
      await voiceSound.unloadAsync();
    } catch {}
    voiceSound = null;
  }
}

export async function setVoiceVolume(volume: number): Promise<void> {
  if (voiceSound) {
    try {
      await voiceSound.setVolumeAsync(Math.max(0, Math.min(1, volume)));
    } catch {}
  }
}

export interface PlayStoryCallbacks {
  onParagraphChange: (index: number) => void;
  onFinish: () => void;
  onStatus: (text: string) => void;
  onNotice: (msg: string | null) => void;
}

export async function playStoryNarration(params: {
  paragraphs: string[];
  startIndex: number;
  provider: TtsProvider;
  voice: VoicePreset;
  pitch: number;
  rate: number;
  geminiApiKey: string;
  geminiTtsModel: string;
  callbacks: PlayStoryCallbacks;
}): Promise<void> {
  const {
    paragraphs,
    startIndex,
    provider,
    voice,
    pitch,
    rate,
    geminiApiKey,
    geminiTtsModel,
    callbacks,
  } = params;
  await ensureBackgroundAudioMode();
  await stopVoicePlayback();

  const fullText = paragraphs.join('\n');

  // Optional Gemini Native TTS with persistent local cache
  if (provider === 'gemini' && geminiApiKey.trim()) {
    callbacks.onNotice(null);
    callbacks.onStatus('正在合成 Gemini 真人语音（整篇仅耗1次并永久缓存本地）...');
    try {
      const { uri, modelUsed } = await synthesizeGeminiStoryToCache({
        text: fullText,
        voice,
        apiKey: geminiApiKey,
        preferredModel: geminiTtsModel,
      });

      const lengths = paragraphs.map((p) => Math.max(1, p.length));
      const totalChars = lengths.reduce((a, b) => a + b, 0);
      let acc = 0;
      const bounds = lengths.map((len) => {
        const start = acc / totalChars;
        acc += len;
        return { start, end: acc / totalChars };
      });

      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true, volume: 1.0, rate, shouldCorrectPitch: true },
        (status) => {
          if (!status.isLoaded) return;
          if (status.didJustFinish) {
            callbacks.onFinish();
            return;
          }
          if (status.durationMillis && status.durationMillis > 0) {
            const ratio = status.positionMillis / status.durationMillis;
            const idx = bounds.findIndex((b) => ratio >= b.start && ratio <= b.end);
            if (idx !== -1) callbacks.onParagraphChange(idx);
          }
        }
      );
      voiceSound = sound;
      if (startIndex > 0) {
        const st = await sound.getStatusAsync();
        if (st.isLoaded && st.durationMillis) {
          const target = bounds[Math.min(startIndex, bounds.length - 1)];
          if (target) await sound.setPositionAsync(Math.floor(target.start * st.durationMillis));
        }
      }
      callbacks.onStatus(`正在轻声朗读（${voice.name} · ${modelUsed}）`);
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      callbacks.onNotice(`Gemini TTS 暂不可用（${msg}），已自动切换为本机增强离线语音。`);
    }
  } else {
    callbacks.onNotice(null);
  }

  // Default: Native iPad/iPhone Enhanced Offline Speech (AVSpeechSynthesizer / Siri / Enhanced Chinese)
  let currentIdx = Math.max(0, startIndex);
  let cancelled = false;

  let preferredVoiceId: string | undefined;
  let detectedVoiceLabel = '本机离线语音';
  try {
    const available = await Speech.getAvailableVoicesAsync();
    const zh = available.filter((v) => (v.language || '').toLowerCase().startsWith('zh'));
    const enhanced =
      zh.find((v) =>
        /Enhanced|Premium|Siri|Natural/i.test(`${v.name} ${v.identifier}`) &&
        voice.preferredSystemHints.some((h) => `${v.name} ${v.identifier}`.toLowerCase().includes(h.toLowerCase()))
      ) ||
      zh.find((v) => /Enhanced|Premium|Siri|Natural/i.test(`${v.name} ${v.identifier}`)) ||
      zh.find((v) =>
        voice.preferredSystemHints.some((h) => `${v.name} ${v.identifier}`.toLowerCase().includes(h.toLowerCase()))
      ) ||
      zh[0];
    if (enhanced) {
      preferredVoiceId = enhanced.identifier;
      detectedVoiceLabel = enhanced.name || '本机增强语音';
    }
  } catch {}

  const speakNext = () => {
    if (cancelled) return;
    if (currentIdx >= paragraphs.length) {
      callbacks.onFinish();
      return;
    }
    callbacks.onParagraphChange(currentIdx);
    callbacks.onStatus(`正在朗读（${voice.name} · ${detectedVoiceLabel}）`);

    Speech.speak(paragraphs[currentIdx], {
      language: 'zh-CN',
      voice: preferredVoiceId,
      pitch,
      rate,
      onDone: () => {
        if (cancelled) return;
        currentIdx += 1;
        speakNext();
      },
      onStopped: () => {
        cancelled = true;
      },
      onError: () => {
        if (cancelled) return;
        currentIdx += 1;
        speakNext();
      },
    });
  };

  speakNext();
}
