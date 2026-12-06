"use strict";
document.querySelectorAll("[data-plan-picker]").forEach((picker) => {
  const options = [...picker.querySelectorAll("[data-plan-option]")];
  const status = picker.querySelector("[data-plan-status]");
  if (!status || !options.length) return;
  for (const button of options) {
    button.addEventListener("click", () => {
      picker.dataset.hasSelection = "true";
      for (const other of options) {
        const selected = other === button;
        other.setAttribute("aria-pressed", String(selected));
        other.closest(".np-plan-card").classList.toggle("is-selected", selected);
      }
      status.textContent = `選択中：${button.dataset.name}（月額${button.dataset.yen}円・税込）。申込みはコンソール（app.nagiport.com）から行えます。`;
    });
    button.hidden = false;
  }
});
