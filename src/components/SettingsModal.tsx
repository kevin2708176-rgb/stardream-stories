import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppSettings, TtsProvider } from '../types/story';
import { verifyAndDiscoverGeminiModel } from '../services/geminiService';

interface SettingsModalProps {
  visible: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<void>;
}

export function SettingsModal({ visible, settings, onClose, onSave }: SettingsModalProps) {
  const [geminiKey, setGeminiKey] = useState(settings.geminiApiKey);
  const [provider, setProvider] = useState<TtsProvider>(settings.ttsProvider);
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      let model = settings.geminiTextModel || 'gemini-3.5-flash-lite';
      if (geminiKey.trim()) {
        model = await verifyAndDiscoverGeminiModel(geminiKey.trim());
      }
      await onSave({
        geminiApiKey: geminiKey.trim(),
        geminiTextModel: model,
        geminiTtsModel: settings.geminiTtsModel || 'gemini-3.8-flash-lite-tts',
        ttsProvider: provider,
      });
      setStatusMsg(`已保存（故事模型：${model}）`);
      setTimeout(() => {
        setStatusMsg('');
        onClose();
      }, 600);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMsg(`Gemini Key 验证失败：${msg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>🔑 语音与 Gemini 配置</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>关闭</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={styles.sectionLabel}>1. 讲故事语音引擎</Text>
            <View style={styles.providerRow}>
              <Pressable
                onPress={() => setProvider('system')}
                style={[styles.providerCard, provider === 'system' && styles.providerCardActive]}
              >
                <Text style={styles.providerTitle}>📱 本机增强离线语音（推荐 · 0 费用）</Text>
                <Text style={styles.providerSub}>
                  完全免费、关电脑/断网也能播。在 iPad「设置 → 辅助功能 → 朗读内容 → 声音 → 中文」下载苹果增强版/Siri 语音后效果非常接近真人。
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setProvider('gemini')}
                style={[styles.providerCard, provider === 'gemini' && styles.providerCardActive]}
              >
                <Text style={styles.providerTitle}>✨ Gemini 原生真人语音（整篇永久缓存）</Text>
                <Text style={styles.providerSub}>
                  每个故事整篇只请求 1 次并永久缓存到 iPad 本地，听过的故事以后离线重听 0 额度（免费层约 10 次/天）。
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.sectionLabel, { marginTop: 14 }]}>
              2. Gemini API Key（免费层创作专属睡前故事）
            </Text>
            <View style={styles.cardBlock}>
              <TextInput
                value={geminiKey}
                onChangeText={setGeminiKey}
                placeholder="粘贴 Google AI Studio API Key (AIzaSy...)"
                placeholderTextColor="#64748b"
                secureTextEntry
                autoCapitalize="none"
                style={styles.input}
              />
              <Text style={styles.helper}>
                密钥仅加密保存在您的 iPad / 手机本地，直接连接 Google 官方接口，无需电脑开机。自动匹配最新免费层文本模型（如 gemini-3.5-flash-lite）。
              </Text>
            </View>

            {!!statusMsg && <Text style={styles.statusText}>{statusMsg}</Text>}

            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            >
              <Text style={styles.saveBtnText}>{saving ? '正在验证并保存...' : '保存配置'}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    maxHeight: '88%',
    backgroundColor: '#131a3a',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  title: { color: '#fef3c7', fontSize: 16, fontWeight: '700' },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  closeText: { color: '#cbd5e1', fontSize: 12 },
  body: { padding: 16, gap: 10 },
  sectionLabel: { color: '#e2e8f0', fontSize: 13, fontWeight: '700' },
  providerRow: { gap: 8 },
  providerCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
  providerCardActive: {
    borderColor: '#fbbf24',
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  providerTitle: { color: '#f8fafc', fontSize: 13, fontWeight: '600' },
  providerSub: { color: '#94a3b8', fontSize: 12, marginTop: 4, lineHeight: 18 },
  cardBlock: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  input: {
    backgroundColor: '#0b1026',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f8fafc',
    fontSize: 13,
  },
  helper: { color: '#94a3b8', fontSize: 12, marginTop: 8, lineHeight: 18 },
  statusText: { color: '#fbbf24', fontSize: 12, marginTop: 4 },
  saveBtn: {
    marginTop: 10,
    backgroundColor: '#fbbf24',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveBtnText: { color: '#0f172a', fontSize: 14, fontWeight: '700' },
});
