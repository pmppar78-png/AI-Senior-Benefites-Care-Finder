const chatWindow = document.getElementById("chatWindow");
const chatForm = document.getElementById("chatForm");
const userInput = document.getElementById("userInput");

// Conversation history (user and assistant turns). The system prompt lives in
// the Netlify function, which drops any other role.
let chatHistory = [];

const NON_SPONSORED_HOSTS = [
  "medicare.gov",
  "medicaid.gov",
  "va.gov",
  "ssa.gov",
  "usa.gov",
  "shiphelp.org",
  "naela.org",
  "dav.org",
  "benefitscheckup.org",
  "211.org",
  "rxassist.org",
  "needymeds.org",
  "acl.gov",
  "aarp.org",
  "usda.gov"
];

function appendMessage(role, text) {
  if (!chatWindow) return;
  const row = document.createElement("div");
  row.className = "message-row " + (role === "user" ? "user" : "assistant");

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  bubble.innerHTML = linkify(text);

  row.appendChild(bubble);
  chatWindow.appendChild(row);
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

const reEsc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// When the reply already names the link right before it ("Home Instead (https://...)" or
// "Home Instead: https://..."), keep one copy of the name: the link itself.
function collapseNamedLinks(text, labels) {
  if (!labels) return text;
  let out = text;
  for (const [url, label] of Object.entries(labels)) {
    const u = reEsc(url.replace(/\/$/, "")) + "\\/?";
    out = out.replace(new RegExp(reEsc(label) + "\\s*\\(\\s*(" + u + ")\\s*\\)", "g"), "$1");
    out = out.replace(new RegExp(reEsc(label) + "\\s*[:\\u2013\\u2014-]\\s*(" + u + ")", "g"), "$1");
    out = out.replace(new RegExp(reEsc(label) + "\\s+(" + u + ")", "g"), "$1");
  }
  return out;
}

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}


// Safe Markdown: the text is escaped before any tags are added.
// Allows bold, italics, headings, lists, paragraphs, and http(s) Markdown links.
function chatAnchorOpen(escapedUrl) {
  const rawUrl = escapedUrl.replace(/&amp;/g, "&");
  let host = "";
  try {
    if (/^\/(?!\/)/.test(rawUrl) && !/^[a-z][a-z0-9+.-]*:/i.test(rawUrl)) {
      host = '';
    } else {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      host = parsed.hostname.replace(/^www\./, "");
    }
  } catch (e) {
    return null;
  }
  const safeUrl = escapedUrl.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const official = host && (host.endsWith(".gov") || NON_SPONSORED_HOSTS.some((suffix) => host === suffix || host.endsWith("." + suffix)));
  const rel = official ? "noopener noreferrer" : "noopener noreferrer sponsored";
  return { host: host, html: '<a href="' + safeUrl + '" target="_blank" rel="' + rel + '" title="' + safeUrl + '">' };
}

function chatEmphasis(text) {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/\*([^\s*](?:[^*\n]*?[^\s*])?|[^\s*])\*/g, "<em>$1</em>");
}

function renderMarkdown(escaped) {
  const lines = String(escaped).split(String.fromCharCode(10));
  const out = [];
  let list = null;
  let para = [];
  function flushPara() {
    if (!para.length) return;
    out.push("<p>" + para.join("<br>") + "</p>");
    para = [];
  }
  function closeList() {
    if (!list) return;
    out.push("</" + list + ">");
    list = null;
  }
  function inline(line) {
    // Keep links and bare URLs out of emphasis processing.
    const saved = [];
    const mark = String.fromCharCode(0);
    line = line.split(mark).join("");
    function save(value) {
      saved.push(value);
      return mark + (saved.length - 1) + mark;
    }
    line = line.replace(/\[([^\[\]]+)\]\(((?:[^()]|\([^()]*\))*)\)/g, function (_, label, destination) {
      const url = destination.trim();
      const text = chatEmphasis(label);
      if (/^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url)) {
        const anchor = chatAnchorOpen(url);
        if (anchor) return save(anchor.html + text + "</a>");
      }
      return save(text);
    });
    line = line.replace(/https?:\/\/(?:[^\s<>&]|&amp;)+/gi, function (url) {
      return save(url);
    });
    line = chatEmphasis(line);
    return line.replace(new RegExp(mark + "(\\d+)" + mark, "g"), function (_, index) {
      return saved[Number(index)];
    });
  }
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      closeList();
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushPara();
      closeList();
      const level = Math.min(4, heading[1].length + 1);
      out.push("<h" + level + ">" + inline(heading[2]) + "</h" + level + ">");
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    const numbered = line.match(/^\d+\.\s+(.*)$/) || line.match(/^(\d+)[)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const kind = bullet ? "ul" : "ol";
      if (list !== kind) {
        closeList();
        out.push("<" + kind + ">");
        list = kind;
      }
      out.push("<li>" + inline((bullet || numbered)[bullet ? 1 : 2]) + "</li>");
      continue;
    }
    closeList();
    para.push(inline(line));
  }
  flushPara();
  closeList();
  return out.join("");
}

