import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Slider from '@react-native-community/slider';
import { AGE_GROUPS, BGM_OPTIONS, BUILTIN_STORIES, VOICE_PRESETS } from './src/data/stories';
import {
  AgeGroup,
  AppSettings,
  BgmTrackId,
  StoryCategory,
  StoryItem,
} from './src/types/story';
import { loadSettings, saveSettings } from './src/services/storage';
import { generateBedtimeStory } from './src/services/geminiService';
import {
  ensureBackgroundAudioMode,
  playStoryNarration,
  setBgmVolume,
  setVoiceVolume,
  startBgmTrack,
  stopBgmTrack,
  stopVoicePlayback,
} from './src/services/audioEngine';
import { SettingsModal } from './src/components/SettingsModal';

const AI_HEROES = ['会发光的小蓝鲸', '戴宇航帽的小橘猫', '爱收集星光的小恐龙', '住在云朵里的小熊'];
const AI_THEMES = ['不怕黑夜，安心入睡', '学会勇敢与好奇', '友谊与分享', '宇宙与星辰的秘密'];
const TIMER_OPTIONS = [
  { label: '不定时', minutes: 0 },
  { label: '10分', minutes: 10 },
  { label: '15分', minutes: 15 },
  { label: '30分', minutes: 30 },
  { label: '播完本集', minutes: -1 },
];

