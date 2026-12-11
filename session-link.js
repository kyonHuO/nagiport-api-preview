// Reflects the visitor's console session in the site header.
// When a live session exists on app.nagiport.com, the header's login
// link becomes a console link — returning to the public site while
// signed in used to keep showing "Log in", which reads as being
// logged out. Anonymous visitors keep the login link unchanged.
(function () {
  "use strict";
  var link = document.querySelector("a.header-login");
  if (!link) return;
  fetch("https://app.nagiport.com/api/chat-token", { credentials: "include" })
    .then(function (resp) {
      if (!resp.ok) return;
      var en = (document.documentElement.lang || "ja").toLowerCase().indexOf("en") === 0;
      var label = en ? "Console" : "コンソール";
      link.href = "https://app.nagiport.com/account";
      var span = link.querySelector("span");
      if (span) span.textContent = label;
      link.setAttribute("aria-label", label);
    })
    .catch(function () { /* keep the login link */ });
})();
