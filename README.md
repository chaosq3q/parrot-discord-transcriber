<img src="apps/web/public/parrot.svg" width="72" height="72" alt="Parrot">

# Parrot（鸚鵡）— Discord Live Captions & Recorder

> Turn a Discord voice channel into live captions, translations, searchable history,
> and replayable speaker tracks — directly on your Windows PC.
>
> 將 Discord 語音頻道即時變成字幕、翻譯、可搜尋記錄及可重播的獨立聲軌，
> 在 Windows 電腦運行，可選本機或雲端模型。

[English](#english) · [繁體中文](#繁體中文)

**Discord voice channel → speaker-aware captions → translation → recording & export**

Parrot is a self-hosted web app for Discord voice conversations. Connect your own Discord
bot, choose a server and voice channel in **Live**, and Parrot shows each speaker's
Discord username, avatar, speaking status, captions, and recording on a separate track.
All controls are in the browser. No slash commands are required.

用戶只需連接自己的 Discord Bot，再從 **Live** 選擇伺服器及語音頻道。Parrot 會按
Discord 用戶分開顯示名稱、頭像、說話狀態、即時字幕及錄音聲軌。所有操作都在
瀏覽器完成，毋須使用 Discord 指令。

### Why Parrot?

- **Made for Discord:** preserves each speaker's Discord identity instead of mixing everyone together.
- **Choose your transcriber:** OpenAI `gpt-live-transcribe` realtime streaming, `gpt-transcribe` phrase-based captions, or local Whisper, in a WhatsApp-style room and a six-person focus view.
- **Your choice of translation:** OpenAI, Azure Translator, Google Cloud Translation, or a local LM Studio model.
- **Conversation tools:** generate summaries and action items from saved captions using your own OpenAI API key.
- **Useful after the call:** replay individual segments or tracks and export TXT, SRT, CSV, or JSON transcripts.
- **Local-first privacy:** transcripts stay in local SQLite; audio is saved only when recording is switched on.

### 快速了解

- **專為 Discord 而設：** 每位說話者保留自己的 Discord 名稱、頭像及獨立聲軌。
- **轉錄選擇：** OpenAI `gpt-live-transcribe` 即時串流、`gpt-transcribe` 逐段轉錄或本機 Whisper，配合字幕房及大字模式。
- **翻譯方式自由選擇：** 支援 OpenAI、Azure、Google Cloud，亦可使用本機 LM Studio。
- **對話整理：** 接入自己的 OpenAI API Key，從字幕產生對話摘要及待辦事項。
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

Read captions by speaker, switch languages and replay individual clips. The status under
the channel name shows the size of the WAV files and the number of caption clips.
Click it to check the most recent audio write.

![Parrot live caption room](docs/screenshots/caption-room.jpg)

### Settings and health

Connect your bot in **Settings → Discord** and select transcription and translation
providers in **Models**. Open **Health** to check system usage and queues.

![Parrot system health](docs/screenshots/dashboard.jpg)

### Six-speaker focus view

Display up to six active speakers in a 16:9 layout designed for a dedicated monitor or stream.

![Parrot six-speaker focus view](docs/screenshots/focus-view.jpg)

### Multitrack recording studio

Open **History → Tracks** to replay clips. Administrators can download the original
per-speaker WAV backups after a session ends, even when no captions were generated.

![Parrot multitrack recording studio](docs/screenshots/recording-studio.jpg)

### Searchable session history

Review active and completed sessions, replay recordings, and export TXT, SRT, CSV, or JSON.

![Parrot session history](docs/screenshots/session-history.jpg)

## English

### Quick Qwen3-ASR experiment

For a standalone command-line microphone subtitle and speed test for
`Qwen/Qwen3-ASR-0.6B` and `Qwen/Qwen3-ASR-1.7B`, see
[`scripts/qwen_asr_cli.py`](scripts/qwen_asr_cli.py). It is intentionally kept separate
from Parrot's existing Whisper runtime.

#### Qwen3-ASR prototype plan

Qwen3-ASR supports Cantonese, including Hong Kong Cantonese, plus English and Mandarin.
The prototype has two modes: the default Transformers `chunk` mode refreshes rolling
captions from the microphone, while `vllm` uses Qwen's official streaming state API.
Qwen currently documents true streaming as vLLM-only.

Qwen recommends Python 3.12, and its package supports Python 3.9+. This machine has Python
3.11 available, so use a separate Python 3.11 environment here to avoid changing Parrot's
existing environment:

```powershell
py -3.11 -m venv .venv-qwen
& .\.venv-qwen\Scripts\python.exe -m pip install -U pip
& .\.venv-qwen\Scripts\python.exe -m pip install torch==2.10.0 --index-url https://download.pytorch.org/whl/cu128
& .\.venv-qwen\Scripts\python.exe -m pip install -U qwen-asr sounddevice soundfile opencc-python-reimplemented
```

The GPU setup above is the tested path on the current Windows RTX 4070 machine
(`torch 2.10.0+cu128`). The optional `qwen-asr[vllm]` backend is only needed for
Qwen's official true-streaming API; on Windows it may require a compatible vLLM wheel
or a Linux/Docker environment, while the default GPU Transformers chunk mode works
without it.

Try live captions with either model:

```powershell
& .\.venv-qwen\Scripts\python.exe scripts\qwen_asr_cli.py live --model 0.6B --language Cantonese --traditional
& .\.venv-qwen\Scripts\python.exe scripts\qwen_asr_cli.py live --model 1.7B --language Cantonese --traditional
```

Compare warm inference speed on the same WAV recording:

```powershell
& .\.venv-qwen\Scripts\python.exe scripts\qwen_asr_cli.py benchmark `
  --audio data\qwen-test.wav --models 0.6B 1.7B --language Cantonese --runs 3
```

The benchmark reports model load time, average latency, real-time factor (below `1.0`
means faster than real time), detected language, and a sample transcript. Start with
the 0.6B model, then use the identical audio and settings for the 1.7B comparison.
Tune `--rms-threshold` if the microphone is too quiet/noisy. If rolling chunks feel too
slow, install `qwen-asr[vllm]` on a supported NVIDIA/CUDA setup and add `--backend vllm`.

### What is included

- Web-based bot token setup, guild/channel selection, start, stop, and reconnect controls.
- Per-user Discord PCM, avatar, username, speaking state, transcription state, and track.
- Rolling Whisper captions with provisional updates, or OpenAI cloud transcription without local model weights.
- Language memory for Cantonese, Mandarin, and English, stored by Discord user ID.
- Four translation backends: OpenAI, Azure Translator, Google Cloud Translation, or local LM Studio.
- Administrator-only OpenAI connection settings, session summaries, and action-item extraction.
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
| Transcription | OpenAI `gpt-live-transcribe` / `gpt-transcribe`, or local faster-whisper Large v3, Large v3 Turbo, or Cantonese Turbo 16 |
| Translation | OpenAI Responses API, Azure Translator, Google Cloud Translation, or LM Studio OpenAI-compatible API |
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

Local Whisper is configured for CUDA. OpenAI transcription does not load Whisper or require
a local GPU; it requires an OpenAI API key, network access, and available API balance.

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
open **Settings → Discord**, paste the Discord bot token, and connect. The token is sent only to the
local backend, saved in `.env`, and never returned to the browser.

Stop safely with:

```powershell
.\scripts\stop.bat
```

Choosing **End** in Live finishes the final segment and leaves the Discord voice channel.
The script also removes temporary audio. It does not stop LM Studio unless you started and
manage LM Studio separately.

### 5. Install and enable a Whisper model

**Settings → Models** shows the installation status for each model. Possible states are
**Not installed**, **Downloading**, **Installed**, or **Failed**.

1. Stop any active Discord session.
2. Click **Download** beside one model and keep Parrot running.
3. Wait for **Installed**.
4. Select the model, enable Whisper, then click **Verify and save**.

| Whisper model | Upstream model | Suggested use |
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
The Models tab displays an explicit setup warning when the selected provider is incomplete.

#### OpenAI

1. In **Settings → OpenAI**, enter your project API key, and choose a
   model for summaries and action items (default `gpt-4.1-mini`). Click **Verify and save OpenAI**. Verification
   makes a small billed test request; a failed test keeps your previous settings.
2. To replace local Whisper, stop any active session, choose **OpenAI · cloud** under
   **Transcription provider**, then select a **Transcription model** and save:
   - `gpt-live-transcribe`: one persistent Realtime WebSocket per speaker. PCM streams
     after the local speech threshold (250 ms by default); incremental captions appear
     while speech continues. The configured end-of-speech silence (10 seconds by default)
     commits the utterance. Short pauses keep updating the same caption. Continuous speech
     has a separate 120-second limit, configured by `PARROT_REALTIME_MAX_SEGMENT_MS`.
     Each turn includes the speaker's language hint and previous text as context.
   - `gpt-transcribe`: phrase-based upload after about one second of silence or eight
     seconds of audio. Text waits for the file request to finish.

   The realtime **Streaming delay** selector supports `minimal`, `low`, `medium`,
   `high`, and `xhigh`. `low` is the default. Earlier captions provide less context;
   benchmark latency and accuracy with your actual audio. No Whisper model is loaded
   or downloaded in either OpenAI mode. Audio is sent to OpenAI even when recording
   is disabled. The first audio request checks transcription access; key verification
   tests text access. A failed realtime connection is shown explicitly; it never
   silently switches back to phrase-based upload. Stop and restart captions to reconnect.

   Open **Health** in Live or Settings to check the transcription and translation models. Translation waits for final captions. Realtime usage
   is recorded per completed audio turn, rather than per individual PCM packet.
3. For live translation, select **OpenAI** in **Live translation provider**, choose a
   translation model, and click **Verify and save settings**. The default is `gpt-6-luna`
   with reasoning disabled. Only final caption text, language, and glossary/context
   are sent by the translation step. Transcription is configured independently.
4. For a summary or action items, open **History**, select a session and choose **AI tools**. Choose the
   output language and click **Generate summary** or **Extract action items**. These
   actions work independently of the selected live translation provider.

The assistant uses every final caption in the session, including older captions and
manual corrections, up to 120,000 characters including speaker names and timestamps.
It never silently truncates a session. The transcript is sent to OpenAI only on demand
for these tools; API requests use `store: false`. Results are AI-generated and should
be checked. Use **Copy** or **Download TXT** to keep them; results are not automatically
saved and disappear when the session panel is closed.

Keys are saved only in the backend's local `.env`, never returned by configuration
endpoints or saved in browser storage. Blank key input keeps the existing key;
**Remove key** clears it. API calls and reported token usage appear in the API usage
ledger. OpenAI billing, access, and data-retention policies still apply.

#### Azure Translator

Create a Microsoft Translator resource, then enter its API key and resource region in
**Settings → Models**. Parrot verifies the credentials before saving. Only final transcript text is
sent to Azure when translation is enabled.

#### Google Cloud Translation

Enable Cloud Translation in a Google Cloud project and create an API key with appropriate
restrictions. Enter it in **Settings → Models** and verify. Billing, quotas, and free allowances are
controlled by Google and can change; check the provider console before use.

#### LM Studio

1. Install LM Studio and download a small instruction model such as Qwen.
2. Load the model.
3. Start the Local Server, normally at `http://127.0.0.1:1234`.
4. Copy the exact loaded model ID into **Settings → Models**.
5. Click **Verify and save**.

Parrot calls the OpenAI-compatible `/v1/models` and `/v1/chat/completions` endpoints. LM
Studio translation is private but normally slower than specialised Azure/Google translation.

API keys, the Discord token, and access credentials are never stored in SQLite, logs, model
prompts, or the frontend bundle.

### 7. Use the application

1. Open **Live** and choose a server and voice channel.
2. Select **Record audio** if you want to keep the audio. Recording is off by default.
3. Click **Join and start**. If recording is on, check that the WAV size grows as people speak.
   **Waiting for audio** means no new audio has been confirmed. After 15 seconds without
   another write, the indicator turns amber. This can also happen during silence.
4. Switch between **Conversation** and **Focus**. Use **Display settings** for original
   captions, translations, timestamps, pinyin, font size and auto-scroll.
5. Click **End** to check the counts. Choose **End and save to History** to retain
   captions and audio. The final result lists verified files and flags missing audio.
   **End and discard** deletes the entire session, including its WAV backups.

Translation starts once a caption is final and meets the minimum duration.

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
- When recording is on, received Discord audio is also saved directly to
  `data/recordings/<session-id>/backup/discord-<user-id>.wav` before transcription.
  Each WAV contains one speaker's received audio. Gaps without packets are omitted.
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
- WAV files include a mix of the saved caption clips and separate per-speaker backups. The mix excludes audio without caption clips.
- Speaker track: one participant's saved track.

### Important `.env` settings

| Variable | Default | Meaning |
|---|---|---|
| `PARROT_WHISPER_MODEL` | `large-v3` | Selected model ID |
| `PARROT_ENABLE_WHISPER` | `false` | Can also be enabled safely from Settings |
| `PARROT_WHISPER_COMPUTE_TYPE` | `int8_float16` | faster-whisper CUDA compute type |
| `PARROT_TRANSLATION_PROVIDER` | `lm_studio` | `openai`, `azure`, `google`, or `lm_studio` |
| `PARROT_OPENAI_API_KEY` | empty | OpenAI project API key; configure from Settings |
| `PARROT_OPENAI_MODEL` | `gpt-4.1-mini` | Responses API model for summaries and action items |
| `PARROT_OPENAI_TRANSLATION_MODEL` | `gpt-6-luna` | Responses API model for live translation. GPT-6 Luna runs with reasoning disabled. |
| `PARROT_TRANSCRIPTION_PROVIDER` | `whisper` | `whisper` for local inference or `openai` for cloud speech to text |
| `PARROT_OPENAI_TRANSCRIPTION_MODEL` | `gpt-live-transcribe` | `gpt-live-transcribe` for realtime, or `gpt-transcribe` for phrase uploads |
| `PARROT_OPENAI_REALTIME_DELAY` | `low` | `minimal`, `low`, `medium`, `high`, or `xhigh`; trades caption delay for context |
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

- Enable Whisper in Settings → Models and save.
- Confirm an NVIDIA GPU/driver is visible in Settings → Health or `reports/system-report.json`.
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
以本機 Whisper 或 OpenAI 語音 API 產生字幕，再按需要使用 OpenAI、Azure、Google 或本機 LM Studio 翻譯。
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
6. 在 **Settings → Discord** 貼上 Bot token。Token 只保存在本機 `.env`。
7. 在 **Settings → Models** 按 Download 安裝 Whisper；完成後選擇模型、開啟
   Whisper，再按「驗證並保存」。
8. 選擇 OpenAI、Azure、Google 或 LM Studio 其中一種翻譯方式。沒有翻譯服務亦可只用原文。
9. 在 **Live** 選擇伺服器及語音頻道。如需錄音，勾選 **Record audio** 後按 **Join and start**。有人說話時，留意頻道名稱下的 WAV 檔案大小有否增加。
10. 按 **End** 檢查錄音及字幕數量，選擇 **End and save to History**。管理員可以在 **History → Tracks** 下載每位說話者的 WAV 備份。最後可執行 `.\scripts\stop.bat`。

### 模型及翻譯狀態

在 **Settings → OpenAI**，可輸入自己的 API Key、模型 ID 及驗證保存。
Key 只保存在本機後端 `.env`；留空沿用，亦可移除。驗證會發出一個小型計費請求。
如要取代 Whisper，停止 session 後，將 **Transcription provider** 改為 **OpenAI · cloud**
並選擇轉錄模型保存。`gpt-live-transcribe` 會按說話者獨立建立 Realtime WebSocket，
持續傳送音訊並顯示增量字幕；停頓約 0.6 秒後確認整句，再交畀翻譯。
可選 `minimal` 至 `xhigh` 延遲，預設 `low`。`gpt-transcribe` 則保留原有一秒停頓／
八秒一段的上傳模式。在 **Health** 可查看實際轉錄及翻譯模型。
不載入 Whisper；即使錄音保存已關閉，音訊仍會傳送到 OpenAI 並計費。要比較粵語、中英夾雜的效果，
請使用同一段對話測試，不能只憑模型名稱斷定哪個更準。
歷史記錄展開後可選擇粵語／繁體中文／英文／日文，按掣產生整段對話的摘要或待辦事項，
包括較早字幕及手動修正。這些工具與即時翻譯 provider 獨立運作；只有按掣時才會將
該 session 的完整 final 字幕（連說話者及時間）送到 OpenAI。上限為 120,000 字元，
超出時會提示而不會默默截斷。結果不會自動保存，關閉面板前請複製或下載 TXT。

**Settings → Models** 會列出三款 Whisper 模型的實際安裝狀態，並提供下載及上游模型來源連結。
下載失敗可以重試；進行 Discord session 時會禁止下載或切換，避免破壞即時轉錄。
Whisper 開關亦可直接在 **Settings → Models** 保存，不需要手動修改環境變數再重啟。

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

### Personal Qwen on Windows

Select Personal Qwen in Settings → Models before joining. Set PARROT_TRANSCRIPTION_PROVIDER=personal-qwen,
PARROT_QWEN_PYTHON to the Python executable of the personal STT environment (torch 2.7.0+cu128,
transformers 4.57.6, qwen-asr 0.0.6) and PARROT_QWEN_MODEL_PATH to the full local checkpoint.
The persistent scripts/rstt_qwen_sidecar.py worker runs BF16 plus scripts/personal_graph.py
on CUDA device 0. Weights remain outside this repository. No audio fallback to cloud ASR.

This uses Parrot's existing per-speaker rolling provisional snapshots, then the complete
segment on silence, maximum duration or flush. It is not vLLM stateful streaming.
Language hints take priority over PARROT_DEFAULT_SOURCE_LANGUAGE (yue for Cantonese).
Translation remains independently configured and may send final text to a cloud provider.
Stop the active session before switching back to Whisper or OpenAI.
