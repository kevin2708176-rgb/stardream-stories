export type AgeGroup = '0-3' | '3-6' | '6-10' | '10+';

export type StoryCategory = 'fairy' | 'bio' | 'ai';

export type TtsProvider = 'system' | 'gemini';

export type BgmTrackId = 'musicbox' | 'rain' | 'ocean' | 'forest' | 'none';

export interface StoryItem {
  id: string;
  title: string;
  subtitle: string;
  category: StoryCategory;
  emoji: string;
  accentColor: string;
  durationLabel: string;
  byAge?: Record<AgeGroup, string[]>;
  customParagraphs?: string[];
}

export interface VoicePreset {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  preferredSystemHints: string[];
  geminiVoice: string;
  defaultPitch: number;
  defaultRate: number;
}

export interface AppSettings {
  geminiApiKey: string;
  geminiTextModel: string;
  geminiTtsModel: string;
  ttsProvider: TtsProvider;
}
