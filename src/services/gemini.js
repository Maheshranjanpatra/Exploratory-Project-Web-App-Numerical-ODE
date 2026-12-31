async function postGemini(path, body, signal) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const code = payload?.code ? ` (${payload.code})` : "";
    throw new Error(`${payload?.error || "Gemini request failed."}${code}`);
  }
  return payload;
}

export function createLatestRequestGuard() {
  let latest = 0;
  return {
    begin() {
      latest += 1;
      return latest;
    },
    isLatest(requestId) {
      return requestId === latest;
    }
  };
}

export async function analyzeResourceUrl(url, model, signal) {
  const payload = await postGemini("/api/gemini", { url, model }, signal);
  if (!payload?.metadata || !payload?.verification) {
    throw new Error("The analysis service returned an invalid response.");
  }
  return payload;
}

export async function getGeminiStatus(model, signal) {
  const response = await fetch(`/api/gemini/status?model=${encodeURIComponent(model || "")}`, { signal });
  if (!response.ok) throw new Error("Gemini service status could not be checked.");
  return response.json();
}

export async function testGeminiConnection(model, signal) {
  return postGemini("/api/gemini/test", { model }, signal);
}
