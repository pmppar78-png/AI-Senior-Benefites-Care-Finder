const https = require("https");
const { buildModelMessages, enforceApprovedLinks, linkLabels } = require("./lib/chat-config");

const ALLOWED_ORIGINS = new Set([
  "https://seniorbenefitscarefinder.com",
  "https://www.seniorbenefitscarefinder.com",
]);
const NETLIFY_PREVIEW_ORIGIN = /^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/i;

function isAllowedOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin) || NETLIFY_PREVIEW_ORIGIN.test(origin);
}

// ESG-146: a request with no Origin header is only accepted when its Referer is a
// page on the apex or www site (same-origin browser requests). Bare curl/scripts
// with neither header are rejected.
function refererIsAllowed(referer) {
  if (!referer) return false;
  try {
    const u = new URL(String(referer));
    return u.protocol === "https:" && (u.hostname === "seniorbenefitscarefinder.com" || u.hostname === "www.seniorbenefitscarefinder.com");
  } catch (e) {
    return false;
  }
}

function getCorsHeaders(origin) {
  const allowOrigin = origin && isAllowedOrigin(origin) ? origin : "https://seniorbenefitscarefinder.com";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}
const MODEL = "gpt-6-luna";
const OPENAI_TIMEOUT_MS = 18000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

// Per-instance sliding-window rate limiter by client IP
const ipBuckets = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const key = ip || "unknown";
  const stamps = ipBuckets.get(key) || [];
  const recent = stamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  ipBuckets.set(key, recent);
  if (ipBuckets.size > 2000) {
    for (const [k, arr] of ipBuckets.entries()) {
      if (!arr.length || now - arr[arr.length - 1] >= RATE_LIMIT_WINDOW_MS) {
        ipBuckets.delete(k);
      }
    }
  }
  return false;
}


function getClientIp(event) {
  const h = event.headers || {};
  const netlifyIp = h["x-nf-client-connection-ip"] || h["X-Nf-Client-Connection-Ip"];
  if (netlifyIp) return String(netlifyIp).trim();
  const fwd = h["x-forwarded-for"] || h["X-Forwarded-For"];
  if (fwd) return String(fwd).split(",")[0].trim();
  return "unknown";
}

exports.handler = async (event) => {
  const reqOrigin = (event.headers && (event.headers.origin || event.headers.Origin)) || "";
  const corsHeaders = getCorsHeaders(reqOrigin);
  // Handle CORS preflight
  if (event.httpMethod === "OPTIONS") {
    if (!reqOrigin) {
      const optReferer = (event.headers && (event.headers.referer || event.headers.Referer || event.headers.referrer)) || "";
      if (!refererIsAllowed(optReferer)) {
        return { statusCode: 403, headers: corsHeaders, body: "" };
      }
    }
    if (reqOrigin && !isAllowedOrigin(reqOrigin)) {
      return { statusCode: 403, headers: corsHeaders, body: "" };
    }
    return { statusCode: 204, headers: corsHeaders, body: "" };
  }

  if (reqOrigin && !isAllowedOrigin(reqOrigin)) {
    return {
      statusCode: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Origin not allowed." }),
    };
  }

  if (!reqOrigin) {
    const reqReferer = (event.headers && (event.headers.referer || event.headers.Referer || event.headers.referrer)) || "";
    if (!refererIsAllowed(reqReferer)) {
      return {
        statusCode: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Origin not allowed." }),
      };
    }
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Method not allowed" }),
    };
  }

  const clientIp = getClientIp(event);
  if (isRateLimited(clientIp)) {
    return {
      statusCode: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "60" },
      body: JSON.stringify({
        error: "Too many requests. Please wait a minute before asking another question.",
      }),
    };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error("ai-chat: OPENAI_API_KEY missing");
    return {
      statusCode: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        reply: "Our AI assistant is temporarily unavailable. Please try again later or browse our guides for help with senior benefits.",
      }),
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch (err) {
    return {
      statusCode: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Invalid JSON body." }),
    };
  }

  // The browser supplies user and assistant turns. The system prompt is attached
  // here and any system, developer, or tool role from the client is dropped.
  const built = buildModelMessages(body.messages);
  if (built.error) {
    return {
      statusCode: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: built.error }),
    };
  }

  let apiResponse;
  try {
    const postData = JSON.stringify({
      model: MODEL,
      messages: built.messages,
      temperature: 1,
      max_completion_tokens: 1600,
    });

    const options = {
      hostname: "api.openai.com",
      path: "/v1/chat/completions",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "Content-Length": Buffer.byteLength(postData),
      },
      timeout: OPENAI_TIMEOUT_MS,
    };

    apiResponse = await new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve({ status: res.statusCode, data }));
      });

      req.on("timeout", () => {
        req.destroy();
        reject(new Error("Request timed out"));
      });

      req.on("error", (error) => reject(error));
      req.write(postData);
      req.end();
    });
  } catch (error) {
    console.error("ai-chat: request failed:", error && error.message ? error.message : error);
    return {
      statusCode: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        reply: "Our AI assistant is temporarily unavailable. Please try again in a moment, or explore our state-by-state guides for information on senior benefits.",
      }),
    };
  }

  if (apiResponse.status < 200 || apiResponse.status >= 300) {
    console.error("ai-chat: upstream non-2xx:", apiResponse.status, String(apiResponse.data || "").slice(0, 300));
    return {
      statusCode: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        reply: "Our AI assistant is temporarily unavailable. Please try again in a moment, or explore our state-by-state guides for information on senior benefits.",
      }),
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(apiResponse.data);
  } catch (err) {
    console.error("ai-chat: invalid JSON from upstream");
    return {
      statusCode: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        reply: "Our AI assistant encountered an issue processing your request. Please try again or browse our guides for help.",
      }),
    };
  }

  const modelReply =
    parsed &&
    parsed.choices &&
    parsed.choices[0] &&
    parsed.choices[0].message &&
    parsed.choices[0].message.content
      ? parsed.choices[0].message.content
      : "I'm not sure how to respond to that right now, but you can try asking again or browse our senior benefits guides for help.";

  const reply = enforceApprovedLinks(modelReply);

  return {
    statusCode: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ reply, links: linkLabels(reply) }),
  };
};

exports.isAllowedOrigin = isAllowedOrigin;
exports.refererIsAllowed = refererIsAllowed;
exports.getCorsHeaders = getCorsHeaders;
