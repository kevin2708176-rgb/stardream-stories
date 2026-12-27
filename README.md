# 🌙 星梦晚安 (StarDream Stories)

基于 **React Native (Expo)** 开发的跨平台儿童睡前故事 App，支持 **iPad 横竖屏分栏** 与 **手机端**。打包安装到设备后 **完全独立运行，关闭电脑也能正常使用**，且支持 **iPad 息屏后台继续播放** 与 **定时淡出关闭**。

## 核心特性
- **关闭电脑也能独立运行**：所有故事库、离线哄睡配乐（本地自动生成 WAV）及语音均在 iPad / 手机端直接运行；Gemini API 也由设备直连 Google 官方接口，无需电脑开机。
- **双语音模式（已移除 Azure）**：
  - **📱 本机增强离线语音（默认 · 0 费用 · 断网可用）**：在 iPad 打开 `设置 → 辅助功能 → 朗读内容 → 声音 → 中文` 下载苹果免费的「增强版 / 优质版 / Siri」中文语音包，即可获得非常接近真人的柔和声音。
  - **✨ Gemini 原生真人语音（可选 · 整篇永久缓存）**：整篇故事仅发 1 次请求，合成后永久缓存在 iPad 本地，以后给孩子重听 0 额度、完全离线。
- **全年龄段 & 三类故事**：`0–3岁 / 3–6岁 / 6–10岁 / 10+岁` 经典童话、名人传记与 Gemini 实时定制睡前故事。
- **iPad 息屏后台播放 & 定时淡出**：已配置 `UIBackgroundModes: ["audio"]`、`supportsTablet: true` 与 5 秒平滑渐弱定时关闭。

---

## 如何安装到 iPad / 手机（关闭电脑后独立运行）

> 注意：`npx expo start` + Expo Go 仅用于开发调试（依赖电脑）；要**关掉电脑也能用**，请按下面步骤打包安装独立 App：

### 方式 1：使用 Expo EAS 云打包（Windows 电脑也能打 iOS/iPadOS 与 Android 安装包）
1. 登录免费 Expo 账号并初始化 EAS：
   ```powershell
   cd C:\Users\kevin\.gemini\antigravity\scratch\stardream-stories
   npx eas-cli login
   npx eas-cli build:configure
   ```
2. **Android 手机/平板（最简单，直接生成 APK）**：
   ```powershell
   npx eas-cli build -p android --profile preview
   ```
   云端构建完成后会给出一个二维码/链接，手机扫码下载 APK 安装后即可**彻底关闭电脑独立使用**。
3. **iPad / iPhone（通过 TestFlight 或 Ad-Hoc 安装）**：
   ```powershell
   npx eas-cli build -p ios --profile preview
   ```
   （需要 Apple 开发者账号注册 iPad UDID 或上传 TestFlight；安装到 iPad 后即可**彻底关闭电脑独立运行**，且完整支持息屏后台音频播放。）

### 方式 2：免费部署成独立 Web / PWA 网页（无需 Apple 开发者账号，关电脑也能用）
如果您想**零门槛、不花 99 美元 Apple 开发者年费**就在 iPad 上关掉电脑也能用：
```powershell
npx expo export -p web
```
将生成的 `dist/` 目录免费拖到 Cloudflare Pages / Vercel / GitHub Pages，在 iPad Safari 打开网址 → 点击 **分享 → 添加到主屏幕**，就能像独立 App 一样在关闭电脑后随时使用！
