// Nagiport chat page widget.
//
// Talks to the console chat API on app.nagiport.com with the visitor's
// own session cookie (same-site, so the cookie is sent cross-origin with
// credentials). The flow is: GET /api/chat-token for the session-bound
// CSRF token, GET /account/chat/api/models, then POST
// /account/chat/api/send (SSE) — the same protocol as the console chat.
//
// Product rule: the chat is usable only when logged in. Anonymous
// visitors (token request answers 401) get a "please log in" gate over
// the panel instead of a working chat.
//
// Assistant replies are rendered as Markdown (emphasis, tables, code,
// lists — the same subset as the console chat). Model reasoning
// (<think> blocks and reasoning_content deltas) is folded into a
// collapsible "reasoning" section that auto-collapses when the reply
// completes.
(function () {
  "use strict";
  var API = "https://app.nagiport.com";
  var root = document.getElementById("np-chat");
  if (!root) return;
  var lang = (document.documentElement.lang || "ja").toLowerCase().indexOf("en") === 0 ? "en" : "ja";
  var S = lang === "en" ? {
    errorGeneric: "Something went wrong. Please try again.",
    errorQuota: "Your plan quota or credit is not enough for this model. Please check your plan in the console.",
    errorLogin: "Your session has expired. Please log in again.",
    think: "Reasoning"
  } : {
    errorGeneric: "エラーが発生しました。もう一度お試しください。",
    errorQuota: "このモデルを使う利用枠・クレジットが足りません。コンソールでプランをご確認ください。",
    errorLogin: "ログインの有効期限が切れています。もう一度ログインしてください。",
    think: "推論"
  };

  var messagesEl = document.getElementById("np-chat-messages");
  var gateEl = document.getElementById("np-chat-gate");
  var form = document.getElementById("np-chat-form");
  var modelSelect = document.getElementById("np-chat-model");
  var input = document.getElementById("np-chat-input");
  var sendButton = document.getElementById("np-chat-send");
  var csrf = null;
  var conversationId = null;
  var streaming = false;

  // ------------------------------------------------------------------
  // Markdown rendering (escape-first; same subset as the console chat)
  // ------------------------------------------------------------------
  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderInline(escaped) {
    var held = [];
    function hold(html) {
      held.push(html);
      return "\u0000" + (held.length - 1) + "\u0000";
    }
    var out = escaped.replace(/`([^`\n]+)`/g, function (_, code) {
      return hold("<code>" + code + "</code>");
    });
    out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, function (_, label, url) {
      return hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + "</a>");
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    out = out.replace(/\u0000(\d+)\u0000/g, function (_, index) {
      return held[Number(index)];
    });
    return out;
  }

  function renderTable(lines, start) {
    function cells(line) {
      var trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
      return trimmed.split("|").map(function (cell) { return cell.trim(); });
    }
    var head = cells(lines[start]);
    var rows = [];
    var i = start + 2;
    while (i < lines.length && lines[i].indexOf("|") >= 0 && lines[i].trim() !== "") {
      rows.push(cells(lines[i]));
      i += 1;
    }
    var html = "<table><thead><tr>";
    head.forEach(function (cell) {
      html += "<th>" + renderInline(escapeHtml(cell)) + "</th>";
    });
    html += "</tr></thead><tbody>";
    rows.forEach(function (row) {
      html += "<tr>";
      row.forEach(function (cell) {
        html += "<td>" + renderInline(escapeHtml(cell)) + "</td>";
      });
      html += "</tr>";
    });
    html += "</tbody></table>";
    return { html: html, next: i };
  }

  function renderMarkdown(source) {
    var lines = String(source).split("\n");
    var html = "";
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var fence = /^```(\w*)\s*$/.exec(line);
      if (fence) {
        var code = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          code.push(lines[i]);
          i += 1;
        }
        i += 1;
        html += "<pre><code>" + escapeHtml(code.join("\n")) + "</code></pre>";
        continue;
      }
      if (line.trim() === "") { i += 1; continue; }
      var heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        var level = Math.min(heading[1].length + 2, 6);
        html += "<h" + level + ">" + renderInline(escapeHtml(heading[2])) + "</h" + level + ">";
        i += 1;
        continue;
      }
      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) { html += "<hr>"; i += 1; continue; }
      if (
        line.indexOf("|") >= 0 &&
        i + 1 < lines.length &&
        /^\|?[\s:|-]+\|$/.test(lines[i + 1].trim()) &&
        lines[i + 1].indexOf("-") >= 0
      ) {
        var table = renderTable(lines, i);
        html += table.html;
        i = table.next;
        continue;
      }
      if (/^\s*>/.test(line)) {
        var quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ""));
          i += 1;
        }
        html += "<blockquote>" + renderMarkdown(quote.join("\n")) + "</blockquote>";
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        var items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
          i += 1;
        }
        html += "<ul>" + items.map(function (item) {
          return "<li>" + renderInline(escapeHtml(item)) + "</li>";
        }).join("") + "</ul>";
        continue;
      }
      if (/^\s*\d+[.)]\s+/.test(line)) {
        var ordered = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          ordered.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
          i += 1;
        }
        html += "<ol>" + ordered.map(function (item) {
          return "<li>" + renderInline(escapeHtml(item)) + "</li>";
        }).join("") + "</ol>";
        continue;
      }
      var para = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !/^```/.test(lines[i]) &&
        !/^#{1,6}\s/.test(lines[i]) &&
        !/^\s*>/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i])
      ) {
        para.push(lines[i]);
        i += 1;
      }
      html += "<p>" + para.map(function (part) {
        return renderInline(escapeHtml(part));
      }).join("<br>") + "</p>";
    }
    return html;
  }

  // Split a reply into reasoning (<think>) and answer segments. An
  // unclosed <think> (still streaming) runs to the end of the text.
  function splitThink(text) {
    var segments = [];
    var rest = String(text);
    for (;;) {
      var open = rest.indexOf("<think>");
      if (open < 0) {
        if (rest) segments.push({ type: "text", text: rest });
        break;
      }
      if (open > 0) segments.push({ type: "text", text: rest.slice(0, open) });
      var close = rest.indexOf("</think>", open + 7);
      if (close < 0) {
        segments.push({ type: "think", text: rest.slice(open + 7) });
        break;
      }
      segments.push({ type: "think", text: rest.slice(open + 7, close) });
      rest = rest.slice(close + 8);
    }
    return segments;
  }

  function renderAssistant(bubble, final) {
    var segments = splitThink(bubble.content);
    if (bubble.reasoning) {
      segments.unshift({ type: "think", text: bubble.reasoning });
    }
    var lastThink = -1;
    segments.forEach(function (segment, index) {
      if (segment.type === "think") lastThink = index;
    });
    var html = segments.map(function (segment, index) {
      if (segment.type === "think") {
        var openAttr = !final && index === lastThink ? " open" : "";
        return (
          '<details class="np-think"' + openAttr + "><summary>" + S.think + "</summary>" +
          '<div class="np-think-body">' + escapeHtml(segment.text.trim()) + "</div></details>"
        );
      }
      return renderMarkdown(segment.text);
    }).join("");
    bubble.el.innerHTML = html;
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  // ------------------------------------------------------------------
  // Widget state
  // ------------------------------------------------------------------
  function showGate() {
    gateEl.hidden = false;
    modelSelect.disabled = true;
    input.disabled = true;
    sendButton.disabled = true;
  }
  function enable() {
    gateEl.hidden = true;
    modelSelect.disabled = false;
    input.disabled = false;
    sendButton.disabled = streaming;
  }
  function addMessage(role, text) {
    var el = document.createElement("div");
    el.className = "np-msg np-msg-" + role;
    el.textContent = text;
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }
  function clearHint() {
    var hint = messagesEl.querySelector(".chat-hint");
    if (hint) hint.remove();
  }

  function init() {
    fetch(API + "/api/chat-token", { credentials: "include" })
      .then(function (resp) {
        if (!resp.ok) throw new Error("login");
        return resp.json();
      })
      .then(function (data) {
        csrf = data.csrf_token;
        return fetch(API + "/account/chat/api/models", { credentials: "include" });
      })
      .then(function (resp) {
        if (!resp.ok) throw new Error("login");
        return resp.json();
      })
      .then(function (data) {
        var models = data.models || [];
        models.forEach(function (model) {
          var option = document.createElement("option");
          option.value = model.id;
          option.textContent = model.display_name || model.id;
          modelSelect.appendChild(option);
        });
        if (data.default) modelSelect.value = data.default;
        if (!models.length) throw new Error("login");
        enable();
      })
      .catch(function () {
        showGate();
      });
  }

  function handleEvent(block, bubble) {
    var eventName = "message";
    var dataLines = [];
    block.split("\n").forEach(function (line) {
      if (line.indexOf("event:") === 0) eventName = line.slice(6).trim();
      if (line.indexOf("data:") === 0) dataLines.push(line.slice(5).trim());
    });
    var data = dataLines.join("\n");
    if (eventName === "conversation") {
      try {
        var info = JSON.parse(data);
        if (info && info.id) conversationId = info.id;
      } catch (e) { /* ignore */ }
      return;
    }
    if (!data || data === "[DONE]") return;
    var item;
    try { item = JSON.parse(data); } catch (e) { return; }
    if (item && item.error) {
      bubble.failed = true;
      return;
    }
    var choices = item && item.choices;
    if (!choices || !choices[0] || !choices[0].delta) return;
    var delta = choices[0].delta;
    if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
      bubble.reasoning += delta.reasoning_content;
      renderAssistant(bubble, false);
    }
    if (typeof delta.content === "string" && delta.content) {
      bubble.content += delta.content;
      renderAssistant(bubble, false);
    }
  }

  function send(content) {
    streaming = true;
    sendButton.disabled = true;
    clearHint();
    addMessage("user", content);
    var bubble = {
      el: addMessage("assistant", ""),
      content: "",
      reasoning: "",
      failed: false
    };
    var body = { content: content, model: modelSelect.value, _csrf: csrf };
    if (conversationId) body.conversation_id = conversationId;
    function finish(errorText) {
      streaming = false;
      sendButton.disabled = false;
      if (errorText) {
        bubble.el.classList.add("np-msg-error");
        bubble.el.textContent = errorText;
      } else if (bubble.failed) {
        bubble.el.classList.add("np-msg-error");
        bubble.el.textContent = S.errorGeneric;
      } else {
        renderAssistant(bubble, true);
        if (!bubble.el.textContent.trim()) {
          bubble.el.classList.add("np-msg-error");
          bubble.el.textContent = S.errorGeneric;
        }
      }
    }
    fetch(API + "/account/chat/api/send", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (resp) {
      if (!resp.ok) {
        return resp.json().catch(function () { return null; }).then(function (data) {
          if (resp.status === 401 || resp.status === 403) {
            finish(S.errorLogin);
            showGate();
          } else if (resp.status === 402 || resp.status === 429) {
            finish(S.errorQuota);
          } else if (data && typeof data.detail === "string") {
            finish(data.detail);
          } else {
            finish(S.errorGeneric);
          }
        });
      }
      var reader = resp.body.getReader();
      var decoder = new TextDecoder();
      var buffer = "";
      function pump() {
        return reader.read().then(function (result) {
          if (result.done) {
            finish(null);
            return;
          }
          buffer += decoder.decode(result.value, { stream: true });
          var index;
          while ((index = buffer.indexOf("\n\n")) >= 0) {
            var block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            handleEvent(block, bubble);
          }
          return pump();
        }).catch(function () {
          finish(null);
        });
      }
      return pump();
    }).catch(function () {
      finish(S.errorGeneric);
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (streaming || !csrf) return;
    var content = input.value.trim();
    if (!content) return;
    input.value = "";
    send(content);
  });
  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  init();
})();
