const notice = document.querySelector("#demo-notice");
let dismissNotice;
for (const button of document.querySelectorAll("[data-demo-action]")) {
  button.addEventListener("click", () => {
    clearTimeout(dismissNotice);
    notice.hidden = false;
    dismissNotice = setTimeout(() => { notice.hidden = true; }, 4500);
  });
}

const query = document.querySelector("[data-model-query]");
const state = document.querySelector("[data-model-state]");
if (query && state) {
  const rows = Array.from(document.querySelectorAll("[data-model]"));
  const empty = document.querySelector("[data-no-models]");
  const filter = () => {
    const name = query.value.trim().toLowerCase();
    for (const row of rows) {
      row.hidden = !row.dataset.model.toLowerCase().includes(name)
        || Boolean(state.value && state.value !== row.dataset.state);
    }
    empty.hidden = rows.some((row) => !row.hidden);
  };
  query.addEventListener("input", filter);
  state.addEventListener("change", filter);
}
