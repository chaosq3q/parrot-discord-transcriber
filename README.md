# Parrot（鸚鵡）— Discord Live Captions & Recorder

> Turn a Discord voice channel into live captions, translations, searchable history,
> and replayable speaker tracks — directly on your Windows PC.
>
> 將 Discord 語音頻道即時變成字幕、翻譯、可搜尋記錄及可重播的獨立聲軌，
> 全部在你的 Windows 電腦本機處理。

[English](#english) · [繁體中文](#繁體中文)

**Discord voice channel → speaker-aware captions → translation → recording & export**

Parrot is a self-hosted web app for Discord voice conversations. Connect your own Discord
bot, choose a server and voice channel in the dashboard, and Parrot shows each speaker's
Discord username, avatar, speaking status, captions, and recording on a separate track.
Everything is controlled from the browser; no slash commands are required.

用戶只需連接自己的 Discord Bot，再從控制台選擇伺服器及語音頻道。Parrot 會按
Discord 用戶分開顯示名稱、頭像、說話狀態、即時字幕及錄音聲軌。所有操作都在
瀏覽器完成，毋須使用 Discord 指令。

### Why Parrot?

- **Made for Discord:** preserves each speaker's Discord identity instead of mixing everyone together.
- **Fast live reading:** near-real-time Whisper captions in a WhatsApp-style room and a six-person 16:9 focus view.
- **Your choice of translation:** Azure Translator, Google Cloud Translation, or a local LM Studio model.
- **Useful after the call:** replay individual segments or tracks and export TXT, SRT, CSV, or JSON transcripts.
- **Local-first privacy:** transcripts stay in local SQLite; audio is saved only when recording is switched on.

### 快速了解

- **專為 Discord 而設：** 每位說話者保留自己的 Discord 名稱、頭像及獨立聲軌。
- **即時易讀：** WhatsApp 風格字幕房及最多六人的 16:9 大字模式。
- **翻譯方式自由選擇：** 支援 Azure、Google Cloud，亦可使用本機 LM Studio。
- **對話後仍然有用：** 可重播片段或聲軌，並匯出 TXT、SRT、CSV 或 JSON。
- **私隱優先：** 字幕保存在本機 SQLite；只有主動開啟錄音時才會保存音訊。

This project is designed for a trusted local network. It is not a hosted service, and it
must not be exposed directly to the public internet.

> **Important:** You must invite your bot to a Discord server before Parrot can see or join
> its voice channels. Parrot does not request the Discord Administrator permission.

## Product tour

The screenshots below use fictional names, avatars, conversations, recordings, and metrics.
No real Discord account or private conversation is included in this repository.

### Live caption room

Follow each Discord speaker in a WhatsApp-style room with live transcription, translation,
speaker status, and replayable audio segments.

![Parrot live caption room](docs/screenshots/caption-room.jpg)

### Control dashboard

Connect your bot, choose a voice channel, select Whisper and translation providers, and
monitor the active session from one screen.

![Parrot control dashboard](docs/screenshots/dashboard.jpg)

### Six-speaker focus view

Display up to six active speakers in a 16:9 layout designed for a dedicated monitor or stream.

![Parrot six-speaker focus view](docs/screenshots/focus-view.jpg)

### Multitrack recording studio

Preview individual speaker tracks, move through the recording timeline, and export the session.

![Parrot multitrack recording studio](docs/screenshots/recording-studio.jpg)

### Searchable session history

Review active and completed sessions, replay recordings, and export TXT, SRT, CSV, or JSON.

![Parrot session history](docs/screenshots/session-history.jpg)

## English

### What is included

- Web-based bot token setup, guild/channel selection, start, stop, and reconnect controls.
- Per-user Discord PCM, avatar, username, speaking state, transcription state, and track.
- Rolling Whisper captions with provisional updates and final message revisions.
- Language memory for Cantonese, Mandarin, and English, stored by Discord user ID.
- Three translation backends: Azure Translator, Google Cloud Translation, or local LM Studio.
- Translation only after a final utterance, visible-window prioritisation, cache, and retry.
- Chat room, six-speaker 16:9 focus mode, dashboard, history, privacy, and recording studio.
- Optional segmented recordings, per-track preview/download, complete mixed WAV download.
- JSON, CSV, SRT, and TXT transcript exports with wall-clock or recording-duration timestamps.
- SQLite WAL persistence, WebSocket live updates, structured logs, and resource metrics.
- English-only UI for a consistent public release. Transcript and translation content keep their original languages.

### Current product scope

| Item | Supported scope |
|---|---|
| Host | Native Windows 10/11 |
| Browser | Current Chrome, Edge, Firefox, or Safari on the same trusted LAN |
| Discord | One active guild/voice channel per Parrot instance |
| Participants | Designed for 5–10 channel members and 1–3 simultaneous speakers |
| Transcription | faster-whisper Large v3, Large v3 Turbo, or Cantonese Turbo 16 |
| Translation | Azure Translator, Google Cloud Translation, or LM Studio OpenAI-compatible API |
| Storage | Local SQLite; audio is saved only when recording is explicitly enabled |
| Authentication | Shared viewer code plus a separate administrator password |
| Deployment | Local/LAN only; one backend writer process |

### Requirements

Required:

- Windows 10 or 11.
- Python 3.11. Python 3.12 is accepted by the package, but the setup script uses 3.11.
- Node.js 20 or newer and pnpm.
- Git.
- FFmpeg available on `PATH`.
- A Discord application with a bot.

Recommended for Whisper:

- NVIDIA GPU with current drivers and CUDA-compatible runtime.
- 8 GB VRAM for Turbo or cloud translation; 12 GB or more when Whisper and a local LLM
  share the GPU.
- At least 16 GB system RAM and 10 GB free disk space.

The current transcriber is configured for CUDA. CPU-only transcription is not an advertised
release target yet. Azure or Google translation is recommended on lower-VRAM systems.

### 1. Install

Clone the repository and open PowerShell in its folder:

```powershell
git clone https://github.com/chaosq3q/parrot-discord-transcriber.git
cd parrot-discord-transcriber
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\setup.ps1
```

The setup script creates `.venv`, installs Python and web dependencies, builds the frontend,
creates `.env`, prepares local data directories, and writes a hardware report to
`reports/system-report.json`.

If an old project `.venv` points to a removed Python installation, the setup script validates
it and safely rebuilds that project-local environment.

### 2. Configure local access

Open `.env` and replace all three placeholder credentials:

```dotenv
PARROT_VIEWER_CODE=use-a-private-code-at-least-8-characters
PARROT_ADMIN_PASSWORD=use-a-different-password-at-least-12-characters
PARROT_SESSION_SECRET=use-a-long-random-value-at-least-32-characters
```

Do not add `.env` to Git. Parrot rejects the example credentials at startup.

### 3. Create and invite the Discord bot

In the Discord Developer Portal:

1. Create or open an application, add a Bot, and copy its token.
2. In OAuth2 URL Generator select the `bot` scope.
3. Grant `View Channels` and `Connect`.
4. Add `Send Messages` and `Embed Links` only if you want channel notices.
5. Invite the bot to the server. A bot cannot join a server before an owner installs it.
6. Keep the normal Guilds and Guild Voice States events available.
7. Presence, Server Members, and Message Content privileged intents are not required for
   the standard setup.

Do not grant Administrator. When connected to voice, Parrot keeps self-deaf off so audio
can be received and self-mute on because it does not transmit audio.

### 4. Start Parrot

```powershell
.\scripts\start.bat
```

The browser opens at [http://127.0.0.1:8765](http://127.0.0.1:8765). Sign in as administrator,
open **Dashboard**, paste the Discord bot token, and connect. The token is sent only to the
local backend, saved in `.env`, and never returned to the browser.

Stop safely with:

```powershell
.\scripts\stop.bat
```

Stopping from the dashboard finishes the final segment and leaves the Discord voice channel.
The script also removes temporary audio. It does not stop LM Studio unless you started and
manage LM Studio separately.

### 5. Install and enable a Whisper model

The Dashboard contains a model installation centre. Every model shows one of:
**Not installed**, **Downloading**, **Installed**, or **Failed**.

1. Stop any active Discord session.
2. Click **Download** beside one model and keep Parrot running.
3. Wait for **Installed**.
4. Select the model, enable Whisper, then click **Verify and save**.

| Dashboard model | Upstream model | Suggested use |
|---|---|---|
| Whisper Large v3 | `Systran/faster-whisper-large-v3` | Highest-fidelity baseline |
| Whisper Large v3 Turbo | `mobiuslabsgmbh/faster-whisper-large-v3-turbo` | Lower latency |
| Cantonese Turbo 16 | `ylpeter/faster-whisper-large-v3-turbo-cantonese-16` | Cantonese-focused test option |

Standard models use the Hugging Face user cache. The Cantonese model defaults to
`models/faster-whisper-large-v3-turbo-cantonese-16`. Model weights and caches are ignored by
Git. Downloads are large and may take several minutes. Review each upstream model card and
licence before redistribution.

An existing Cantonese CTranslate2 model can be reused:

```dotenv
PARROT_WHISPER_CANTONESE_MODEL_PATH=C:/absolute/path/to/the/model
```

The folder must contain `config.json`, `model.bin`, and `tokenizer.json`, or be a Hugging Face
cache root containing `refs/main` and `snapshots/<revision>`.

### 6. Choose one translation provider

Translation is optional. Original Whisper text continues even when translation is unavailable.
The Dashboard displays an explicit setup warning when the selected provider is incomplete.

#### Azure Translator

Create a Microsoft Translator resource, then enter its API key and resource region in the
Dashboard. Parrot verifies the credentials before saving. Only final transcript text is
sent to Azure when translation is enabled.

#### Google Cloud Translation

Enable Cloud Translation in a Google Cloud project and create an API key with appropriate
restrictions. Enter it in the Dashboard and verify. Billing, quotas, and free allowances are
controlled by Google and can change; check the provider console before use.

#### LM Studio

1. Install LM Studio and download a small instruction model such as Qwen.
2. Load the model.
3. Start the Local Server, normally at `http://127.0.0.1:1234`.
4. Copy the exact loaded model ID into the Dashboard.
5. Click **Verify and save**.

Parrot calls the OpenAI-compatible `/v1/models` and `/v1/chat/completions` endpoints. LM
Studio translation is private but normally slower than specialised Azure/Google translation.

API keys, the Discord token, and access credentials are never stored in SQLite, logs, model
prompts, or the frontend bundle.

### 7. Use the application

1. In Dashboard choose a server and accessible voice channel.
2. Optionally enable segmented recording.
3. Click **Join and start**.
4. Open **Captions** for the chat view or **Focus** for up to six large speaker panels.
5. Each viewer can independently choose target language, original/translation visibility,
   pinyin display, speaker filtering, and auto-scroll.
6. Stop and save to History, or stop and delete the entire session.

Short sounds below one second are discarded. Translation starts only for a final message, not
for every provisional word. The room virtualises older messages to avoid unbounded rendering.

### Pages

| Route | Purpose |
|---|---|
| `/room` | Live WhatsApp-style captions, member list, language and display controls |
| `/focus` | 16:9 large-text view, maximum six active speaker cards |
| `/dashboard` | Discord control, models, translation providers, queues, GPU/CPU/RAM, API usage |
| `/recordings` | Per-speaker tracks, preview, downloads, and time display mode |
| `/history` | Saved sessions, transcript/audio playback, export, and delete |
| `/privacy` | Retention explanation and speaker transcription opt-out |

### Data, privacy, and exports

- Database: `data/database/parrot.db`
- Rotating logs: `data/logs/`
- Saved recordings: `data/recordings/`
- Temporary inference audio: `data/temporary_audio/`
- Speaker language counts: `data/speaker_languages.json`
- Default stopped-session retention: 30 days.
- Opted-out users are discarded immediately after Discord user identification.
- Raw audio is not written unless recording or explicit debug recording is enabled.
- Deleting a session removes its transcript records and associated recordings.

Exports are available to administrators:

- JSON: structured session and segment data.
- CSV: table-oriented transcript.
- SRT: subtitle timeline.
- TXT: complete transcript using local clock time or recording-duration time.
- WAV: complete mixed recording.
- Speaker track: one participant's saved track.

### Important `.env` settings

| Variable | Default | Meaning |
|---|---|---|
| `PARROT_WHISPER_MODEL` | `large-v3` | Selected model ID |
| `PARROT_ENABLE_WHISPER` | `false` | Can also be enabled safely from Dashboard |
| `PARROT_WHISPER_COMPUTE_TYPE` | `int8_float16` | faster-whisper CUDA compute type |
| `PARROT_TRANSLATION_PROVIDER` | `lm_studio` | `azure`, `google`, or `lm_studio` |
| `PARROT_TRANSLATION_CONCURRENCY` | `2` | Translation workers, limited to 1–4 |
| `PARROT_MIN_SEGMENT_MS` | `1000` | Ignore shorter speech |
| `PARROT_TRANSLATION_SILENCE_MS` | `3000` | Silence before a final translation checkpoint |
| `PARROT_END_SILENCE_MS` | `10000` | Silence before closing the chat message |
| `PARROT_MAX_SEGMENT_MS` | `30000` | Maximum segment duration |
| `PARROT_ALLOWED_SOURCE_LANGUAGES` | `yue,zh,en` | Restricts language selection |
| `PARROT_RETENTION_DAYS` | `30` | Local retention period |

See `.env.example` for the complete list.

### Troubleshooting

**The bot is connected but hears nothing**

- Confirm it joined the same voice channel.
- Grant View Channels and Connect.
- Do not server-deafen the bot.
- Check `data/logs/backend.stderr.log` for voice-receive compatibility errors.

**A Whisper model stays “Not installed”**

- Stop the current voice session and retry Download.
- Check disk space and internet access.
- Re-run `.\scripts\setup.ps1` if faster-whisper is missing.
- For a manually supplied model, verify the three required CTranslate2 files.

**Whisper is installed but captions do not start**

- Enable Whisper in Dashboard and save.
- Confirm an NVIDIA GPU/driver is visible in Dashboard or `reports/system-report.json`.
- Inspect the backend log for CUDA library or out-of-memory errors.

**Translation is queued or unavailable**

- Azure/Google: verify key, region, quota, and billing status.
- LM Studio: start the server, load the exact configured model ID, then verify again.
- Under VRAM pressure Parrot intentionally pauses translation so transcription stays live.

**The browser cannot connect from another LAN device**

- Allow TCP port 8765 in Windows Firewall only for the trusted private network.
- Visit `http://HOST_COMPUTER_IP:8765`.
- Never port-forward this service to the internet.

### Development and release checks

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
pnpm test:web
pnpm build
.\scripts\check_release.ps1
```

These checks run locally only when you start them manually; this repository does not use
GitHub Actions or deploy Parrot to the public internet.
Runtime data, secrets, local models, recordings, databases, reports, agent notes, and all
Markdown files except this README are excluded from release.

Backend development:

```powershell
.\.venv\Scripts\python.exe -m uvicorn parrot_caption.main:app --reload --port 8765
```

Frontend development:

```powershell
pnpm dev
```

### Architecture and known limitations

```text
Discord voice
  -> per-user PCM and segmentation
  -> priority Whisper queue
  -> SQLite revisions
  -> on-demand translation queue
  -> REST/WebSocket API
  -> React web application
```

- `discord-ext-voice-recv` is an alpha dependency pinned to a tested version. Discord changes
  can require an adapter update.
- “Streaming Whisper” means rolling windows, provisional text, and final revisions; it is not
  native token streaming.
- The website uses shared local credentials rather than Discord OAuth.
- Only one application instance may write to SQLite.
- Public-internet deployment, CPU-only Whisper, multi-bot orchestration, and high-availability
  operation are outside the current release scope.

## 繁體中文

### 這是甚麼？

Parrot 會用你自己的 Discord Bot 加入語音頻道，按 Discord 使用者分開收音，
以 Whisper 產生近即時字幕，再按需要使用 Azure、Google 或本機 LM Studio 翻譯。
所有控制都在 Web 完成，不需要 slash command。聊天室、16:9 大字模式、歷史、
分軌錄音、重播、下載及匯出已整合在同一個程式。

### 最快安裝流程

1. 安裝 Python 3.11、Node.js 20+、pnpm、Git、FFmpeg 及 NVIDIA 驅動。
2. Clone repository，在 PowerShell 執行：

   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\scripts\setup.ps1
   ```

3. 打開 `.env`，更換 viewer code、admin password、session secret 三項預設值。
4. 在 Discord Developer Portal 建立 Bot，以 `bot` scope 邀請入伺服器；只需
   View Channels、Connect，通知功能才需要 Send Messages、Embed Links。
5. 執行 `.\scripts\start.bat`，以管理員密碼登入
   [http://127.0.0.1:8765](http://127.0.0.1:8765)。
6. 在控制台貼上 Bot token。Token 只保存在本機 `.env`。
7. 在「模型與翻譯服務」按 Download 安裝 Whisper；完成後選擇模型、開啟
   Whisper，再按「驗證並保存」。
8. 選擇 Azure、Google 或 LM Studio 其中一種翻譯方式。沒有翻譯服務亦可只用原文。
9. 選擇 Bot 已加入的伺服器及語音頻道，按「加入並開始」。
10. 完成後在控制台停止並保存，最後可執行 `.\scripts\stop.bat`。

### 模型及翻譯狀態

控制台會列出三款 Whisper 模型的實際安裝狀態，並提供下載及上游模型來源連結。
下載失敗可以重試；進行 Discord session 時會禁止下載或切換，避免破壞即時轉錄。
Whisper 開關亦可直接在控制台保存，不需要手動修改環境變數再重啟。

翻譯供應商未完成設定時，介面會明確顯示欠缺 API key、LM Studio server 未開、
或指定模型未載入。所有 provider 保存前都會做連線驗證。雲端翻譯只會收到已完成、
需要翻譯的字幕文字；Discord token、API key、密碼及原始音訊不會送入翻譯 prompt。

### 私隱及使用限制

- 只應在可信任 LAN 使用，不可直接公開到互聯網。
- 原始音訊預設不落盤；只有明確開啟錄音才會保存。
- 每次開始前應通知頻道內所有成員正在轉錄及保存期限。
- 管理員可將指定 Discord 成員設為不收音、不轉錄。
- 預設保存 30 日，可刪除整個 session；相關錄音會一併刪除。
- `.env`、模型、資料庫、字幕、錄音、日誌及內部 agent 文件已由 `.gitignore` 排除。

完整硬件要求、Provider 設定、路徑、環境變數、故障排查及開發指令請參閱上面的
[English guide](#english)；公開版本的操作介面統一使用 English，字幕及翻譯內容不受介面語言影響。

## Licence

Parrot source code is released under the [MIT License](LICENSE). Discord, Whisper,
faster-whisper, LM Studio, cloud translation services, and downloadable model weights are
third-party products with their own terms and licences. Discord is a trademark of Discord
Inc.; Parrot is an independent open-source project and is not affiliated with or endorsed
by Discord Inc.
