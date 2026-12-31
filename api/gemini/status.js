export default function handler(request) {
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed." }), {
      status: 405,
      headers: { "Content-Type": "application/json" }
    });
  }
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL);
  return new Response(JSON.stringify({ configured, available: configured }), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
