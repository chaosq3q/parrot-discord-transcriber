import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type UiLocale = "zh-HK" | "en";

const STORAGE_KEY = "parrot.ui-locale";

const english = {
  "字幕房": "Captions", "大字模式": "Focus", "控制台": "Dashboard", "錄音軌": "Recordings", "歷史": "History", "私隱": "Privacy",
  "正在接通 Parrot…": "Connecting to Parrot…", "Parrot 主頁": "Parrot home", "本機運作": "Running locally", "登出": "Sign out",
  "登入失敗": "Sign-in failed", "進入 Parrot": "Enter Parrot", "使用由管理員提供的本機存取碼。": "Use the local access code provided by your administrator.",
  "觀看者": "Viewer", "管理員": "Administrator", "存取碼": "Access code", "連線": "Connect",
  "Discord 語音，轉成屬於每個人的即時字幕。所有模型和資料都留在你的電腦。": "Discord voice, transformed into live captions for every person. Models and data stay on your computer.",
  "LOCAL VOICE INTELLIGENCE": "LOCAL VOICE INTELLIGENCE", "RAW AUDIO NEVER STORED": "RAW AUDIO NEVER STORED", "01 / ACCESS": "01 / ACCESS",
  "語言": "Language", "繁體中文": "Traditional Chinese", "簡體中文": "Simplified Chinese", "粵語": "Cantonese", "English": "English", "日本語": "Japanese", "한국어": "Korean", "Français": "French", "Deutsch": "German", "Español": "Spanish",
  "正在準備大字模式…": "Preparing focus mode…", "即時大字模式": "Live focus mode", "位 speaker": " speakers", "{count} 位 speaker": "{count} speakers", "顯示 {visible} / 6": "Showing {visible} / 6", "其餘 {count} 位會喺活躍時自動顯示": "The other {count} appear automatically when active", "全螢幕": "Full screen", "講緊嘢": "Speaking", "轉錄中": "Transcribing", "等候": "Waiting", "等待呢位 speaker 開始講嘢…": "Waiting for this speaker to start…", "翻譯自動重試中…": "Retrying translation…", "準備翻譯…": "Preparing translation…", "等待 Discord speaker": "Waiting for Discord speakers", "連接語音頻道後，每位成員會有自己一個大字 box。": "After connecting to a voice channel, every member gets their own large caption panel.",
  "字幕房載入失敗，正在等待重新連線。": "Captions could not load. Waiting to reconnect.", "字幕已停止，Bot 已離開語音頻道；記錄已保存到 History。": "Captions stopped. The bot left the voice channel and the record was saved to History.", "Bot 已重新加入語音頻道，字幕開始。": "The bot rejoined the voice channel. Captions have started.", "頻道控制失敗": "Channel control failed", "正在載入字幕房…": "Loading captions…", "錄音保存已啟動：由而家開始嘅語音會保存到今次歷史。": "Recording is on. Voice from now on will be saved with this session.", "未能開始保存錄音": "Could not start recording",
  "即時連線": "Live connection", "等待連線": "Waiting for connection", "原文": "Original", "翻譯": "Translation", "即時字幕": "Live captions", "自動捲動": "Auto-scroll",
  "未開始字幕": "Captions have not started", "請先到控制台連接 Discord 語音頻道": "Connect a Discord voice channel from Dashboard first", "目標翻譯語言": "Target translation language", "關閉普通話拼音": "Hide Mandarin pinyin", "為每個中文字顯示普通話拼音": "Show Mandarin pinyin for Chinese text", "拼音": "Pinyin", "顯示設定": "Display settings", "錄音保存已啟動": "Recording is enabled", "由而家開始保存所有錄音": "Save all audio from now on", "錄音中": "Recording", "開始錄音": "Start recording", "停止字幕並保存": "Stop and save captions", "重新開始字幕": "Restart captions", "停止": "Stop", "開始": "Start",
  "段訊息": "messages",
  "Discord 語音頻道成員": "Discord voice channel members", "位成員": " members", "即時": "Live", "已靜音": "Muted", "在線": "Online", "連接語音頻道後，成員會喺呢度即時出現。": "Members will appear here after connecting to a voice channel.", "排隊": "queued",
  "等緊第一把聲音": "Waiting for the first voice", "有人開始講嘢後，字幕會喺呢度逐段出現。少過一秒嘅短聲音會自動忽略。": "Captions appear here as people speak. Sounds shorter than one second are ignored.", "正在載入…": "Loading…", "載入更早字幕": "Load earlier captions", "字幕只會喺你嘅 Parrot 本機服務處理": "Captions are processed only by your local Parrot service", "即時對話": "Live conversation",
  "正在說話": "Speaking", "整理句尾 · 最多 10 秒": "Finishing the sentence · up to 10 seconds", "翻譯語言驗證失敗，稍後重試": "Translation language validation failed. Retrying shortly.", "翻譯緊…": "Translating…", "翻譯暫時失敗，自動重試中…": "Translation temporarily failed. Retrying…", "翻譯排隊中…": "Translation queued…", "畫面可見，準備翻譯…": "Visible on screen; preparing translation…", "整段說話完成後翻譯": "Translate after the complete utterance", "更新翻譯中": "Updating translation", "重新翻譯": "Translate again", "低信心": "Low confidence", "不確定詞": "Uncertain terms", "偵測中": "Detecting", "已更新": "Updated", "嘅 Discord 頭像": "’s Discord avatar",
  "播放原聲": "Play original audio", "暫停原聲": "Pause original audio", "原聲": "Original audio", "原聲播放進度": "Original audio progress",
  "正在讀取系統訊號…": "Reading system signals…", "一眼看清所有聲音、模型與資源。": "See every voice, model and resource at a glance.", "更新": "Refresh", "已連線": "Connected", "未啟用": "Not enabled", "載入失敗": "Load failed", "待啟用": "Pending", "未連線": "Offline", "運作時間": "Uptime", "字幕進行中": "Captions in progress", "開始新字幕": "Start new captions", "連接 Discord Bot": "Connect Discord bot", "Token 只會提交到本機後端，保存後畫面不會再顯示。": "The token is sent only to your local backend and is not shown again after saving.", "貼上 Discord Bot Token": "Paste Discord bot token", "驗證及連線中…": "Verifying and connecting…", "安全保存並連線": "Save securely and connect", "已連接 · {count} 個伺服器": "Connected · {count} servers", "移除 Discord Token": "Remove Discord token", "段錄音": " recordings", "段": "segments", "保存逐段錄音": "Save segmented recordings", "Final 後編成 Opus，與 History 一齊管理": "Final segments are encoded as Opus and managed with History", "停止字幕並退出 Discord 頻道": "Stop captions and leave the Discord channel", "系統會先完成最後一段 Whisper，再安全離開語音頻道。": "The system finishes the final Whisper segment before safely leaving the voice channel.", "正在完成…": "Finishing…", "保存到 History": "Save to History", "停止並刪除今次記錄": "Stop and delete this record", "伺服器": "Server", "選擇伺服器": "Choose a server", "語音頻道": "Voice channel", "選擇頻道": "Choose a channel", "人": " people", "每段 final 字幕可在聊天室及 History 播放": "Each final caption can be played in the room and in History", "加入並開始": "Join and start", "Bot 未加入任何伺服器，請先用 Discord OAuth 邀請連結安裝 Bot。": "The bot has not joined any server. Install it using the Discord OAuth invite link first.", "只有管理員可以開始 Discord 字幕。": "Only administrators can start Discord captions.", "未偵測 GPU": "No GPU detected", "已用": "Used", "可用": "Available", "溫度": "Temperature", "轉錄": "Transcription", "收音中": "Receiving audio", "開放訊息": "Open messages", "轉錄永遠優先。GPU 壓力高時，翻譯會自動等候。": "Transcription always comes first. Translation waits automatically under GPU pressure.",
  "模型與翻譯服務": "Models and translation services", "Whisper 管轉錄；翻譯可以獨立切換雲端 NMT 或本機 LLM。": "Whisper handles transcription; translation can independently switch between cloud NMT and a local LLM.", "粵語／普通話／英文分開記錄": "Cantonese, Mandarin and English are tracked separately", "Whisper 轉錄模型": "Whisper transcription model", "切換模型前需要先停止語音 session": "Stop the voice session before changing models", "搵唔到本機模型檔案": "Local model file not found", "本機模型未找到": "Local model not found", "已啟用": "Enabled", "已安裝": "Installed", "未安裝": "Not installed", "已安裝，可以使用": "Installed and ready", "下載中…": "Downloading…", "下載失敗，請重試": "Download failed; try again", "尚未安裝": "Not installed yet", "下載": "Download", "查看模型來源": "View model source", "模型下載已開始。請保持 Parrot 開啟。": "Model download started. Keep Parrot running.", "無法下載 Whisper 模型": "Could not download the Whisper model", "Whisper 目前未啟用": "Whisper is currently disabled", "先下載模型，再開啟上方選項並按驗證及保存。": "Download a model, enable the option above, then verify and save.", "Speaker 語言記憶已啟用": "Speaker language memory is enabled", "本機 JSON 只保存 Discord user ID 同 yue／zh／en 次數，不保存字幕。": "Local JSON stores only Discord user IDs and yue/zh/en counts, never captions.", "即時翻譯 Provider": "Live translation provider", "三個模式只會啟用其中一個": "Only one of the three modes is enabled at a time", "本機 LLM": "Local LLM", "已保存；留空代表沿用": "Saved; leave blank to keep it", "貼上 Azure Translator key": "Paste Azure Translator key", "API key 已配置": "API key configured", "未配置 API key": "API key not configured", "貼上 Google Cloud API key": "Paste Google Cloud API key", "請輸入 Azure Translator key 及資源區域，再按驗證並保存。": "Enter the Azure Translator key and resource region, then verify and save.", "請輸入 Google Cloud Translation API key，再按驗證並保存。": "Enter a Google Cloud Translation API key, then verify and save.", "請先開啟 LM Studio Local Server、載入指定模型，再按驗證並保存。": "Start the LM Studio local server, load the specified model, then verify and save.", "服務已連線，可以使用": "Service connected and ready", "設定已保存；保存時會測試連線": "Configuration saved; connection is tested when you save", "服務已連線，但指定模型未載入": "Service connected, but the specified model is not loaded", "服務目前無法連線": "Service is currently unreachable", "尚未完成設定": "Setup is incomplete", "驗證服務及載入模型中…": "Verifying service and loading model…", "驗證並保存設定": "Verify and save settings", "設定已驗證及保存。新翻譯工作會使用所選 provider。": "Settings verified and saved. New translations use the selected provider.", "未能保存模型設定": "Could not save model settings",
  "API 用量帳本": "API usage ledger", "每次實際 outbound request 都有獨立紀錄；不保存字幕、prompt 或 API key。": "Every actual outbound request has its own record; captions, prompts and API keys are not stored.", "寫入重試 {count}": "Retrying writes: {count}", "筆等待寫入": " pending writes", "所有紀錄已落盤": "All records saved", "成功": "successful", "原始待翻譯字元": "source characters awaiting translation", "provider 翻譯輸出": "provider translation output", "平均": "average", "失敗率": "failure rate", "未有請求": "No requests yet", "第一個 API request 完成後，用量會即時出現喺呢度。": "Usage appears here after the first API request completes.", "今次對話": "This conversation", "沒有近期錯誤。系統保持安靜。": "No recent errors. The system is quiet.",
  "正在讀取錄音庫…": "Loading recording library…", "分軌錄音控制室": "Multitrack recording studio", "每位 Discord 成員獨立一條聲軌，逐段預覽、下載及匯出完整記錄。": "Every Discord member gets an individual track for preview, download and full-record export.", "暫停保存": "Pause saving", "開始分軌錄音": "Start multitrack recording", "對話 Session": "Conversation session", "時間顯示模式": "Time display mode", "時間軸": "Timeline", "本機時間": "Local time", "錄音長度": "Recording duration", "條聲軌": " tracks", "聲軌": "Tracks", "人在線": "online", "呢個 session 未有保存錄音。": "This session has no saved recordings.", "揀一條聲軌開始 Preview": "Choose a track to start previewing", "下載呢條聲軌": "Download this track", "載入更早錄音": "Load earlier recordings", "匯出今次對話": "Export this conversation", "字幕同錄音使用同一個 session 封存": "Captions and recordings use the same session archive", "TXT 本機時間": "TXT local time", "TXT 錄音長度": "TXT duration", "完整混音 WAV": "Complete mixed WAV", "分軌錄音已開始": "Multitrack recording started", "錄音已暫停": "Recording paused",
  "私隱控制": "Privacy controls", "逐字稿留在這部電腦；逐段錄音只按目前 session 嘅明確設定保存。": "Transcripts stay on this computer; segmented recordings are saved only when enabled for the current session.", "每次 Session 選擇": "Chosen per session", "管理員可在控制台開關逐段錄音。關閉時，Discord PCM 完成轉錄後即從記憶體移除。": "Administrators can enable or disable segmented recordings on the dashboard. When off, Discord PCM is removed from memory after transcription.", "本機資料": "Local data", "SQLite、日誌、Whisper 和 Qwen 全部在 Windows 主機運作，不連接外部翻譯服務。": "SQLite, logs, Whisper and Qwen all run on the Windows host and do not connect to external translation services.", "30 日期限": "30-day retention", "已停止的 session 預設在 30 日後自動清理，亦可由管理員提前刪除。": "Stopped sessions are deleted automatically after 30 days by default and administrators can delete them sooner.", "成員轉錄權限": "Member transcription permission", "不收音、不轉錄": "Do not capture or transcribe", "允許轉錄": "Transcription allowed", "成員首次被 Discord Bot 看見後會出現在這裏。": "Members appear here after the Discord bot first sees them.",
  "字幕歷史": "Caption history", "字幕及已選擇保存嘅逐段錄音，預設留在這部電腦 30 日。": "Captions and selected saved recordings remain on this computer for 30 days by default.", "則字幕": " captions", "查看": "View", "TXT 本機": "TXT local", "TXT 長度": "TXT duration", "完整錄音": "Full recording", "呢一段冇保存錄音": "No recording was saved for this segment", "呢個 session 暫時冇字幕。": "This session has no captions yet.", "完成的字幕 session 會出現在這裏。": "Completed caption sessions appear here.",
  "無法開始": "Could not start captions", "無法停止 session": "Could not stop the session", "無法連接 Discord": "Could not connect to Discord", "翻譯引擎": "Translation engine", "載入更早記錄": "Load earlier records",
  "本機語音智能": "LOCAL VOICE INTELLIGENCE", "只在啟用時保存原始錄音": "RAW AUDIO SAVED ONLY WHEN ENABLED", "存取": "ACCESS",
  "系統控制台": "SYSTEM CONTROL BOARD", "Discord 頻道": "DISCORD CHANNEL", "GPU 記憶體": "GPU MEMORY", "即時隊列": "LIVE QUEUES", "主機": "HOST", "語言引擎": "LANGUAGE ENGINES", "API 用量": "API USAGE LEDGER",
  "Bot Token": "BOT TOKEN", "資源區域": "RESOURCE REGION", "模型 ID": "MODEL ID", "Azure API Key": "AZURE API KEY", "Google Translate API Key": "GOOGLE TRANSLATE API KEY", "LM Studio 網址": "LM STUDIO URL",
  "API 請求": "API REQUESTS", "來源字元": "SOURCE CHARACTERS", "回應字元": "RESPONSE CHARACTERS", "模型 Token": "MODEL TOKENS", "P95 延遲": "P95 LATENCY", "失敗請求": "FAILED REQUESTS",
  "供應商": "PROVIDER", "請求數": "REQUESTS", "輸入字元": "INPUT CHARS", "輸出字元": "OUTPUT CHARS", "平均延遲": "AVG", "狀態": "STATUS", "健康": "healthy", "{count} 次失敗": "{count} failed", "{count} 個請求": "{count} requests", "{count} 個輸入字元": "{count} input chars", "{count} 個輸出字元": "{count} output chars", "最近訊號": "RECENT SIGNALS",
  "本機封存": "LOCAL ARCHIVE", "私隱由你決定": "PRIVACY BY CHOICE", "Speaker 排除": "SPEAKER OPT-OUT", "分軌錄音器": "MULTITRACK RECORDER", "聲軌預覽": "TRACK PREVIEW",
  "SQLite、日誌同 Whisper 留喺 Windows 主機；只有揀選雲端翻譯服務時，字幕文字先會傳送到該服務。": "SQLite, logs and Whisper stay on the Windows host. Caption text is sent externally only when you choose a cloud translation provider.",
  "片錄音": "clips",
  "平均 {value} ms": "{value} ms average", "{value}% 失敗率": "{value}% failure rate", "{count} 次成功": "{count} successful", "{count} 筆等待寫入": "{count} pending writes",
  "最高完整度基準": "Highest-fidelity baseline", "較快、較低延遲": "Faster, lower latency", "ylpeter 粵語微調 · 本機": "ylpeter Cantonese fine-tune · local",
  "停止目前 Discord session 後才可切換 Whisper 模型": "Stop the active Discord session before changing the Whisper model", "下載模型前請先停止目前 Discord session": "Stop the active Discord session before downloading a model", "請先下載所選 Whisper 模型": "Download the selected Whisper model first", "未知 Whisper 模型": "Unknown Whisper model", "本機粵語 Whisper 模型遺失或不完整": "The local Cantonese Whisper model is missing or incomplete", "請先輸入 Azure Translator API key": "Enter an Azure Translator API key first", "請先輸入 Google Translate API key": "Enter a Google Translate API key first", "LM Studio 已連線，但所選模型未載入": "LM Studio is reachable, but the selected model is not loaded", "無法驗證所選翻譯服務": "Could not verify the selected translation provider", "無法載入所選 Whisper 模型": "Could not load the selected Whisper model", "無法保存本機設定": "Could not save local configuration", "Discord Token 不可包含空格": "Discord token cannot contain spaces", "無法向 Discord 驗證 Token": "Could not verify token with Discord", "Discord 拒絕咗呢個 Bot Token": "Discord rejected this Bot token", "Token 有效，但 Bot 無法連接 Discord": "Token is valid, but the Bot could not connect to Discord", "請先停止目前 session": "Stop the active session first", "Discord 服務未啟用": "Discord service is not enabled", "找不到 Session": "Session not found", "錄音設定只可在 session 進行期間修改": "Recording policy can only change while active", "刪除前請先停止 session": "Stop the session before deleting it", "找不到錄音": "Recording not found", "錄音檔案已遺失": "Recording file is missing", "請等待最終字幕後再編輯": "Wait for the final transcript before editing", "下載錄音前請先停止 session": "Stop the session before downloading its audio", "Session 沒有已保存錄音": "Session has no saved recordings", "找不到 Session 或 speaker": "Session or speaker not found", "下載聲軌前請先停止 session": "Stop the session before downloading a track", "Speaker 沒有已保存錄音": "Speaker has no saved recordings", "音訊短過最短翻譯長度": "Audio is shorter than the minimum translation length", "請等待完整字幕成為 final 後再翻譯": "Wait until the complete transcript segment is final before translating", "找不到翻譯": "Translation not found", "翻譯版本已過期": "Translation revision is stale", "找不到翻譯工作": "Translation job is missing", "找不到 Speaker": "Speaker not found", "操作失敗，請再試一次": "The operation failed. Please try again.",
} as const;