export default function App() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  const [settings, setSettings] = useState<AppSettings>({
    geminiApiKey: '',
    geminiTextModel: 'gemini-3.5-flash-lite',
    geminiTtsModel: 'gemini-3.8-flash-lite-tts',
    ttsProvider: 'system',
  });
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [ageGroup, setAgeGroup] = useState<AgeGroup>('3-6');
  const [category, setCategory] = useState<StoryCategory>('fairy');
  const [currentStory, setCurrentStory] = useState<StoryItem>(BUILTIN_STORIES[0]);
  const [paragraphIdx, setParagraphIdx] = useState(0);

  // Voice & BGM controls
  const [voiceId, setVoiceId] = useState('mom');
  const [pitch, setPitch] = useState(1.0);
  const [rate, setRate] = useState(0.92);
  const [bgmTrack, setBgmTrack] = useState<BgmTrackId>('musicbox');
  const [bgmVol, setBgmVol] = useState(0.32);

  // Playback & sleep timer state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playStatus, setPlayStatus] = useState('准备就绪 · 支持 iPad 息屏播放');
  const [notice, setNotice] = useState<string | null>(null);
  const [timerMode, setTimerMode] = useState<number>(0);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Gemini AI Creator form
  const [childName, setChildName] = useState('乐乐');
  const [selectedHero, setSelectedHero] = useState(AI_HEROES[0]);
  const [selectedTheme, setSelectedTheme] = useState(AI_THEMES[0]);
  const [wish, setWish] = useState('在月亮上找到一颗会唱摇篮曲的星星');
  const [generating, setGenerating] = useState(false);

  const currentVoice = useMemo(
    () => VOICE_PRESETS.find((v) => v.id === voiceId) || VOICE_PRESETS[0],
    [voiceId]
  );

  const paragraphs = useMemo(() => {
    if (currentStory.customParagraphs) return currentStory.customParagraphs;
    return currentStory.byAge?.[ageGroup] || currentStory.byAge?.['3-6'] || [];
  }, [currentStory, ageGroup]);

  const filteredStories = useMemo(
    () => BUILTIN_STORIES.filter((s) => s.category === category),
    [category]
  );

  useEffect(() => {
    ensureBackgroundAudioMode();
    loadSettings().then(setSettings);
    return () => {
      stopVoicePlayback();
      stopBgmTrack();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const stopAll = async (statusText = '已暂停') => {
    setIsPlaying(false);
    setPlayStatus(statusText);
    await stopVoicePlayback();
    await stopBgmTrack();
  };

  const startNarration = async (storyToPlay = currentStory, startIdx = paragraphIdx) => {
    const lines = storyToPlay.customParagraphs
      ? storyToPlay.customParagraphs
      : storyToPlay.byAge?.[ageGroup] || storyToPlay.byAge?.['3-6'] || [];
    if (lines.length === 0) return;

    setIsPlaying(true);
    await startBgmTrack(bgmTrack, bgmVol);
    await playStoryNarration({
      paragraphs: lines,
      startIndex: startIdx,
      provider: settings.ttsProvider,
      voice: currentVoice,
      pitch,
      rate,
      geminiApiKey: settings.geminiApiKey,
      geminiTtsModel: settings.geminiTtsModel,
      callbacks: {
        onParagraphChange: (idx) => setParagraphIdx(idx),
        onStatus: (text) => setPlayStatus(text),
        onNotice: (msg) => setNotice(msg),
        onFinish: () => {
          setParagraphIdx(0);
          stopAll(timerMode === -1 ? '已播完本集 · 晚安 🌙' : '故事讲完啦 · 晚安 🌙');
        },
      },
    });
  };

  const handleTogglePlay = async () => {
    if (isPlaying) {
      await stopAll('已暂停');
    } else {
      await startNarration(currentStory, paragraphIdx);
    }
  };

  const handleSelectStory = async (story: StoryItem) => {
    setCurrentStory(story);
    setParagraphIdx(0);
    if (isPlaying) {
      await startNarration(story, 0);
    }
  };

  const handleSelectVoice = async (id: string) => {
    const found = VOICE_PRESETS.find((v) => v.id === id);
    if (!found) return;
    setVoiceId(id);
    setPitch(found.defaultPitch);
    setRate(found.defaultRate);
  };

  const handleSelectBgm = async (track: BgmTrackId) => {
    setBgmTrack(track);
    if (isPlaying) {
      await startBgmTrack(track, bgmVol);
    }
  };

  const handleBgmVolChange = async (val: number) => {
    setBgmVol(val);
    await setBgmVolume(val);
  };

  const handleSleepTimer = (minutes: number) => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setTimerMode(minutes);

    if (minutes <= 0) {
      setTimerRemainingSec(0);
      return;
    }

    let remaining = Math.round(minutes * 60);
    setTimerRemainingSec(remaining);
    timerRef.current = setInterval(() => {
      remaining -= 1;
      setTimerRemainingSec(remaining);
      if (remaining <= 5 && remaining > 0) {
        const ratio = remaining / 5;
        setBgmVolume(bgmVol * ratio);
        setVoiceVolume(ratio);
      }
      if (remaining <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        stopAll('定时淡出关闭 · 祝宝贝好梦 🌙');
      }
    }, 1000);
  };

  const handleGenerateAI = async () => {
    setGenerating(true);
    setNotice(null);
    try {
      const story = await generateBedtimeStory({
        apiKey: settings.geminiApiKey,
        model: settings.geminiTextModel,
        ageGroup,
        childName,
        hero: selectedHero,
        theme: selectedTheme,
        wish,
      });
      setCurrentStory(story);
      setParagraphIdx(0);
      await startNarration(story, 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setNotice(`Gemini 创作失败：${msg}`);
    } finally {
      setGenerating(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const leftPanel = (
    <View style={[styles.column, isTablet && styles.leftCol]}>
      {/* Age Group Selector */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>适龄模式（全年龄段）</Text>
          <Text style={styles.amberText}>
            {AGE_GROUPS.find((a) => a.id === ageGroup)?.hint}
          </Text>
        </View>
        <View style={styles.ageRow}>
          {AGE_GROUPS.map((g) => (
            <Pressable
              key={g.id}
              onPress={() => {
                setAgeGroup(g.id);
                setParagraphIdx(0);
              }}
              style={[styles.ageBtn, ageGroup === g.id && styles.ageBtnActive]}
            >
              <Text style={[styles.ageBtnText, ageGroup === g.id && styles.ageBtnTextActive]}>
                {g.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Category Tabs */}
      <View style={styles.tabBar}>
        {[
          { id: 'fairy' as const, label: '🧚 经典童话' },
          { id: 'bio' as const, label: '🌟 名人传记' },
          { id: 'ai' as const, label: '✨ Gemini 创作' },
        ].map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setCategory(t.id)}
            style={[styles.tabBtn, category === t.id && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, category === t.id && styles.tabTextActive]}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {category !== 'ai' ? (
        <View style={styles.storyList}>
          {filteredStories.map((story) => {
            const active = currentStory.id === story.id;
            return (
              <Pressable
                key={story.id}
                onPress={() => handleSelectStory(story)}
                style={[styles.storyCard, active && styles.storyCardActive]}
              >
                <View style={[styles.storyIcon, { backgroundColor: story.accentColor }]}>
                  <Text style={styles.storyEmoji}>{story.emoji}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.storyTitle} numberOfLines={1}>
                      {story.title}
                    </Text>
                    <Text style={styles.mutedText}>{story.durationLabel}</Text>
                  </View>
                  <Text style={styles.storySub} numberOfLines={1}>
                    {story.subtitle}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>✨ Gemini 专属睡前故事工坊</Text>
          <Text style={styles.inputLabel}>宝宝昵称</Text>
          <TextInput
            value={childName}
            onChangeText={setChildName}
            placeholder="例如：朵朵"
            placeholderTextColor="#64748b"
            style={styles.input}
          />
          <Text style={styles.inputLabel}>选择主角</Text>
          <View style={styles.chipWrap}>
            {AI_HEROES.map((h) => (
              <Pressable
                key={h}
                onPress={() => setSelectedHero(h)}
                style={[styles.chip, selectedHero === h && styles.chipActive]}
              >
                <Text style={[styles.chipText, selectedHero === h && styles.chipTextActive]}>
                  {h}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.inputLabel}>故事主题</Text>
          <View style={styles.chipWrap}>
            {AI_THEMES.map((t) => (
              <Pressable
                key={t}
                onPress={() => setSelectedTheme(t)}
                style={[styles.chip, selectedTheme === t && styles.chipActive]}
              >
                <Text style={[styles.chipText, selectedTheme === t && styles.chipTextActive]}>
                  {t}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.inputLabel}>特别小愿望</Text>
          <TextInput
            value={wish}
            onChangeText={setWish}
            placeholder="输入想加入的故事彩蛋"
            placeholderTextColor="#64748b"
            style={styles.input}
          />
          <Pressable
            onPress={handleGenerateAI}
            disabled={generating}
            style={[styles.primaryBtn, generating && { opacity: 0.65 }]}
          >
            {generating ? (
              <ActivityIndicator color="#0f172a" />
            ) : (
              <Text style={styles.primaryBtnText}>✨ 用 Gemini 创作并朗读</Text>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );

  const rightPanel = (
    <View style={[styles.column, isTablet && styles.rightCol]}>
      {/* Now Playing Card */}
      <View style={styles.playerCard}>
        <View style={styles.playerTop}>
          <View style={[styles.coverBox, { backgroundColor: currentStory.accentColor }]}>
            <Text style={styles.coverEmoji}>{currentStory.emoji}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.playerTitle} numberOfLines={1}>
              {currentStory.title}
            </Text>
            <Text style={styles.playerSub} numberOfLines={1}>
              {currentStory.subtitle}
            </Text>
            <Text style={styles.statusPill}>{playStatus}</Text>
          </View>
        </View>

        {!!notice && (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        {/* Teleprompter */}
        <ScrollView style={styles.readerBox} nestedScrollEnabled>
          {paragraphs.map((line, i) => {
            const active = i === paragraphIdx;
            return (
              <Pressable
                key={i}
                onPress={() => {
                  setParagraphIdx(i);
                  if (isPlaying) startNarration(currentStory, i);
                }}
                style={[styles.paraRow, active && styles.paraRowActive]}
              >
                <Text style={[styles.paraText, active && styles.paraTextActive]}>{line}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Playback Buttons */}
        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => {
              const prev = Math.max(0, paragraphIdx - 1);
              setParagraphIdx(prev);
              if (isPlaying) startNarration(currentStory, prev);
            }}
            style={styles.ctrlSideBtn}
          >
            <Text style={styles.ctrlSideText}>⏮ 上一段</Text>
          </Pressable>

          <Pressable onPress={handleTogglePlay} style={styles.playMainBtn}>
            <Text style={styles.playMainText}>
              {isPlaying ? '⏸ 暂停讲故事' : '▶ 开始讲故事'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const next = Math.min(paragraphs.length - 1, paragraphIdx + 1);
              setParagraphIdx(next);
              if (isPlaying) startNarration(currentStory, next);
            }}
            style={styles.ctrlSideBtn}
          >
            <Text style={styles.ctrlSideText}>下一段 ⏭</Text>
          </Pressable>
        </View>
      </View>

      {/* Voice Timbre + Pitch/Speed Mixer */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>🎙️ 讲故事人音色（12 种声线）</Text>
          <Text style={styles.mutedText}>
            {settings.ttsProvider === 'gemini' ? 'Gemini 真人语音(缓存)' : '本机增强离线语音'}
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
          <View style={styles.voiceRow}>
            {VOICE_PRESETS.map((v) => {
              const active = v.id === voiceId;
              return (
                <Pressable
                  key={v.id}
                  onPress={() => handleSelectVoice(v.id)}
                  style={[styles.voiceCard, active && styles.voiceCardActive]}
                >
                  <Text style={styles.voiceName}>
                    {v.emoji} {v.name}
                  </Text>
                  <Text style={styles.voiceDesc}>{v.desc}</Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View style={styles.sliderRow}>
          <View style={styles.rowBetween}>
            <Text style={styles.sliderLabel}>音调 (Pitch)</Text>
            <Text style={styles.amberText}>{pitch.toFixed(2)}x</Text>
          </View>
          <Slider
            minimumValue={0.75}
            maximumValue={1.25}
            step={0.05}
            value={pitch}
            onValueChange={setPitch}
            minimumTrackTintColor="#fbbf24"
            maximumTrackTintColor="#334155"
            thumbTintColor="#fbbf24"
          />
        </View>

        <View style={styles.sliderRow}>
          <View style={styles.rowBetween}>
            <Text style={styles.sliderLabel}>语速 (Speed)</Text>
            <Text style={styles.amberText}>{rate.toFixed(2)}x</Text>
          </View>
          <Slider
            minimumValue={0.7}
            maximumValue={1.3}
            step={0.05}
            value={rate}
            onValueChange={setRate}
            minimumTrackTintColor="#fbbf24"
            maximumTrackTintColor="#334155"
            thumbTintColor="#fbbf24"
          />
        </View>
      </View>

      {/* BGM & Sleep Timer */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🎵 哄睡背景音乐 & ⏱️ 定时淡出关闭</Text>
        <View style={[styles.chipWrap, { marginTop: 8 }]}>
          {BGM_OPTIONS.map((b) => (
            <Pressable
              key={b.id}
              onPress={() => handleSelectBgm(b.id)}
              style={[styles.chip, bgmTrack === b.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, bgmTrack === b.id && styles.chipTextActive]}>
                {b.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={[styles.sliderRow, { marginTop: 10 }]}>
          <View style={styles.rowBetween}>
            <Text style={styles.sliderLabel}>背景音乐音量</Text>
            <Text style={styles.amberText}>{Math.round(bgmVol * 100)}%</Text>
          </View>
          <Slider
            minimumValue={0}
            maximumValue={1}
            step={0.05}
            value={bgmVol}
            onValueChange={handleBgmVolChange}
            minimumTrackTintColor="#818cf8"
            maximumTrackTintColor="#334155"
            thumbTintColor="#818cf8"
          />
        </View>

        <View style={[styles.rowBetween, { marginTop: 10 }]}>
          <Text style={styles.sliderLabel}>定时关闭（结束前 5 秒平滑渐弱）</Text>
          <Text style={styles.amberText}>
            {timerMode === -1
              ? '播完本集'
              : timerRemainingSec > 0
                ? `剩余 ${formatTimer(timerRemainingSec)}`
                : '未开启'}
          </Text>
        </View>
        <View style={[styles.chipWrap, { marginTop: 8 }]}>
          {TIMER_OPTIONS.map((t) => (
            <Pressable
              key={t.label}
              onPress={() => handleSleepTimer(t.minutes)}
              style={[styles.chip, timerMode === t.minutes && styles.chipActive]}
            >
              <Text style={[styles.chipText, timerMode === t.minutes && styles.chipTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.appTitle}>🌙 星梦晚安</Text>
          <Text style={styles.appSubtitle}>
            独立运行不依赖电脑 · iPad 息屏后台可播 · Gemini 故事
          </Text>
        </View>
        <Pressable onPress={() => setSettingsOpen(true)} style={styles.settingsBtn}>
          <Text style={styles.settingsBtnText}>🔑 语音与 API</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, isTablet && styles.tabletRow]}
        showsVerticalScrollIndicator={false}
      >
        {leftPanel}
        {rightPanel}
      </ScrollView>

      <SettingsModal
        visible={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0b1026' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  appTitle: { color: '#fef3c7', fontSize: 19, fontWeight: '800' },
  appSubtitle: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  settingsBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(99, 102, 241, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(129, 140, 248, 0.45)',
  },
  settingsBtnText: { color: '#e0e7ff', fontSize: 12, fontWeight: '600' },
  scrollContent: { padding: 14, gap: 14, paddingBottom: 36 },
  tabletRow: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: 12 },
  leftCol: { flex: 5 },
  rightCol: { flex: 7 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  cardTitle: { color: '#fde68a', fontSize: 13, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  amberText: { color: '#fbbf24', fontSize: 12, fontWeight: '600' },
  mutedText: { color: '#94a3b8', fontSize: 12 },
  ageRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  ageBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  ageBtnActive: { borderColor: '#fbbf24', backgroundColor: 'rgba(251,191,36,0.18)' },
  ageBtnText: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  ageBtnTextActive: { color: '#fef3c7' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15,23,42,0.75)',
    borderRadius: 16,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#4f46e5' },
  tabText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#ffffff' },
  storyList: { gap: 10 },
  storyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  storyCardActive: { borderColor: '#fbbf24', backgroundColor: 'rgba(99,102,241,0.22)' },
  storyIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyEmoji: { fontSize: 24 },
  storyTitle: { color: '#f8fafc', fontSize: 14, fontWeight: '700', flex: 1 },
  storySub: { color: '#cbd5e1', fontSize: 12, marginTop: 3 },
  inputLabel: { color: '#cbd5e1', fontSize: 12, marginTop: 10, marginBottom: 6 },
  input: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 13,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  chipActive: { borderColor: '#fbbf24', backgroundColor: 'rgba(251,191,36,0.2)' },
  chipText: { color: '#cbd5e1', fontSize: 12 },
  chipTextActive: { color: '#fef3c7', fontWeight: '600' },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: '#fbbf24',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#0f172a', fontSize: 14, fontWeight: '700' },
  playerCard: {
    backgroundColor: 'rgba(30, 41, 82, 0.8)',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(129, 140, 248, 0.25)',
    gap: 12,
  },
  playerTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  coverBox: {
    width: 62,
    height: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEmoji: { fontSize: 32 },
  playerTitle: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  playerSub: { color: '#cbd5e1', fontSize: 12, marginTop: 2 },
  statusPill: { color: '#34d399', fontSize: 12, marginTop: 4, fontWeight: '600' },
  noticeBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.4)',
    borderRadius: 12,
    padding: 10,
  },
  noticeText: { color: '#fde68a', fontSize: 12, lineHeight: 18 },
  readerBox: {
    maxHeight: 170,
    backgroundColor: 'rgba(2, 6, 23, 0.5)',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  paraRow: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, marginBottom: 4 },
  paraRowActive: {
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderLeftWidth: 3,
    borderLeftColor: '#fbbf24',
  },
  paraText: { color: '#94a3b8', fontSize: 14, lineHeight: 22 },
  paraTextActive: { color: '#fef3c7', fontWeight: '600' },
  controlsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ctrlSideBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  ctrlSideText: { color: '#e2e8f0', fontSize: 12, fontWeight: '600' },
  playMainBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: '#fbbf24',
    alignItems: 'center',
  },
  playMainText: { color: '#0f172a', fontSize: 15, fontWeight: '800' },
  voiceRow: { flexDirection: 'row', gap: 8 },
  voiceCard: {
    width: 126,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  voiceCardActive: { borderColor: '#fbbf24', backgroundColor: 'rgba(251,191,36,0.16)' },
  voiceName: { color: '#f8fafc', fontSize: 12, fontWeight: '700' },
  voiceDesc: { color: '#94a3b8', fontSize: 11, marginTop: 3 },
  sliderRow: { marginTop: 4 },
  sliderLabel: { color: '#cbd5e1', fontSize: 12 },
});
