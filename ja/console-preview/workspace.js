const page = document.body.dataset.consolePage;
const config = window.NAGIPORT_CONSOLE;
const tabs = {
  activity: "Activity", go: "Go", api: "API", providers: "BYOK",
  controls: "Controls", mcp: "MCP", slack: "Slack", "workspace-settings": "Settings",
};
const consoleRoot = new URL("../", location.href);
const liveSettings = ["workspace", "members", "service-accounts", "billing", "security", "privacy", "speed-test", "account"];
const backendActions = new Map();
let apiBase;

function isLocal(url) {
  return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

function backendUrl(value) {
  const url = new URL(value, apiBase);
  if (url.origin !== apiBase.origin || url.username || url.password) throw new Error("Invalid backend route");
  return url;
}

function loginUrl() {
  const url = backendUrl(config.loginPath);
  url.searchParams.set("return_to", new URL(page === "login" ? "activity/" : page + "/", consoleRoot).href);
  return url.href;
}

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showConnectState(text, link, retry) {
  const status = document.querySelector("[data-connection-status]");
  status.replaceChildren(makeElement("span", text));
  if (link) {
    const button = makeElement("a", "Sign in to Nagiport", "button");
    button.href = link;
    status.append(document.createElement("br"), button);
  }
  if (retry) {
    const button = makeElement("button", "Retry", "button");
    button.type = "button";
    button.addEventListener("click", loadPage, { once: true });
    status.append(document.createElement("br"), button);
  }
  status.hidden = false;
}

function renderLivePage(data) {
  if (data?.version !== 1 || typeof data.workspaceName !== "string"
      || !data.panels || typeof data.panels !== "object" || Array.isArray(data.panels)) {
    throw new Error("Invalid console response");
  }
  const panelElements = Array.from(document.querySelectorAll("[data-panel]"));
  for (const element of panelElements) {
    const entries = data.panels[element.dataset.panel] ?? [];
    if (!Array.isArray(entries)) throw new Error("Invalid console panel");
    const rows = makeElement("div", "", "card live-rows");
    for (const item of entries) {
      if (!item || typeof item.title !== "string") throw new Error("Invalid console row");
      const row = makeElement("div", "", "row");
      const name = makeElement("span", item.title);
      if (typeof item.detail === "string") name.append(makeElement("small", item.detail));
      row.append(name);
      if (item.value != null) row.append(makeElement("span", String(item.value)));
      if (typeof item.href === "string" && typeof item.actionLabel === "string") {
        const target = makeElement("a", item.actionLabel, "button");
        target.href = backendUrl(item.href).href;
        row.append(target);
      }
      if (typeof item.percent === "number" && Number.isFinite(item.percent)) {
        const progress = document.createElement("progress");
        progress.max = 100;
        progress.value = Math.min(100, Math.max(0, item.percent));
        progress.setAttribute("aria-label", item.title);
        row.append(progress);
      }
      if (element.dataset.panel === "models") {
        row.dataset.model = [item.title, item.detail].filter(Boolean).join(" ");
        row.dataset.tags = Array.isArray(item.tags) ? item.tags.join(" ") : "";
      }
      rows.append(row);
    }
    if (!rows.childElementCount) rows.append(makeElement("p", "Nothing to display yet.", "empty"));
    element.replaceChildren(rows);
    if (element.dataset.panel === "models" && entries.length) {
      const empty = makeElement("p", "No matching models.", "no-models");
      empty.setAttribute("data-no-models", "");
      empty.hidden = true;
      element.append(empty);
    }
  }
  backendActions.clear();
  for (const [name, target] of Object.entries(data.actions ?? {})) {
    if (typeof target === "string") backendActions.set(name, backendUrl(target).href);
  }
  for (const element of document.querySelectorAll("[data-copy]")) {
    const value = data.labels?.[element.dataset.copy];
    element.hidden = typeof value !== "string";
    if (!element.hidden) element.textContent = value;
  }
  for (const element of document.querySelectorAll("[data-example], [data-sample]:not([data-copy])")) {
    element.hidden = true;
  }
  document.querySelector("[data-workspace-name]").textContent = data.workspaceName;
  document.querySelector("[data-workspace-initial]").textContent = Array.from(data.workspaceName.trim())[0] || "N";
  document.querySelector("[data-console-mode]").textContent = "Connected";
  document.querySelector("[data-connection-status]").hidden = true;
  document.querySelector("[data-console-content]").hidden = false;
  filterModels();
}

async function loadPage() {
  const content = document.querySelector("[data-console-content]");
  content.hidden = true;
  document.querySelector("[data-console-mode]").textContent = "";
  showConnectState("Loading your workspace…");
  try {
    const response = await fetch(backendUrl(`pages/${page}`), {
      credentials: "include", headers: { Accept: "application/json" }, cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) return showConnectState("Sign in to view your workspace.", loginUrl());
    if (response.status === 403) return showConnectState("You do not have access to this workspace.");
    if (!response.ok) throw new Error("Console API request failed");
    renderLivePage(await response.json());
  } catch {
    showConnectState("Unable to load this workspace.", null, true);
  }
}

const details = {
  "provider-key": ["Add provider key", "Connect a provider to use your own models and credentials."],
  "connect-agents": ["Connect other coding agents", "Connect coding agents to your workspace using the setup guide."],
  subscription: ["Manage subscription", "Review your plan and renewal date."],
  privacy: ["Manage privacy", "Workspace policies govern data training and available regions."],
  credits: ["Buy credits", "Additional usage is billed to the workspace."],
  logs: ["Request logs", "Review recent requests, outcomes, and latency."],
  audit: ["Audit log", "Review changes to your workspace and permissions."],
  "model-options": ["Model options", "Use the search and status filters to find a model."],
  reservation: ["Add reservation", "Set aside a provider or model for specific members."],
  policy: ["Add policy", "Choose who the policy applies to and set a limit."],
  mcp: ["Connect an MCP server", "Use an approved server to add tools to your workspace."],
  "slack-invite": ["Invite people", "Add people to your workspace before connecting Slack."],
  avatar: ["Workspace avatar", "Add an image to identify your workspace."],
};

const query = document.querySelector("[data-model-search]");
let modelFilter = "";
function filterModels() {
  if (!query) return;
  const search = query.value.trim().toLowerCase();
  const rows = Array.from(document.querySelectorAll("[data-model]"));
  for (const row of rows) {
    row.hidden = !row.dataset.model.toLowerCase().includes(search)
      || Boolean(modelFilter && !row.dataset.tags.split(" ").includes(modelFilter));
  }
  const empty = document.querySelector("[data-no-models]");
  if (empty) empty.hidden = rows.some(row => !row.hidden);
}

function initTabs() {
  query?.addEventListener("input", filterModels);
  const filters = Array.from(document.querySelectorAll("[data-model-filter]"));
  for (const button of filters) {
    button.addEventListener("click", () => {
      modelFilter = button.dataset.modelFilter;
      for (const option of filters) option.setAttribute("aria-pressed", String(option === button));
      filterModels();
    });
  }

  const settings = Array.from(document.querySelectorAll("[data-settings-tab]"));
  function activateSettings(section) {
    if (!liveSettings.includes(section) && section !== "general") return;
    for (const option of settings) option.setAttribute("aria-pressed", String(option.dataset.settingsTab === section));
    for (const panel of document.querySelectorAll("[data-settings-section]")) panel.hidden = panel.dataset.settingsSection !== section;
  }
  for (const item of settings) {
    item.addEventListener("click", () => {
      history.replaceState(null, "", "#" + item.dataset.settingsTab);
      activateSettings(item.dataset.settingsTab);
    });
  }
  addEventListener("hashchange", () => activateSettings(location.hash.slice(1) || "general"));
  activateSettings(location.hash.slice(1) || "general");
  document.querySelector("[data-settings-search]")?.addEventListener("input", event => {
    const value = event.target.value.trim().toLowerCase();
    for (const item of settings) item.hidden = !item.textContent.toLowerCase().includes(value);
  });
}

function initDialogs() {
  const dialog = document.querySelector("#console-dialog");
  const title = dialog.querySelector("h2");
  const body = dialog.querySelector("#dialog-body");
  dialog.querySelector(".close").addEventListener("click", event => {
    event.preventDefault();
    dialog.close();
  });

  function openSearch() {
    if (dialog.open) dialog.close();
    title.textContent = "Search console";
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "Search tabs";
    input.setAttribute("aria-label", "Search tabs");
    const results = makeElement("div", "", "dialog-links");
    const links = Object.entries(tabs).map(([route, label]) => {
      const link = makeElement("a", label);
      link.href = new URL(route + "/", consoleRoot);
      return link;
    });
    results.append(...links);
    input.addEventListener("input", () => {
      for (const link of links) link.hidden = !link.textContent.toLowerCase().includes(input.value.trim().toLowerCase());
    });
    body.replaceChildren(input, results);
    dialog.showModal();
    input.focus();
  }
  document.querySelector("[data-search-open]").addEventListener("click", openSearch);
  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
    }
  });
  for (const button of document.querySelectorAll("[data-action]")) {
    button.addEventListener("click", () => {
      const action = button.dataset.action;
      if (backendActions.has(action)) {
        location.assign(backendActions.get(action));
        return;
      }
      const [name, summary] = details[action];
      title.textContent = button.dataset.title || name;
      body.replaceChildren(makeElement("p", summary), makeElement("p",
        apiBase ? "This action is not available for this workspace." : "Demo workspace. Changes are not sent to a server."));
      dialog.showModal();
    });
  }
}

function init() {
  if (config?.apiBase) {
    const address = new URL(config.apiBase, location.href);
    if ((!isLocal(address) && address.protocol !== "https:") || address.username || address.password || address.search || address.hash) {
      if (page !== "login") {
        document.querySelector("[data-console-content]").hidden = true;
        showConnectState("The console connection is not configured correctly.");
      }
      return;
    }
    if (!address.pathname.endsWith("/")) address.pathname += "/";
    apiBase = address;
  }
  if (page === "login") {
    if (apiBase) {
      const link = document.querySelector("[data-login-action]");
      link.href = loginUrl();
      link.textContent = "ログイン";
      document.querySelector("[data-login-copy]").textContent = "Nagiportアカウントでコンソールを開きます。";
    }
    return;
  }
  initTabs();
  initDialogs();
  if (apiBase) loadPage();
}

init();