export type TranslationKey = keyof typeof english;

function interpolate(text: string, values?: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key] ?? `{${key}}`));
}

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;
type I18nValue = { locale: UiLocale; setLocale: (locale: UiLocale) => void; t: Translate };
const I18nContext = createContext<I18nValue | null>(null);

function initialLocale(): UiLocale {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "zh-HK" || stored === "en") return stored;
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "zh-HK";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<UiLocale>(initialLocale);
  const setLocale = (next: UiLocale) => { localStorage.setItem(STORAGE_KEY, next); setLocaleState(next); };
  useEffect(() => { document.documentElement.lang = locale === "en" ? "en" : "zh-HK"; }, [locale]);
  const value = useMemo<I18nValue>(() => ({
    locale,
    setLocale,
    t: (key, values) => interpolate(locale === "en" ? english[key] : key, values),
  }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used within I18nProvider");
  return context;
}

export function UiLanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  return <div className={`ui-language-switch${compact ? " compact" : ""}`} aria-label={t("語言")}>
    <button type="button" className={locale === "zh-HK" ? "active" : ""} onClick={() => setLocale("zh-HK")}>中</button>
    <button type="button" className={locale === "en" ? "active" : ""} onClick={() => setLocale("en")}>EN</button>
  </div>;
}

const apiErrorKeys: Record<string, TranslationKey> = {
  "Stop the active Discord session before changing Whisper model": "停止目前 Discord session 後才可切換 Whisper 模型",
  "Stop the active Discord session before downloading a Whisper model": "下載模型前請先停止目前 Discord session",
  "Download the selected Whisper model before using it": "請先下載所選 Whisper 模型",
  "Unknown Whisper model": "未知 Whisper 模型",
  "The local Cantonese Whisper model is missing or incomplete": "本機粵語 Whisper 模型遺失或不完整",
  "Enter an Azure Translator API key first": "請先輸入 Azure Translator API key",
  "Enter a Google Translate API key first": "請先輸入 Google Translate API key",
  "LM Studio is reachable, but the selected model is not loaded": "LM Studio 已連線，但所選模型未載入",
  "Could not verify the selected translation provider": "無法驗證所選翻譯服務",
  "Could not load the selected Whisper model": "無法載入所選 Whisper 模型",
  "Could not save local configuration": "無法保存本機設定",
  "Discord token cannot contain spaces": "Discord Token 不可包含空格",
  "Could not verify token with Discord": "無法向 Discord 驗證 Token",
  "Discord rejected this Bot token": "Discord 拒絕咗呢個 Bot Token",
  "Token is valid, but the Bot could not connect to Discord": "Token 有效，但 Bot 無法連接 Discord",
  "Stop the active session first": "請先停止目前 session",
  "Discord service is not enabled": "Discord 服務未啟用",
  "Session not found": "找不到 Session",
  "Recording policy can only change while active": "錄音設定只可在 session 進行期間修改",
  "Stop the session before deleting it": "刪除前請先停止 session",
  "Recording not found": "找不到錄音",
  "Recording file is missing": "錄音檔案已遺失",
  "Wait for the final transcript before editing": "請等待最終字幕後再編輯",
  "Stop the session before downloading its audio": "下載錄音前請先停止 session",
  "Session has no saved recordings": "Session 沒有已保存錄音",
  "Session or speaker not found": "找不到 Session 或 speaker",
  "Stop the session before downloading a track": "下載聲軌前請先停止 session",
  "Speaker has no saved recordings": "Speaker 沒有已保存錄音",
  "Audio shorter than minimum translation length": "音訊短過最短翻譯長度",
  "Wait until the complete transcript segment is final before translating": "請等待完整字幕成為 final 後再翻譯",
  "Translation not found": "找不到翻譯",
  "Translation revision is stale": "翻譯版本已過期",
  "Translation job is missing": "找不到翻譯工作",
  "Speaker not found": "找不到 Speaker",
};

export function localizedError(
  error: unknown,
  t: Translate,
  fallback: TranslationKey,
) {
  if (error instanceof Error) {
    const key = apiErrorKeys[error.message];
    if (key) return t(key);
  }
  return t(fallback);
}
