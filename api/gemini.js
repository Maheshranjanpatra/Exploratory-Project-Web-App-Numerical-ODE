import dns from "node:dns/promises";

const PRIVATE_HOSTS = new Set(["localhost", "localhost.localdomain", "0.0.0.0"]);

export function isPrivateAddress(address) {
  if (!address) return true;
  if (address.includes(":")) {
    const normalized = address.toLowerCase();
    return normalized === "::1" || normalized.startsWith("fc") || normalized.startsWith("fd") ||
      normalized.startsWith("fe80") || normalized.startsWith("::ffff:");
  }
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  return parts[0] === 10 ||
    (parts[0] === 127) ||
    (parts[0] === 169 && parts[1] === 254) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) ||
    parts[0] === 0;
}

async function validatePublicUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error("Enter a valid absolute URL."), { status: 400, code: "INVALID_URL" });
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw Object.assign(new Error("Only HTTP and HTTPS resource URLs are supported."), { status: 400, code: "UNSUPPORTED_SCHEME" });
  }
  if (url.username || url.password) {
    throw Object.assign(new Error("URLs containing credentials are not supported."), { status: 400, code: "UNSAFE_URL" });
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (PRIVATE_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw Object.assign(new Error("Local and private network URLs are not supported."), { status: 400, code: "SSRF_BLOCKED" });
  }
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw Object.assign(new Error("The resource hostname could not be resolved."), { status: 422, code: "HOST_UNRESOLVED" });
  }
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw Object.assign(new Error("The resource resolved to a blocked private address."), { status: 400, code: "SSRF_BLOCKED" });
  }
  return url;
}

async function fetchSafely(rawUrl) {
  let current = await validatePublicUrl(rawUrl);
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response;
    try {
      response = await fetch(current.toString(), {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "MyProjectResearchTracker/1.0 (+academic-resource-metadata)",
          "Accept": "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.8"
        }
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw Object.assign(new Error("The resource timed out before it could be fetched."), { status: 504, code: "FETCH_TIMEOUT" });
      }
      throw Object.assign(new Error("The resource could not be fetched."), { status: 422, code: "FETCH_FAILED" });
    } finally {
      clearTimeout(timeout);
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw Object.assign(new Error("The resource returned an invalid redirect."), { status: 422, code: "INVALID_REDIRECT" });
      current = await validatePublicUrl(new URL(location, current).toString());
      continue;
    }
    if (!response.ok) {
      throw Object.assign(new Error(`The resource could not be accessed (${response.status}).`), { status: response.status === 404 ? 404 : 422, code: "RESOURCE_INACCESSIBLE" });
    }
    return { response, finalUrl: current };
  }
  throw Object.assign(new Error("Too many redirects were encountered."), { status: 422, code: "TOO_MANY_REDIRECTS" });
}

function decodeHtml(value) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractHtml(html, finalUrl) {
  const meta = {};
  for (const match of html.matchAll(/<meta[^>]+(?:name|property)=["']([^"']+)["'][^>]+content=["']([^"']+)["'][^>]*>/gi)) {
    meta[match[1].toLowerCase()] = match[2];
  }
  for (const match of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']([^"']+)["'][^>]*>/gi)) {
    meta[match[2].toLowerCase()] = match[1];
  }
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtml(titleMatch[1]).slice(0, 500) : meta["og:title"] || null;
  const description = meta["description"] || meta["og:description"] || meta["twitter:description"] || null;
  const body = decodeHtml(html).slice(0, 40000);
  return {
    title,
    description,
    body,
    finalUrl: finalUrl.toString(),
    sourceName: meta["og:site_name"] || null
  };
}

