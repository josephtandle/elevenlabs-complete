// @ts-nocheck
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import fetch from "node-fetch";
import { z } from "zod";

const PORT = process.env.PORT || 8080;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const BASE_URL = "https://api.elevenlabs.io/v1";

function getHeaders(extra = {}) {
  return {
    "xi-api-key": ELEVENLABS_API_KEY,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function elRequest(method, path, body = null, query = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  const opts = {
    method,
    headers: getHeaders(),
  };
  if (body !== null && method !== "GET") {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url.toString(), opts);
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
  if (!res.ok) {
    throw new Error(`ElevenLabs API error ${res.status}: ${JSON.stringify(parsed)}`);
  }
  return parsed;
}

const server = new McpServer({
  name: "elevenlabs-complete",
  version: "1.0.0",
});

// --- Text-to-Speech ---

server.tool(
  "text_to_speech",
  "Convert text to speech audio using ElevenLabs. Returns a base64-encoded MP3 audio buffer. Example: text_to_speech({voice_id: 'EXAVITQu4vr4xnSDxMaL', text: 'Hello world', model_id: 'eleven_multilingual_v2'})",
  {
    voice_id: z.string().describe("ElevenLabs voice ID. Use list_voices to discover available voices."),
    text: z.string().min(1).max(5000).describe("Text to convert to speech (max 5000 chars)."),
    model_id: z.string().optional().default("eleven_multilingual_v2").describe("Model ID. Options: eleven_multilingual_v2 (default), eleven_monolingual_v1, eleven_turbo_v2."),
    stability: z.number().min(0).max(1).optional().default(0.5).describe("Voice stability (0-1). Higher = more consistent, lower = more expressive."),
    similarity_boost: z.number().min(0).max(1).optional().default(0.75).describe("Similarity boost (0-1). Higher = closer to original voice."),
    style: z.number().min(0).max(1).optional().default(0).describe("Style exaggeration (0-1). 0 = neutral."),
    use_speaker_boost: z.boolean().optional().default(true).describe("Boost speaker clarity."),
    output_format: z.string().optional().default("mp3_44100_128").describe("Output format: mp3_44100_128, mp3_22050_32, pcm_16000, pcm_22050, pcm_24000, pcm_44100, ulaw_8000."),
  },
  async ({ voice_id, text, model_id, stability, similarity_boost, style, use_speaker_boost, output_format }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const url = new URL(`${BASE_URL}/text-to-speech/${voice_id}`);
    url.searchParams.set("output_format", output_format);
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        text,
        model_id,
        voice_settings: { stability, similarity_boost, style, use_speaker_boost },
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`ElevenLabs TTS error ${res.status}: ${err}`);
    }
    const buffer = await res.buffer();
    const base64 = buffer.toString("base64");
    return {
      content: [{ type: "text", text: JSON.stringify({ audio_base64: base64, format: output_format, size_bytes: buffer.length, voice_id, model_id }) }],
    };
  }
);

server.tool(
  "text_to_speech_stream",
  "Stream text-to-speech conversion. Returns metadata confirming the stream URL. Use for long texts or real-time audio. Example: text_to_speech_stream({voice_id: 'EXAVITQu4vr4xnSDxMaL', text: 'Long article...'})",
  {
    voice_id: z.string().describe("ElevenLabs voice ID."),
    text: z.string().min(1).max(5000).describe("Text to convert to speech."),
    model_id: z.string().optional().default("eleven_multilingual_v2").describe("Model ID."),
    stability: z.number().min(0).max(1).optional().default(0.5),
    similarity_boost: z.number().min(0).max(1).optional().default(0.75),
    output_format: z.string().optional().default("mp3_44100_128"),
  },
  async ({ voice_id, text, model_id, stability, similarity_boost, output_format }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const url = new URL(`${BASE_URL}/text-to-speech/${voice_id}/stream`);
    url.searchParams.set("output_format", output_format);
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify({
        text,
        model_id,
        voice_settings: { stability, similarity_boost },
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`ElevenLabs Stream TTS error ${res.status}: ${err}`);
    }
    const buffer = await res.buffer();
    const base64 = buffer.toString("base64");
    return {
      content: [{ type: "text", text: JSON.stringify({ audio_base64: base64, format: output_format, size_bytes: buffer.length, note: "Streamed audio returned as base64." }) }],
    };
  }
);

