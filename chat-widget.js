// Nagiport home-page chat widget.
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
(function () {
  "use strict";
  var API = "https://app.nagiport.com";
  var root = document.getElementById("np-chat");
  if (!root) return;
  var lang = (document.documentElement.lang || "ja").toLowerCase().indexOf("en") === 0 ? "en" : "ja";
  var S = lang === "en" ? {
    errorGeneric: "Something went wrong. Please try again.",
    errorQuota: "Your plan quota or credit is not enough for this model. Please check your plan in the console.",
    errorLogin: "Your session has expired. Please log in again."
  } : {
    errorGeneric: "エラーが発生しました。もう一度お試しください。",
    errorQuota: "このモデルを使う利用枠・クレジットが足りません。コンソールでプランをご確認ください。",
    errorLogin: "ログインの有効期限が切れています。もう一度ログインしてください。"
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
      bubble.textContent = S.errorGeneric;
      bubble.classList.add("np-msg-error");
      return;
    }
    var choices = item && item.choices;
    if (choices && choices[0] && choices[0].delta && typeof choices[0].delta.content === "string") {
      bubble.textContent += choices[0].delta.content;
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  function send(content) {
    streaming = true;
    sendButton.disabled = true;
    clearHint();
    addMessage("user", content);
    var bubble = addMessage("assistant", "");
    var body = { content: content, model: modelSelect.value, _csrf: csrf };
    if (conversationId) body.conversation_id = conversationId;
    fetch(API + "/account/chat/api/send", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (resp) {
      if (!resp.ok) {
        return resp.json().catch(function () { return null; }).then(function (data) {
          bubble.classList.add("np-msg-error");
          if (resp.status === 401 || resp.status === 403) {
            bubble.textContent = S.errorLogin;
            showGate();
          } else if (resp.status === 402 || resp.status === 429) {
            bubble.textContent = S.errorQuota;
          } else if (data && typeof data.detail === "string") {
            bubble.textContent = data.detail;
          } else {
            bubble.textContent = S.errorGeneric;
          }
          streaming = false;
          sendButton.disabled = false;
        });
      }
      var reader = resp.body.getReader();
      var decoder = new TextDecoder();
      var buffer = "";
      function pump() {
        return reader.read().then(function (result) {
          if (result.done) {
            streaming = false;
            sendButton.disabled = false;
            if (!bubble.textContent) bubble.textContent = S.errorGeneric;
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
          streaming = false;
          sendButton.disabled = false;
        });
      }
      return pump();
    }).catch(function () {
      bubble.classList.add("np-msg-error");
      bubble.textContent = S.errorGeneric;
      streaming = false;
      sendButton.disabled = false;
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
