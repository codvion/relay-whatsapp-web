"use strict";

const byId = id => document.getElementById(id);
const message = byId("message");
const interval = byId("interval");
const count = byId("count");
const loop = byId("loop");
const once = byId("once");
const modes = document.querySelectorAll('[name="mode"]');
const library = byId("library");
const templates = byId("templates");
const start = byId("start");
const pause = byId("pause");
const stop = byId("stop");
const statusPill = byId("status");
const connect = byId("connect");
const dialog = byId("confirm");
const steppers = document.querySelectorAll("[data-step]");
const labels = {
  idle: "Ready", running: "Running", paused: "Paused", stopped: "Stopped",
  done: "Complete", error: "Stopped", waiting: "Waiting"
};
let tabId;
let state = {};
let initialized = false;
let edited = false;
let submitting = false;
let polling = false;
let review = null;
let version = 0;
let reviewError = "";

function readConfig() {
  return {
    message: message.value.trim(),
    interval: once.checked ? 10 : interval.valueAsNumber,
    count: once.checked ? 1 : loop.checked ? 5 : count.valueAsNumber,
    mode: once.checked ? "once" : loop.checked ? "loop" : "repeat",
    loop: loop.checked
  };
}

function validationError() {
  if (!message.value.replace(/[\u200b\ufe0f]/g, "").trim()) return "Enter a message first.";
  if (once.checked) return "";
  if (!interval.validity.valid) return "Enter a whole number of seconds from 1 to 3,600.";
  if (!loop.checked && !count.validity.valid) return "Enter a whole number of messages from 1 to 999.";
  return "";
}

function formatTime(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const two = number => String(number).padStart(2, "0");
  return two(Math.floor(seconds / 60)) + ":" + two(seconds % 60);
}

function renderTimer() {
  let value = "--:--";
  if (state.state === "paused") value = formatTime(state.remaining);
  if (state.state === "running") value = state.due ? formatTime(state.due - Date.now()) : "00:00";
  byId("timer").textContent = value;
}

function render() {
  const running = state.state === "running";
  const paused = state.state === "paused";
  const locked = running || paused || state.pending || submitting;
  const config = readConfig();
  const invalid = validationError();
  const notice = reviewError || (!edited && state.note) || (edited && message.value && invalid) || "";

  byId("notice").textContent = notice;
  byId("notice").hidden = !notice;
  byId("length").textContent = message.value.length + " / " + message.maxLength;
  interval.style.setProperty("--digits", Math.max(2, Math.min(5, interval.value.length)));
  for (const input of [message, interval, templates, ...modes]) input.disabled = !!locked;
  byId("settings").hidden = once.checked;
  byId("stats").hidden = once.checked && !locked && (edited || !state.sent);
  pause.hidden = once.checked;
  stop.hidden = once.checked && !locked;
  count.disabled = !!locked || loop.checked;
  count.hidden = loop.checked;
  byId("countStepper").querySelector(".infinity").hidden = !loop.checked;
  for (const button of steppers) {
    const input = button.closest(".stepper").querySelector("input");
    const atLimit = button.dataset.step === "1" ? input.max : input.min;
    button.disabled = input.disabled || input.valueAsNumber === Number(atLimit);
  }

  let display = edited ? "idle" : state.state;
  if (!state.chat && display !== "error") display = "waiting";
  byId("contactLabel").textContent = state.chat ? "Selected chat" : "WhatsApp Web";
  const name = state.chat?.name || state.hint || "Select a chat in WhatsApp";
  byId("contactName").textContent = name;
  byId("contactName").title = name;
  connect.hidden = !state.action;
  connect.textContent = state.action === "reload" ? "Reload" : "Open ↗";
  statusPill.hidden = !!state.action;
  statusPill.dataset.state = display;
  statusPill.textContent = labels[display];

  byId("sentCount").textContent = edited ? 0 : (state.sent || 0);
  byId("total").textContent = " / " + (config.loop ? "∞" : (config.count || "–"));
  renderTimer();

  start.querySelector("span").textContent = paused ? "Resume" : once.checked ? "Review & send" : "Start";
  start.querySelector("use").setAttribute("href", once.checked && !paused ? "#sent" : "#play");
  start.disabled = !state.chat || running || state.pending || submitting || !!invalid;
  pause.disabled = !running || submitting;
  stop.disabled = !(running || paused) || submitting;
}

