// One-tap copy for model IDs (used on the models pages).
(function () {
  var isEn = (document.documentElement.lang || "").indexOf("en") === 0;
  var LABEL = isEn ? "Copy" : "コピー";
  var DONE = isEn ? "Copied" : "コピーしました";

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy") ? resolve() : reject(new Error("copy failed"));
      } catch (e) {
        reject(e);
      }
      document.body.removeChild(ta);
    });
  }

  document.addEventListener("click", function (ev) {
    var btn = ev.target.closest ? ev.target.closest(".copy-id-btn") : null;
    if (!btn) return;
    var text = btn.getAttribute("data-copy") || "";
    if (!text) return;
    copyText(text).then(function () {
      btn.textContent = DONE;
      btn.classList.add("copied");
      setTimeout(function () {
        btn.textContent = LABEL;
        btn.classList.remove("copied");
      }, 1600);
    }).catch(function () {
      btn.textContent = text;
    });
  });
})();
