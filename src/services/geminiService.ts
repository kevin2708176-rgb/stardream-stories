import { AgeGroup, StoryItem } from '../types/story';

const PREFERRED_TEXT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-preview',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

export async function verifyAndDiscoverGeminiModel(apiKey: string): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `HTTP ${res.status}`);
  }
  const data = await res.json();
  const models: string[] = (data.models || [])
    .filter(
      (m: { supportedGenerationMethods?: string[] }) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m: { name?: string }) => (m.name || '').replace(/^models\//, ''));

  const picked =
    PREFERRED_TEXT_MODELS.find((id) => models.includes(id)) ||
    models.find((id) => /^gemini-.*flash/i.test(id) && !/tts|image|audio|embedding/i.test(id)) ||
    'gemini-3.5-flash-lite';

  return picked;
}

export interface CustomStoryParams {
  apiKey: string;
  model: string;
  ageGroup: AgeGroup;
  childName: string;
  hero: string;
  theme: string;
  wish: string;
}

export async function generateBedtimeStory(params: CustomStoryParams): Promise<StoryItem> {
  const { apiKey, model, ageGroup, childName, hero, theme, wish } = params;
  const safeName = childName.trim() || '小宝贝';
  const safeWish = wish.trim() || '找到一颗会唱摇篮曲的星星';

  let title = `${safeName}与${hero}的星夜梦`;
  let paragraphs: string[] | null = null;

  if (apiKey.trim()) {
    const prompt = `你是一位温柔的儿童睡前故事作家。请为一位 ${ageGroup} 岁的孩子（昵称：${safeName}）写一个温馨、舒缓、有助于入睡的睡前故事。
主角：${safeName} 和 ${hero}
主题：${theme}
特别彩蛋：${safeWish}

要求：
1. 语言自然口语化、温柔有画面感，完全适合朗读哄睡；
2. 禁止出现可怕或刺激情节，结尾温柔道晚安；
3. 严格返回 JSON（不要 Markdown 代码块）：
{
  "title": "故事标题（12字以内）",
  "paragraphs": ["第1段", "第2段", "第3段", "第4段", "第5段", "第6段"]
}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model || 'gemini-3.5-flash-lite'
      )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.85,
          },
        }),
      }
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `Gemini HTTP ${res.status}`);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText);
    if (parsed && Array.isArray(parsed.paragraphs) && parsed.paragraphs.length >= 3) {
      title = parsed.title || title;
      paragraphs = parsed.paragraphs.map((p: unknown) => String(p).trim()).filter(Boolean);
    }
  }

  if (!paragraphs) {
    paragraphs = [
      `夜色像一块软绵绵的蓝丝绒，今晚的主角是${safeName}和好朋友——${hero}。`,
      `它们乘着一朵暖烘烘的小云彩出发，心里藏着一个甜甜的愿望：${safeWish}。`,
      `一路上，温柔的晚风轻轻吹过，悄悄告诉它们关于“${theme}”的温暖秘密。`,
      `${hero}微笑着对${safeName}说：黑夜并不可怕，它只是宇宙替我们拉上的温柔窗帘。`,
      `很快，它们遇见了那颗柔和发光的小星星，星星哼起了像八音盒一样的摇篮曲。`,
      `${safeName}打了个甜甜的哈欠，和${hero}道了声晚安，在温暖的被窝里安心地睡着啦。`,
    ];
  }

  return {
    id: `ai-${Date.now()}`,
    title,
    subtitle: `${apiKey.trim() ? 'Gemini 实时创作' : '离线示例创作'} · ${ageGroup}岁版 · ${theme}`,
    category: 'ai',
    emoji: '✨',
    accentColor: '#7c3aed',
    durationLabel: '约 5 分钟',
    customParagraphs: paragraphs,
  };
}
