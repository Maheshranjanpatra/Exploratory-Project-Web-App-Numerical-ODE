export function isGeminiClientConfigured() {
  return true;
}

export async function analyzeResourceUrl(url, signal) {
  const response = await fetch("/api/gemini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const code = payload?.code ? ` (${payload.code})` : "";
    throw new Error(`${payload?.error || "Resource analysis failed."}${code}`);
  }
  if (!payload?.metadata || !payload?.verification) {
    throw new Error("The analysis service returned an invalid response.");
  }
  return payload;
}

export async function getGeminiStatus(signal) {
  const response = await fetch("/api/gemini/status", { signal });
  if (!response.ok) throw new Error("Gemini service status could not be checked.");
  return response.json();
}
