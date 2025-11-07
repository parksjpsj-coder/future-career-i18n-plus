\
export const config = { path: "/api/feedback" };

const OPENAI_API = "https://api.openai.com/v1/responses";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" };

function buildPrompt({ lang = "ko", jobLabel, intro, strengths, efforts }) {
  const L = (lang || "ko").toLowerCase();
  const instruction = {
    ko: `역할: 초등학생 담임선생님.
목표: 아래 이력서 내용을 읽고, 초등학생도 이해할 수 있게 서술형으로 첨삭해 준다.
형식:
1) 잘한 점: 학생이 이미 한 행동과 강점을 칭찬하며 구체 예를 들어 4~6문장.
2) 앞으로 배우면 좋은 것: 이 직업(${jobLabel})에 맞춰 일상에서 할 수 있는 쉬운 활동 예시를 5~7문장(전문용어 최소화).
3) 짧은 명언: 한 문장(따옴표 없이).
주의: 점수/등급/주차계획 금지. 너무 어려운 말 금지. 존댓말.`,
    en: `Role: Friendly elementary teacher.
Task: Read the resume and give kid-friendly narrative feedback.
Format:
1) What you did well (4–6 short sentences, with concrete examples).
2) What to learn next for being a ${jobLabel} (5–7 sentences, simple everyday actions).
3) A short inspiring quote (one sentence, no quotes).
No scores. No weekly plan. Use simple words.`,
    zh: `角色：亲切的小学老师。任务：阅读以下简历，用孩子也能懂的话给出叙述式反馈……`,
    vi: `Vai trò: Cô/thầy giáo tiểu học thân thiện. Nhiệm vụ: Đọc CV và góp ý dễ hiểu cho học sinh…`,
    ne: `भूमिका: मैत्रीपूर्ण प्राथमिक विद्यालय शिक्षक। काम: तलको जीवनवृत्त पढेर…`,
    es: `Rol: Docente de primaria amable. Tarea: Lee el CV y da retroalimentación narrativa sencilla…`
  }[L] || `역할: 초등학생 담임선생님...`;

  const user = `직업: ${jobLabel}
[자기소개]
${intro || "(비어있음)"}

[나의 강점]
${strengths || "(비어있음)"}

[이 직업을 위해 노력한 것]
${efforts || "(비어있음)"}`;

  return { instruction, user };
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: CORS };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: CORS, body: "Method not allowed" };

  try {
    const { lang, jobLabel, intro, strengths, efforts, model } = JSON.parse(event.body || "{}");
    if (!jobLabel) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: "Missing jobLabel" }) };

    const { instruction, user } = buildPrompt({ lang, jobLabel, intro, strengths, efforts });

    const resp = await fetch(OPENAI_API, {
      method: "POST",
      headers: { "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || "gpt-4.1-mini",
        input: [
          { role: "system", content: instruction },
          { role: "user", content: user }
        ]
      })
    });

    const data = await resp.json();
    if (!resp.ok) {
      return { statusCode: resp.status, headers: CORS, body: JSON.stringify({ error: "openai-failed", details: data }) };
    }

    const text =
      data?.output?.[0]?.content?.[0]?.text ||
      data?.output_text ||
      data?.choices?.[0]?.message?.content ||
      "";

    return { statusCode: 200, headers: { ...CORS, "Content-Type": "application/json" }, body: JSON.stringify({ ok: true, feedback: text }) };
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: "unexpected", message: e?.message }) };
  }
}
