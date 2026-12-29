function templateBriefing({ triage, matches, gaps, dispatch, scenario }) {
  const top = triage.slice(0, 3).map((row) => `${row.needId} (${row.band}, ${row.score})`);
  const suggested = matches.filter((match) => match.status === "suggested").length;
  const approved = matches.filter((match) => match.status === "approved").length;
  const unmetBits = gaps.unmet.slice(0, 4).map((row) => `${row.remaining} ${row.unit} ${row.type} at ${row.locationName}`);
  const lines = [
    `${scenario.name}: rule-based pipeline finished.`,
    top.length ? `Highest triage: ${top.join("; ")}.` : "No open needs to triage.",
    `${suggested} suggested match${suggested === 1 ? "" : "es"} and ${approved} already approved.`,
    unmetBits.length ? `Still unmet: ${unmetBits.join("; ")}.` : "Every open need is covered by current offers.",
    dispatch.notes[0] || "No dispatch notes.",
    "A coordinator should approve or override each suggestion before anything is marked delivered.",
  ];
  return lines.join(" ");
}

function providerFromEnv() {
  if (process.env.GROQ_API_KEY) {
    return {
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL || "llama-3.1-8b-instant",
      style: "openai",
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      name: "openai",
      url: "https://api.openai.com/v1/chat/completions",
      key: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      style: "openai",
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      name: "gemini",
      key: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.0-flash",
      style: "gemini",
    };
  }
  return null;
}

async function callOpenAiStyle(provider, prompt) {
  const response = await fetch(provider.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You brief a disaster-relief coordinator. Use only the numbers in the JSON. Do not invent offers, needs, or contacts. Keep it under 140 words.",
        },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`LLM HTTP ${response.status}`);
  }
  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("LLM returned no text");
  return String(text).trim();
}

async function callGemini(provider, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent?key=${encodeURIComponent(provider.key)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2 },
    }),
  });
  if (!response.ok) {
    throw new Error(`LLM HTTP ${response.status}`);
  }
  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("LLM returned no text");
  return String(text).trim();
}

export async function writeBriefing(context) {
  const fallback = templateBriefing(context);
  const provider = providerFromEnv();
  if (!provider) {
    return { mode: "rule-based", provider: null, summary: fallback, llmUsed: false };
  }

  const prompt = JSON.stringify(
    {
      scenario: context.scenario.name,
      triage: context.triage.map((row) => ({
        needId: row.needId,
        score: row.score,
        band: row.band,
        type: row.type,
      })),
      matches: context.matches.map((match) => ({
        id: match.id,
        needId: match.needId,
        offerId: match.offerId,
        quantity: match.quantity,
        unit: match.unit,
        status: match.status,
      })),
      unmet: context.gaps.unmet,
      surplus: context.gaps.surplus,
      dispatchNotes: context.dispatch.notes,
    },
    null,
    2
  );

  try {
    const summary =
      provider.style === "gemini" ? await callGemini(provider, prompt) : await callOpenAiStyle(provider, prompt);
    return { mode: "llm-assisted", provider: provider.name, summary, llmUsed: true };
  } catch (error) {
    return {
      mode: "rule-based",
      provider: provider.name,
      summary: fallback,
      llmUsed: false,
      llmError: error instanceof Error ? error.message : "LLM call failed",
    };
  }
}

export function agentMode() {
  const provider = providerFromEnv();
  return {
    mode: provider ? "llm-available" : "rule-based",
    provider: provider?.name ?? null,
    offlineSafe: true,
  };
}
