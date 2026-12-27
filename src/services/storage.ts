import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { AppSettings } from '../types/story';

const SETTINGS_KEY = 'stardream_app_settings_v2';

const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiTextModel: 'gemini-3.5-flash-lite',
  geminiTtsModel: 'gemini-3.8-flash-lite-tts',
  ttsProvider: 'system',
};

export async function loadSettings(): Promise<AppSettings> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
    } else {
      raw = await SecureStore.getItemAsync(SETTINGS_KEY);
    }
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const payload = JSON.stringify(settings);
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SETTINGS_KEY, payload);
      }
    } else {
      await SecureStore.setItemAsync(SETTINGS_KEY, payload);
    }
  } catch {
    // Ignore storage errors gracefully
  }
}
