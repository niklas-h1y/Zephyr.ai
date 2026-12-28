const API = "https://gen.pollinations.ai";
const SITE_ORIGIN = "https://niklas-h1y.github.io";

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin === SITE_ORIGIN ? SITE_ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function reply(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}
function ids(entry) {
  return [entry.id, entry.name, entry.model, ...(Array.isArray(entry.aliases) ? entry.aliases : [])]
    .filter(x => typeof x === "string").map(x => x.toLowerCase());
}
async function freeTextModels() {
  const response = await fetch(API + "/models?category=text&free=true&agent=false&limit=500", {
    headers: { "Accept": "application/json" }
  });
  if (!response.ok) throw new Error("Free model catalog unavailable");
  const data = await response.json();
  return Array.isArray(data) ? data : (data.data || data.models || []);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (origin !== SITE_ORIGIN) return reply({ error: "Origin not allowed." }, 403, headers);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/models") {
      try {
        const models = await freeTextModels();
        return reply({ data: models.map(m => ({
          id: m.id || m.name || m.model,
          name: m.name || m.title || m.id || m.model,
          aliases: m.aliases || []
        })).filter(m => m.id) }, 200, headers);
      } catch {
        return reply({ error: "Could not load the free-model list. Try again shortly." }, 502, headers);
      }
    }

    if (request.method !== "POST" || url.pathname !== "/chat/completions") {
      return reply({ error: "Not found." }, 404, headers);
    }
    if (!env.POLLINATIONS_SK_KEY) return reply({ error: "The server API key is not configured." }, 503, headers);

    // Approximate edge rate limit. It is intentionally conservative because this
    // endpoint spends the site owner's shared API allowance.
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    if (env.FREE_CHAT_LIMITER) {
      const { success } = await env.FREE_CHAT_LIMITER.limit({ key: clientIp });
      if (!success) return reply({ error: "Too many free requests from this connection. Please wait a minute and try again." }, 429, headers);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 40000) return reply({ error: "Request is too large." }, 413, headers);
    let body;
    try { body = await request.json(); } catch { return reply({ error: "Invalid JSON." }, 400, headers); }

    if (!body || !Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 30) {
      return reply({ error: "A valid messages array is required (maximum 30 messages)." }, 400, headers);
    }
    const model = typeof body.model === "string" ? body.model.trim() : "";
    if (!model || model.length > 160) return reply({ error: "A model is required." }, 400, headers);
    const messages = body.messages.map(m => ({
      role: m && ["system", "user", "assistant"].includes(m.role) ? m.role : null,
      content: m && typeof m.content === "string" ? m.content : null
    }));
    if (messages.some(m => !m.role || m.content === null)) return reply({ error: "Invalid message format." }, 400, headers);
    if (messages.reduce((n, m) => n + m.content.length, 0) > 30000) return reply({ error: "Conversation is too long." }, 413, headers);

    try {
      // Re-check the live catalog on every generation; a model that becomes paid
      // is automatically blocked from using the shared site key.
      const catalog = await freeTextModels();
      const selected = catalog.find(entry => ids(entry).includes(model.toLowerCase()));
      if (!selected) return reply({ error: "This model is not currently listed as free. Choose a free model or add your own API key." }, 403, headers);
      const resolvedModel = selected.id || selected.name || selected.model || model;

      const upstream = await fetch(API + "/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + env.POLLINATIONS_SK_KEY
        },
        body: JSON.stringify({
          model: resolvedModel,
          messages,
          stream: false,
          max_tokens: Math.min(Number.isFinite(body.max_tokens) ? Math.max(1, body.max_tokens) : 1024, 1024)
        })
      });
      const result = await upstream.text();
      return new Response(result, {
        status: upstream.status,
        headers: {
          ...headers,
          "Content-Type": upstream.headers.get("Content-Type") || "application/json",
          "Cache-Control": "no-store"
        }
      });
    } catch {
      return reply({ error: "The AI service could not be reached. Please try again." }, 502, headers);
    }
  }
};