function linkify(text, labels) {
  if (!text) return "";
  text = collapseNamedLinks(text, labels);
  // First escape HTML entities in the text
  const escaped = renderMarkdown(escapeHtml(text));
  const urlRegex = /(https?:\/\/(?:[^\s<>&]|&amp;)+)/gi;
  // Existing Markdown anchors and HTML tags must not be linked again.
  return escaped.split(/(<a\b[^>]*>[\s\S]*?<\/a>|<[^>]+>)/gi).map(function (part, index) {
    if (index % 2 === 1) return part;
    return part.replace(urlRegex, (match) => {
      // Keep trailing punctuation and an unbalanced closing bracket out of the link.
      let url = match;
      let trail = "";
      for (;;) {
        const last = url.slice(-1);
        if (/[.,;:!?'"]/.test(last)) {
          trail = last + trail;
          url = url.slice(0, -1);
        } else if (last === ")" && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) {
          trail = last + trail;
          url = url.slice(0, -1);
        } else if (last === "]") {
          trail = last + trail;
          url = url.slice(0, -1);
        } else {
          break;
        }
      }
      const anchor = chatAnchorOpen(url);
      if (!anchor) return match;
      const rawUrl = url.replace(/&amp;/g, "&");
      const label = labels && (labels[rawUrl] || labels[rawUrl.replace(/\/$/, "")] || labels[rawUrl + "/"]);
      const displayName = escapeHtml(label || anchor.host);
      return anchor.html + displayName + "</a>" + trail;
    });
  }).join("");
}

async function sendMessage(message) {
  appendMessage("user", message);
  chatHistory.push({ role: "user", content: message });

  const pendingRow = document.createElement("div");
  pendingRow.className = "message-row assistant";
  const pendingBubble = document.createElement("div");
  pendingBubble.className = "message-bubble";
  pendingBubble.textContent = "Thinking…";
  pendingRow.appendChild(pendingBubble);
  chatWindow.appendChild(pendingRow);
  chatWindow.scrollTop = chatWindow.scrollHeight;

  try {
    const response = await fetch("/.netlify/functions/ai-chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ messages: chatHistory.slice(-16) })
    });

    const data = await response.json();
    const reply = data.reply || "Sorry, I didn’t receive a response. Please try again in a moment.";

    pendingBubble.innerHTML = linkify(reply, data.links);
    if (data.reply) chatHistory.push({ role: "assistant", content: data.reply });
  } catch (err) {
    pendingBubble.textContent =
      "I ran into a technical issue reaching the AI service. Please try again in a moment.";
    console.error(err);
  } finally {
    chatWindow.scrollTop = chatWindow.scrollHeight;
  }
}

if (chatForm && userInput) {
  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = userInput.value.trim();
    if (!text) return;
    userInput.value = "";
    sendMessage(text);
  });

  userInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      chatForm.dispatchEvent(new Event("submit"));
    }
  });
}

// Accessible FAQ accordion toggle (updates aria-expanded + .open)
(function(){
  function bindFaq(){
    document.querySelectorAll('.faq-question').forEach(function(btn){
      if (btn.dataset.sbcfFaqBound) return;
      btn.dataset.sbcfFaqBound = '1';
      btn.addEventListener('click', function(){
        var item = btn.closest('.faq-item');
        var expanded = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        if (item) item.classList.toggle('open', !expanded);
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindFaq);
  else bindFaq();
})();
