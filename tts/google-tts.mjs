// Generate per-line narration via Google Cloud Text-to-Speech REST API.
// Usage: GOOGLE_API_KEY=xxx node tts/google-tts.mjs
// Reads tts/narration.json, writes assets/voice/<id>.mp3 + tts/voice_meta.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, "..");
const KEY = process.env.GOOGLE_API_KEY || process.env.GCLOUD_API_KEY;
if (!KEY) { console.error("ERROR: set GOOGLE_API_KEY"); process.exit(1); }

const cfg = JSON.parse(fs.readFileSync(path.join(__dir, "narration.json"), "utf8"));
const outDir = path.join(ROOT, "assets", "voice");
fs.mkdirSync(outDir, { recursive: true });

function ffprobeDur(file) {
  try {
    const out = execFileSync("ffprobe", ["-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1", file], { encoding: "utf8" });
    return parseFloat(out.trim());
  } catch { return null; }
}

const meta = { languageCode: cfg.languageCode, voice: cfg.voice, lines: [] };

for (const line of cfg.lines) {
  const body = {
    input: { text: line.text },
    voice: { languageCode: cfg.languageCode, name: cfg.voice },
    audioConfig: { audioEncoding: "MP3", speakingRate: cfg.speakingRate || 1.0, sampleRateHertz: 44100 }
  };
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text();
    console.error(`FAIL ${line.id}: HTTP ${res.status} ${t}`);
    process.exit(1);
  }
  const json = await res.json();
  const file = path.join(outDir, `${line.id}.mp3`);
  fs.writeFileSync(file, Buffer.from(json.audioContent, "base64"));
  const dur = ffprobeDur(file);
  console.log(`OK ${line.id}  ${dur ?? "?"}s  ->  assets/voice/${line.id}.mp3`);
  meta.lines.push({ id: line.id, start: line.start, duration_s: dur, file: `assets/voice/${line.id}.mp3`, text: line.text });
}

fs.writeFileSync(path.join(__dir, "voice_meta.json"), JSON.stringify(meta, null, 2));
console.log("\nDONE -> tts/voice_meta.json");