export function validateMetadata(payload) {
  const allowedTypes = ["Book", "PDF", "YouTube video", "YouTube playlist", "Lecture notes", "Website", "Research paper", "Other"];
  const metadata = payload?.metadata;
  const verification = payload?.verification;
  if (!metadata || typeof metadata !== "object" || !verification || typeof verification !== "object") {
    throw new Error("Gemini did not return the required structured metadata.");
  }
  const nullableString = value => typeof value === "string" && value.trim() ? value.trim().slice(0, value.length > 4000 ? 4000 : value.length) : null;
  const normalizeArray = value => Array.isArray(value) ? [...new Set(value.filter(item => typeof item === "string" && item.trim()).map(item => item.trim().slice(0, 120)))].slice(0, 30) : [];
  const result = {
    title: nullableString(metadata.title),
    authors: normalizeArray(metadata.authors),
    author: nullableString(metadata.author) || normalizeArray(metadata.authors).join(", "),
    description: nullableString(metadata.description),
    abstract: nullableString(metadata.abstract),
    publicationYear: Number.isInteger(metadata.publicationYear) ? metadata.publicationYear : null,
    publicationDate: nullableString(metadata.publicationDate),
    publisher: nullableString(metadata.publisher),
    journalName: nullableString(metadata.journalName),
    doi: nullableString(metadata.doi),
    isbn: nullableString(metadata.isbn),
    type: allowedTypes.includes(metadata.type) ? metadata.type : "Other",
    subject: nullableString(metadata.subject),
    keywords: normalizeArray(metadata.keywords),
    sourceName: nullableString(metadata.sourceName),
    language: nullableString(metadata.language),
    url: nullableString(metadata.url)
  };
  const confidence = verification.confidence;
  return {
    metadata: result,
    verification: {
      confidence: ["high", "medium", "low", "unavailable"].includes(confidence) ? confidence : "unavailable",
      verifiedFields: normalizeArray(verification.verifiedFields),
      unavailableFields: normalizeArray(verification.unavailableFields),
      notes: nullableString(verification.notes)
    }
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  let input;
  try {
    const text = await request.text();
    if (text.length > 8192) return jsonResponse({ error: "Request body is too large.", code: "REQUEST_TOO_LARGE" }, 413);
    input = JSON.parse(text);
  } catch {
    return jsonResponse({ error: "Invalid JSON request.", code: "INVALID_REQUEST" }, 400);
  }
  if (!input.url || typeof input.url !== "string") return jsonResponse({ error: "A resource URL is required.", code: "INVALID_URL" }, 400);

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!apiKey || !model) {
    return jsonResponse({ error: "Gemini analysis is not configured on this deployment.", code: "GEMINI_NOT_CONFIGURED" }, 503);
  }

  let fetched;
  try {
    fetched = await fetchSafely(input.url);
  } catch (error) {
    return jsonResponse({ error: error.message, code: error.code || "FETCH_FAILED" }, error.status || 422);
  }
  const contentType = fetched.response.headers.get("content-type") || "";
  let promptContext;
  let inlinePdf = null;

  if (contentType.includes("application/pdf")) {
    const bytes = await fetched.response.arrayBuffer();
    if (bytes.byteLength > 3 * 1024 * 1024) {
      return jsonResponse({ error: "The PDF exceeds the 3 MB analysis limit.", code: "RESOURCE_TOO_LARGE" }, 413);
    }
    inlinePdf = {
      mimeType: "application/pdf",
      data: Buffer.from(bytes).toString("base64")
    };
    promptContext = `URL: ${fetched.finalUrl.toString()}\\nDocument type: PDF.\\nNo text extraction was available. Use only the PDF content for bibliographic metadata.`;
  } else {
    const text = await fetched.response.text();
    if (text.length > 2 * 1024 * 1024) {
      return jsonResponse({ error: "The resource exceeds the extraction size limit.", code: "RESOURCE_TOO_LARGE" }, 413);
    }
    const extracted = extractHtml(text, fetched.finalUrl);
    promptContext = JSON.stringify(extracted);
  }

  const prompt = `Analyze this academic resource and return only the requested JSON. Do not invent missing metadata. Preserve the original URL. Use null for unknown string fields, an empty array for unknown arrays, and null for unknown publicationYear. The source content may be inaccessible or incomplete: mark low/unavailable verification when unsupported.\\n${promptContext}`;
  const parts = inlinePdf
    ? [{ inlineData: inlinePdf }, { text: prompt }]
    : [{ text: prompt }];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  let geminiResponse;
  try {
    geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: {
            type: "object",
            properties: {
              metadata: {
                type: "object",
                properties: {
                  title: { type: ["string", "null"] }, authors: { type: "array", items: { type: "string" } },
                  author: { type: ["string", "null"] }, description: { type: ["string", "null"] },
                  abstract: { type: ["string", "null"] }, publicationYear: { type: ["integer", "null"] },
                  publicationDate: { type: ["string", "null"] }, publisher: { type: ["string", "null"] },
                  journalName: { type: ["string", "null"] }, doi: { type: ["string", "null"] },
                  isbn: { type: ["string", "null"] }, type: { type: "string" },
                  subject: { type: ["string", "null"] }, keywords: { type: "array", items: { type: "string" } },
                  sourceName: { type: ["string", "null"] }, language: { type: ["string", "null"] },
                  url: { type: ["string", "null"] }
                },
                required: ["title", "authors", "description", "type", "url"]
              },
              verification: {
                type: "object",
                properties: {
                  confidence: { type: "string", enum: ["high", "medium", "low", "unavailable"] },
                  verifiedFields: { type: "array", items: { type: "string" } },
                  unavailableFields: { type: "array", items: { type: "string" } },
                  notes: { type: ["string", "null"] }
                },
                required: ["confidence", "verifiedFields", "unavailableFields"]
              }
            },
            required: ["metadata", "verification"]
          }
        }
      })
    });
  } catch (error) {
    if (error.name === "AbortError") return jsonResponse({ error: "Gemini analysis timed out.", code: "GEMINI_TIMEOUT" }, 504);
    return jsonResponse({ error: "Gemini analysis could not be started.", code: "GEMINI_REQUEST_FAILED" }, 502);
  } finally {
    clearTimeout(timeout);
  }

  if (!geminiResponse.ok) {
    if (geminiResponse.status === 429) return jsonResponse({ error: "Gemini quota or rate limit reached. Try again later.", code: "GEMINI_QUOTA" }, 429);
    if (geminiResponse.status === 401 || geminiResponse.status === 403) return jsonResponse({ error: "Gemini credentials were rejected.", code: "GEMINI_AUTH" }, 502);
    return jsonResponse({ error: "Gemini returned an provider error.", code: "GEMINI_PROVIDER_ERROR" }, 502);
  }
  const geminiPayload = await geminiResponse.json();
  const text = geminiPayload.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "";
  let parsed;
  try {
    const cleaned = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return jsonResponse({ error: "Gemini returned invalid metadata JSON.", code: "INVALID_AI_RESPONSE" }, 502);
  }
  try {
    const validated = validateMetadata(parsed);
    validated.metadata.url = fetched.finalUrl.toString();
    return jsonResponse(validated);
  } catch (error) {
    return jsonResponse({ error: error.message, code: "INVALID_AI_RESPONSE" }, 502);
  }
}
