# ElevenLabs Complete MCP Server

**Stop manually generating voice audio for every project.**

Every time you need audio, you open the ElevenLabs dashboard, paste text, pick a voice, wait, download, rename the file. For every. single. clip. This server puts the entire ElevenLabs API directly in your AI assistant so you never touch the dashboard again.

## What it does

| Tool | Description |
|------|-------------|
| `text_to_speech` | Convert text to speech, returns base64 MP3 |
| `text_to_speech_stream` | Stream TTS for long-form content |
| `get_audio_url` | Get audio from history by item ID |
| `list_voices` | List all available voices |
| `get_voice` | Get details for a specific voice |
| `add_voice` | Add a new voice from audio samples |
| `edit_voice` | Edit voice name, description, labels |
| `delete_voice` | Delete a voice from your library |
| `get_default_voice_settings` | Get default stability/similarity settings |
| `create_voice_clone` | Instant voice clone from audio samples |
| `speech_to_speech` | Convert audio from one voice to another |
| `create_project` | Create an audio project (audiobooks, podcasts) |
| `list_projects` | List all audio projects |
| `add_chapter` | Add a chapter to a project |
| `get_project_snapshots` | Get rendered audio snapshots for a project |
| `create_dub` | Dub a video to another language |
| `get_dub_status` | Check dubbing job status |
| `get_dubbed_file` | Download completed dubbed audio/video |
| `get_user_info` | Account info and usage stats |
| `get_subscription_info` | Credits remaining, quota, tier |
| `list_models` | List all available TTS models |
| `get_model` | Get details for a specific model |

## Setup

1. Get your ElevenLabs API key from [elevenlabs.io](https://elevenlabs.io)
2. Set `ELEVENLABS_API_KEY` in your MCP environment
3. Start generating

## Use cases

- Generate voiceovers for videos without leaving your AI chat
- Clone a voice from a podcast clip and use it for content production
- Dub YouTube videos to Spanish, French, or Japanese in one command
- Convert your recorded voice to sound like a professional narrator
- Build an entire audiobook project and export chapters

---

Built with the [MCPize](https://mastermindshq.business) agent pipeline.