function update(next) {
  if (review && (next.chat?.token !== review.token || ["running", "paused"].includes(next.state))) {
    dialog.close();
    review = null;
    reviewError = "The chat changed. Check the recipient again.";
    edited = false;
  }
  if (state.chat && state.chat.token !== next.chat?.token) {
    if (library.open) library.close();
    message.value = "";
    once.checked = true;
    count.value = "5";
    interval.value = "10";
    edited = false;
  }
  state = next;
  if (next.config && (!initialized || (edited && ["running", "paused"].includes(next.state)))) {
    message.value = next.config.message;
    interval.value = next.config.interval;
    count.value = next.config.mode === "repeat" ? next.config.count : 5;
    byId(next.config.mode).checked = true;
    edited = false;
  }
  initialized = true;
  render();
}

async function request(command) {
  const requestVersion = ++version;
  try {
    const next = await chrome.tabs.sendMessage(tabId, command, { frameId: 0 });
    if (version === requestVersion) update(next);
  } catch {
    if (version === requestVersion) {
      update({ action: "reload", hint: "Reload WhatsApp Web" });
    }
  }
}

async function refresh() {
  if (polling || submitting || tabId == null) return;
  polling = true;
  try {
    await request({ type: "status" });
  } finally {
    polling = false;
  }
}

async function command(type, details = {}) {
  if (submitting) return;
  submitting = true;
  edited = false;
  render();
  try {
    await request({ type, ...details });
  } finally {
    submitting = false;
    render();
  }
}

function onEdit() {
  reviewError = "";
  edited = true;
  render();
}

for (const input of [message, interval, count, ...modes]) input.addEventListener("input", onEdit);
for (const button of document.querySelectorAll("#choices button")) {
  button.addEventListener("click", () => {
    const text = button.querySelector("span").textContent;
    const draft = message.value + (message.value ? "\n" : "") + text;
    library.close();
    if (draft.length > message.maxLength) {
      reviewError = "Shorten your draft to make room for this template.";
      render();
      return;
    }
    message.value = draft;
    onEdit();
    message.focus();
  });
}
templates.addEventListener("click", () => library.showModal());
byId("closeLibrary").addEventListener("click", () => library.close());
for (const button of steppers) {
  button.addEventListener("click", () => {
    const input = button.closest(".stepper").querySelector("input");
    if (button.dataset.step === "1") input.stepUp();
    else input.stepDown();
    onEdit();
  });
}

start.addEventListener("click", () => {
  if (state.state === "paused") return command("resume");
  if (start.disabled || !state.chat || validationError()) return;
  const config = readConfig();
  reviewError = "";
  byId("confirmTitle").textContent = once.checked ? "Send this message?" : "Start sending?";
  byId("send").textContent = once.checked ? "Confirm & send" : "Confirm & start";
  review = { token: state.chat.token, config };
  byId("recipient").textContent = state.chat.name;
  byId("preview").textContent = config.message;

  const pace = config.interval === 1 ? "every second" : "every " + config.interval + " seconds";
  let summary = "This message will be sent once, immediately.";
  if (config.loop) {
    summary = "Send now, then " + pace + " until you pause or stop. Closing this popup won’t stop the loop.";
  } else if (config.count > 1) {
    summary = "Send " + config.count + " messages in total. The first goes out now, then one " + pace + ".";
  }
  byId("summary").textContent = summary;
  dialog.showModal();
});
byId("cancel").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => { review = null; });
byId("send").addEventListener("click", () => {
  if (!review || !dialog.open || submitting) return;
  const approved = review;
  review = null;
  dialog.close();
  command("start", { ...approved, confirmed: true });
});
pause.addEventListener("click", () => command("pause"));
stop.addEventListener("click", () => command("stop"));
connect.addEventListener("click", () => {
  if (state.action === "reload") chrome.tabs.reload(tabId);
  if (state.action === "open") chrome.tabs.create({ url: "https://web.whatsapp.com/" });
  window.close();
});

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith("https://web.whatsapp.com/")) {
    update({ action: "open", hint: "Open WhatsApp Web" });
    return;
  }
  tabId = tab.id;
  await refresh();
  if (!state.action) {
    const port = chrome.tabs.connect(tabId, { frameId: 0, name: "progress" });
    port.onMessage.addListener(refresh);
    port.onDisconnect.addListener(() => { void chrome.runtime.lastError; });
  }
  setInterval(refresh, 400);
  setInterval(renderTimer, 150);
}

init().catch(() => update({ action: "open", hint: "Open WhatsApp Web" }));
