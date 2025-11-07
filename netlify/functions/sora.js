\
export const config = { path: "/api/sora" };

const OPENAI_API = "https://api.openai.com/v1";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

function dataUrlToParts(dataUrl) {
  const [head, b64] = String(dataUrl).split(",");
  const mime = /data:(.*?);base64/.exec(head)?.[1] || "image/jpeg";
  return { b64, mime };
}

function buildPrompt(jobLabel) {
  return [
    `[Identity]`,
    `- Subject is a Korean person in Korea. Age ~30.`,
    `- Keep the SAME face as the provided selfie (identity, skin tone, facial structure).`,
    ``,
    `[Scene & Setting]`,
    `- Realistic workplace in Korea for "${jobLabel}". No readable text on screen.`,
    ``,
    `[Camera & Composition]`,
    `- 16:9 horizontal (1280x720), medium chest-up, gentle push-in, mild DoF.`,
    ``,
    `[Action & Emotion]`,
    `- Actively working as a "${jobLabel}" with authentic tools and gestures.`,
    ``,
    `[Audio]`,
    `- Subtle ambience, no narration.`,
    ``,
    `[Style Rules]`,
    `- Realistic cinematic live-action. No logos/UI/watermarks.`,
    `- No subtitles should appear in the video. Do not add any subtitles in the video.`,
    ``,
    `[Output]`,
    `- Duration 5s, Resolution 1280x720.`,
    `- Keep the same person identity as the selfie throughout.`,
    ``,
    `Style: realistic cinematic live-action, Korean workplace details for "${jobLabel}", 16:9 aspect ratio for YouTube video. No subtitles should appear in the video. Do not add any subtitles in the video.`
  ].join("\n");
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: CORS };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: "Method not allowed" };

  try {
    const { imageDataUrl, jobLabel } = JSON.parse(event.body || "{}");
    if (!imageDataUrl || !jobLabel) {
      return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: "Missing imageDataUrl or jobLabel" }) };
    }
    const { b64, mime } = dataUrlToParts(imageDataUrl);

    // Create job
    const createRes = await fetch(`${OPENAI_API}/videos`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "sora-2",
        prompt: buildPrompt(jobLabel),
        size: "1280x720",
        seconds: 5,
        input_reference: [
          { image: b64, mime_type: mime }
        ]
      })
    });
    const job = await createRes.json();
    if (!createRes.ok) {
      return { statusCode: createRes.status, headers: CORS, body: JSON.stringify({ error: "create-failed", details: job }) };
    }

    // Polling
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    let run;
    while (true) {
      const r = await fetch(`${OPENAI_API}/videos/${job.id}`, {
        headers: { "Authorization": `Bearer ${process.env.OPENAI_API_KEY}` }
      });
      run = await r.json();
      if (run.status === "completed") break;
      if (run.status !== "queued" && run.status !== "processing") {
        return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: "sora-failed", details: run }) };
      }
      await sleep(4000);
    }

    const videoUrl = run.output?.[0]?.url || run.assets?.video_url || null;
    if (!videoUrl) {
      return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: "no-video-url", details: run }) };
    }

    return { statusCode: 200, headers: { ...CORS, "Content-Type": "application/json" }, body: JSON.stringify({ ok: true, id: run.id, videoUrl }) };
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: "unexpected", message: e?.message }) };
  }
}