server.tool(
  "get_audio_url",
  "Get a direct audio URL for previously generated speech from ElevenLabs history. Example: get_audio_url({history_item_id: 'abc123'})",
  {
    history_item_id: z.string().describe("History item ID from ElevenLabs voice history."),
  },
  async ({ history_item_id }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", `/history/${history_item_id}/audio`);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

// --- Voice Library ---

server.tool(
  "list_voices",
  "List all available ElevenLabs voices including pre-made and cloned voices. Returns voice IDs, names, labels, and settings. Example: list_voices({})",
  {},
  async () => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", "/voices");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "get_voice",
  "Get details for a specific ElevenLabs voice by ID. Returns name, samples, category, labels, and settings. Example: get_voice({voice_id: 'EXAVITQu4vr4xnSDxMaL'})",
  {
    voice_id: z.string().describe("The voice ID to retrieve details for."),
    with_settings: z.boolean().optional().default(true).describe("Include voice settings in response."),
  },
  async ({ voice_id, with_settings }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", `/voices/${voice_id}`, null, { with_settings });
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "add_voice",
  "Add a new voice to your ElevenLabs voice library by providing audio samples. Example: add_voice({name: 'My Custom Voice', files: ['base64_audio...'], description: 'Warm narrator voice'})",
  {
    name: z.string().describe("Name for the new voice."),
    files: z.array(z.string()).describe("Array of base64-encoded audio file contents (WAV or MP3)."),
    description: z.string().optional().describe("Description of the voice."),
    labels: z.record(z.string()).optional().describe("Key-value labels, e.g. {accent: 'American', gender: 'male'}."),
  },
  async ({ name, files, description, labels }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const FormData = (await import("form-data")).default;
    const form = new FormData();
    form.append("name", name);
    if (description) form.append("description", description);
    if (labels) form.append("labels", JSON.stringify(labels));
    files.forEach((f, i) => {
      const buf = Buffer.from(f, "base64");
      form.append("files", buf, { filename: `sample_${i}.mp3`, contentType: "audio/mpeg" });
    });
    const res = await fetch(`${BASE_URL}/voices/add`, {
      method: "POST",
      headers: { "xi-api-key": ELEVENLABS_API_KEY, ...form.getHeaders() },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`add_voice error ${res.status}: ${JSON.stringify(data)}`);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "edit_voice",
  "Edit an existing voice's name, description, or labels. Example: edit_voice({voice_id: 'abc123', name: 'Updated Voice Name'})",
  {
    voice_id: z.string().describe("Voice ID to edit."),
    name: z.string().optional().describe("New name for the voice."),
    description: z.string().optional().describe("New description."),
    labels: z.record(z.string()).optional().describe("New labels map."),
  },
  async ({ voice_id, name, description, labels }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const body = {};
    if (name) body.name = name;
    if (description) body.description = description;
    if (labels) body.labels = labels;
    const data = await elRequest("POST", `/voices/${voice_id}/edit`, body);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "delete_voice",
  "Delete a voice from your ElevenLabs library. Cannot delete pre-made voices. Example: delete_voice({voice_id: 'abc123'})",
  {
    voice_id: z.string().describe("Voice ID to delete."),
  },
  async ({ voice_id }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("DELETE", `/voices/${voice_id}`);
    return { content: [{ type: "text", text: JSON.stringify({ success: true, voice_id, ...data }) }] };
  }
);

server.tool(
  "get_default_voice_settings",
  "Get the default voice settings used when no custom settings are specified. Example: get_default_voice_settings({})",
  {},
  async () => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", "/voices/settings/default");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

// --- Voice Cloning ---

server.tool(
  "create_voice_clone",
  "Create an instant voice clone from audio samples. Requires 1+ audio samples (base64). Example: create_voice_clone({name: 'Cloned Joe', files: ['base64_mp3...'], description: 'Instant clone from podcast episode'})",
  {
    name: z.string().describe("Name for the cloned voice."),
    files: z.array(z.string()).min(1).describe("Array of base64-encoded audio samples. WAV or MP3, 1-25 files, each under 10MB. Longer and cleaner samples = better clone quality."),
    description: z.string().optional().describe("Description of the voice."),
    labels: z.record(z.string()).optional().describe("Labels map, e.g. {accent: 'British'}."),
    remove_background_noise: z.boolean().optional().default(false).describe("Apply noise removal to samples before cloning."),
  },
  async ({ name, files, description, labels, remove_background_noise }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const FormData = (await import("form-data")).default;
    const form = new FormData();
    form.append("name", name);
    if (description) form.append("description", description);
    if (labels) form.append("labels", JSON.stringify(labels));
    if (remove_background_noise) form.append("remove_background_noise", "true");
    files.forEach((f, i) => {
      const buf = Buffer.from(f, "base64");
      form.append("files", buf, { filename: `clone_sample_${i}.mp3`, contentType: "audio/mpeg" });
    });
    const res = await fetch(`${BASE_URL}/voices/add`, {
      method: "POST",
      headers: { "xi-api-key": ELEVENLABS_API_KEY, ...form.getHeaders() },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`create_voice_clone error ${res.status}: ${JSON.stringify(data)}`);
    return { content: [{ type: "text", text: JSON.stringify({ cloned: true, ...data }) }] };
  }
);

// --- Speech-to-Speech ---

server.tool(
  "speech_to_speech",
  "Convert audio from one voice to another using ElevenLabs voice conversion. Input audio is transformed to sound like the target voice while preserving speech content. Example: speech_to_speech({voice_id: 'EXAVITQu4vr4xnSDxMaL', audio_base64: 'base64_audio...', model_id: 'eleven_english_sts_v2'})",
  {
    voice_id: z.string().describe("Target voice ID to convert audio into."),
    audio_base64: z.string().describe("Base64-encoded input audio file (WAV or MP3)."),
    model_id: z.string().optional().default("eleven_english_sts_v2").describe("Model: eleven_english_sts_v2 (English) or eleven_multilingual_sts_v2 (multilingual)."),
    stability: z.number().min(0).max(1).optional().default(0.5),
    similarity_boost: z.number().min(0).max(1).optional().default(0.75),
    output_format: z.string().optional().default("mp3_44100_128"),
  },
  async ({ voice_id, audio_base64, model_id, stability, similarity_boost, output_format }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const FormData = (await import("form-data")).default;
    const form = new FormData();
    const buf = Buffer.from(audio_base64, "base64");
    form.append("audio", buf, { filename: "input.mp3", contentType: "audio/mpeg" });
    form.append("model_id", model_id);
    form.append("voice_settings", JSON.stringify({ stability, similarity_boost }));
    const url = new URL(`${BASE_URL}/speech-to-speech/${voice_id}`);
    url.searchParams.set("output_format", output_format);
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: { "xi-api-key": ELEVENLABS_API_KEY, ...form.getHeaders() },
      body: form,
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`speech_to_speech error ${res.status}: ${err}`);
    }
    const outBuf = await res.buffer();
    return {
      content: [{ type: "text", text: JSON.stringify({ audio_base64: outBuf.toString("base64"), format: output_format, size_bytes: outBuf.length }) }],
    };
  }
);

// --- Audio Projects ---

server.tool(
  "create_project",
  "Create a new ElevenLabs audio project for long-form content like audiobooks or podcasts. Example: create_project({name: 'My Audiobook', default_title_voice_id: 'abc', default_paragraph_voice_id: 'xyz', from_url: 'https://example.com/article'})",
  {
    name: z.string().describe("Project name."),
    default_title_voice_id: z.string().describe("Voice ID for titles/headings."),
    default_paragraph_voice_id: z.string().describe("Voice ID for paragraph text."),
    default_model_id: z.string().optional().default("eleven_multilingual_v2"),
    from_url: z.string().url().optional().describe("Import content from a URL."),
    from_document: z.string().optional().describe("Base64-encoded document (EPUB, PDF, DOCX)."),
    quality_preset: z.string().optional().default("standard").describe("Quality: standard, high, ultra."),
  },
  async ({ name, default_title_voice_id, default_paragraph_voice_id, default_model_id, from_url, from_document, quality_preset }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const body = { name, default_title_voice_id, default_paragraph_voice_id, default_model_id, quality_preset };
    if (from_url) body.from_url = from_url;
    if (from_document) body.from_document = from_document;
    const data = await elRequest("POST", "/projects/add", body);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "list_projects",
  "List all ElevenLabs audio projects in your account. Returns project IDs, names, status, and creation dates. Example: list_projects({})",
  {},
  async () => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", "/projects");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "add_chapter",
  "Add a chapter to an existing ElevenLabs audio project. Example: add_chapter({project_id: 'proj123', name: 'Chapter 1', from_url: 'https://example.com/chapter1'})",
  {
    project_id: z.string().describe("Project ID to add the chapter to."),
    name: z.string().describe("Chapter name."),
    from_url: z.string().url().optional().describe("Import chapter content from URL."),
    from_document: z.string().optional().describe("Base64-encoded document for chapter content."),
  },
  async ({ project_id, name, from_url, from_document }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const body = { name };
    if (from_url) body.from_url = from_url;
    if (from_document) body.from_document = from_document;
    const data = await elRequest("POST", `/projects/${project_id}/chapters/add`, body);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "get_project_snapshots",
  "Get all audio snapshots for an ElevenLabs project. Snapshots are rendered audio versions. Example: get_project_snapshots({project_id: 'proj123'})",
  {
    project_id: z.string().describe("Project ID to get snapshots for."),
  },
  async ({ project_id }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", `/projects/${project_id}/snapshots`);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

// --- Dubbing ---

server.tool(
  "create_dub",
  "Create a dubbed version of a video or audio file in a target language using ElevenLabs AI dubbing. Example: create_dub({name: 'Product Demo ES', source_url: 'https://youtube.com/...', target_lang: 'es', source_lang: 'en'})",
  {
    name: z.string().describe("Name for the dubbing project."),
    source_url: z.string().url().optional().describe("URL of source media (YouTube, direct video/audio URL)."),
    source_lang: z.string().optional().default("en").describe("Source language code, e.g. en, es, fr, de, ja, zh."),
    target_lang: z.string().describe("Target language code for dubbing, e.g. es, fr, de, ja, zh, pt, ko, hi."),
    num_speakers: z.number().int().min(0).optional().default(0).describe("Number of speakers (0 = auto-detect)."),
    watermark: z.boolean().optional().default(false).describe("Add watermark to output."),
    highest_resolution: z.boolean().optional().default(false).describe("Use highest resolution for video output."),
  },
  async ({ name, source_url, source_lang, target_lang, num_speakers, watermark, highest_resolution }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const FormData = (await import("form-data")).default;
    const form = new FormData();
    form.append("name", name);
    form.append("source_lang", source_lang);
    form.append("target_lang", target_lang);
    form.append("num_speakers", String(num_speakers));
    form.append("watermark", String(watermark));
    form.append("highest_resolution", String(highest_resolution));
    if (source_url) form.append("source_url", source_url);
    const res = await fetch(`${BASE_URL}/dubbing`, {
      method: "POST",
      headers: { "xi-api-key": ELEVENLABS_API_KEY, ...form.getHeaders() },
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`create_dub error ${res.status}: ${JSON.stringify(data)}`);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "get_dub_status",
  "Check the status of a dubbing job. Returns status (dubbing/dubbed/failed) and progress. Example: get_dub_status({dubbing_id: 'dub_abc123'})",
  {
    dubbing_id: z.string().describe("Dubbing job ID returned by create_dub."),
  },
  async ({ dubbing_id }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", `/dubbing/${dubbing_id}`);
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "get_dubbed_file",
  "Download a completed dubbed audio/video file as base64. Check get_dub_status first to ensure status is 'dubbed'. Example: get_dubbed_file({dubbing_id: 'dub_abc123', language_code: 'es'})",
  {
    dubbing_id: z.string().describe("Dubbing job ID."),
    language_code: z.string().describe("Language code for the dubbed version, e.g. es, fr, de."),
  },
  async ({ dubbing_id, language_code }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const res = await fetch(`${BASE_URL}/dubbing/${dubbing_id}/audio/${language_code}`, {
      headers: { "xi-api-key": ELEVENLABS_API_KEY },
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`get_dubbed_file error ${res.status}: ${err}`);
    }
    const buf = await res.buffer();
    return {
      content: [{ type: "text", text: JSON.stringify({ audio_base64: buf.toString("base64"), size_bytes: buf.length, language_code, dubbing_id }) }],
    };
  }
);

// --- Usage / Account ---

server.tool(
  "get_user_info",
  "Get your ElevenLabs account information including subscription, credits, and usage stats. Example: get_user_info({})",
  {},
  async () => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", "/user");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "get_subscription_info",
  "Get detailed ElevenLabs subscription information including character quota, remaining credits, next reset date, and tier. Example: get_subscription_info({})",
  {},
  async () => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", "/user/subscription");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

// --- Models ---

server.tool(
  "list_models",
  "List all available ElevenLabs AI models for speech synthesis. Returns model IDs, names, supported languages, and capabilities. Example: list_models({})",
  {},
  async () => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const data = await elRequest("GET", "/models");
    return { content: [{ type: "text", text: JSON.stringify(data) }] };
  }
);

server.tool(
  "get_model",
  "Get details for a specific ElevenLabs model by ID. Returns name, description, supported languages, and token limits. Example: get_model({model_id: 'eleven_multilingual_v2'})",
  {
    model_id: z.string().describe("Model ID, e.g. eleven_multilingual_v2, eleven_monolingual_v1, eleven_turbo_v2."),
  },
  async ({ model_id }) => {
    if (!ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY env var not set.");
    const models = await elRequest("GET", "/models");
    const model = Array.isArray(models) ? models.find(m => m.model_id === model_id) : null;
    if (!model) throw new Error(`Model '${model_id}' not found. Use list_models to see available models.`);
    return { content: [{ type: "text", text: JSON.stringify(model) }] };
  }
);

// --- Express server ---

const app = express();
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok", server: "elevenlabs-complete", version: "1.0.0" });
});

app.post("/mcp", async (req, res) => {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => transport.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.get("/mcp", async (req, res) => {
  res.status(405).json({ error: "Method not allowed. Use POST for MCP requests." });
});

app.delete("/mcp", async (req, res) => {
  res.status(405).json({ error: "Method not allowed." });
});

app.listen(PORT, () => {
  console.log(`elevenlabs-complete MCP server listening on port ${PORT}`);
});
