(() => {
  "use strict";

  // Everything is scoped to this document. A reload cannot restart a run.
  let selected = null;
  let job = null;
  let timer;
  let guard;
  let popup = null;
  const changed = "The chat changed or closed. Check the recipient before starting again.";
  const draft = "You have a draft in WhatsApp. Send or clear it before starting.";
  const active = () => job?.state === "running" || job?.state === "paused";

  function badge(state) {
    if (chrome.runtime?.id) {
      chrome.runtime.sendMessage({ type: "badge", state }).catch(() => {});
    }
  }

  // Notify only an open popup. In particular, don't wait for a poll after a send.
  function notifyPopup() {
    if (!popup) return;
    try { popup.postMessage("changed"); } catch { popup = null; }
  }

  function visible(element) {
    return element?.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
  }

  // Read only the open conversation header and footer, never the chat list or history.
  function currentChat() {
    const main = document.querySelector("#main");
    const header = main?.querySelector("header");
    const footer = main?.querySelector("footer");
    const editor = footer?.querySelector(
      '[contenteditable="true"][role="textbox"], [contenteditable="true"][data-lexical-editor="true"]'
    );
    if (!header || !visible(editor)) return selected = null;

    const title = header.querySelector('[data-testid="conversation-info-header-chat-title"]') ||
      header.querySelector('span[dir="auto"][title], span[title][dir="ltr"], span[title][dir="rtl"]') ||
      header.querySelector('span[dir="auto"], span[title]');
    const name = (title?.getAttribute("title") || title?.innerText || "").trim();
    if (!name || !visible(title)) return selected = null;

    // Check node identity as well as the displayed name, including on repeated names.
    if (selected?.title !== title || selected.name !== name ||
        selected.editor !== editor || selected.footer !== footer) {
      selected = { name, title, editor, footer, token: crypto.randomUUID() };
    }
    return selected;
  }

  function finish(state, note = "") {
    clearTimeout(timer);
    clearInterval(guard);
    job.state = state;
    job.note = note;
    job.target = null;
    job.due = null;
    badge(state);
    notifyPopup();
  }

  function pause(note = "") {
    if (job?.state !== "running") return;
    clearTimeout(timer);
    job.remaining = job.due == null ? 0 : Math.max(0, job.due - Date.now());
    job.due = null;
    job.state = "paused";
    job.note = note;
    badge(job.state);
    notifyPopup();
  }

  function checkTarget() {
    if (!active()) return false;
    if (!chrome.runtime?.id || currentChat() !== job.target) {
      finish("error", changed);
    } else if (!navigator.onLine) {
      finish("error", "You’re offline. Check your connection before starting again.");
    } else if (document.hidden) {
      pause("Paused while the tab was hidden. Select Resume to continue.");
    } else if ([...document.querySelectorAll('[aria-modal="true"], [role="dialog"]')].some(visible)) {
      finish("error", "WhatsApp is showing a dialog. Review it before starting again.");
    }
    return job.state === "running";
  }

  // WhatsApp may render emoji as images and newlines as separate paragraphs.
  function plainText(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
    if (node.nodeName === "IMG") return node.dataset.plainText || node.alt || "\uFFFC";
    if (node.nodeName === "BR") return "\n";
    let result = "";
    for (const child of node.childNodes) {
      if (child.previousSibling && ["P", "DIV"].includes(child.nodeName)) result += "\n";
      result += plainText(child);
    }
    return result;
  }

  function normalized(text) {
    return text.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ")
      .replace(/[\u200b\ufe0f]/g, "").trim();
  }

  function sendButton(footer) {
    const icons = footer.querySelectorAll(
      '[data-icon="send"], [data-icon="send-filled"], [data-icon="wds-ic-send-filled"], ' +
      '[data-testid="compose-btn-send"], button[aria-label="Send"], [role="button"][aria-label="Send"]'
    );
    const buttons = new Set();
    for (const icon of icons) {
      const button = icon.closest('button, [role="button"]');
      if (visible(button) && footer.contains(button) &&
          !button.matches(':disabled, [aria-disabled="true"]')) buttons.add(button);
    }
    return buttons.size === 1 ? [...buttons][0] : null;
  }

  function insertMessage(editor, message) {
    editor.focus({ preventScroll: true });
    if (!checkTarget() || normalized(plainText(editor))) throw new Error(draft);
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    // Supply plain text to the editor's normal paste handler without accessing the clipboard.
    const data = new DataTransfer();
    data.setData("text/plain", message);
    const unhandled = editor.dispatchEvent(new ClipboardEvent("paste", {
      bubbles: true, cancelable: true, composed: true, clipboardData: data
    }));
    if (unhandled && !normalized(plainText(editor))) {
      if (!checkTarget() || document.activeElement !== editor) throw new Error(changed);
      document.execCommand("insertText", false, message);
    }
  }

  function schedule(delay) {
    job.due = Date.now() + delay;
    timer = setTimeout(sendNext, delay);
  }

  // Only wait for a UI change. A failed click is never repeated.
  async function waitFor(test, failure) {
    const end = Date.now() + 3000;
    while (Date.now() < end) {
      const value = test();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    throw new Error(failure);
  }

  async function sendNext() {
    if (!checkTarget()) return;
    if (job.due && Date.now() - job.due > 5000) {
      pause("The timer was delayed. Check the chat and select Resume to continue.");
      return;
    }
    const { editor, footer } = job.target;
    const { message, count, loop, interval } = job.config;
    job.pending = true;
    job.due = null;
    try {
      if (!job.prepared) {
        if (normalized(plainText(editor)) || sendButton(footer)) throw new Error(draft);
        insertMessage(editor, message);
        job.prepared = true;
      }

      const button = await waitFor(() => {
        if (!checkTarget()) return true;
        if (normalized(plainText(editor)) !== normalized(message)) return false;
        return sendButton(footer);
      }, "Relay couldn’t verify the message or Send button. Check your draft in WhatsApp.");

      // Re-check after the asynchronous wait and before the sole click.
      if (!checkTarget()) return;
      if (sendButton(footer) !== button || normalized(plainText(editor)) !== normalized(message)) {
        throw new Error("The draft changed. Review it in WhatsApp before continuing.");
      }
      button.click();
      job.prepared = false;
      await waitFor(() => {
        if (!active()) return true;
        if (currentChat() !== job.target) throw new Error(changed);
        return !normalized(plainText(editor));
      }, "WhatsApp didn’t clear the message box. Check the chat before trying again.");
      if (!active()) return;

      job.sent++;
      if (!loop && job.sent >= count) {
        finish("done");
      } else if (job.state === "paused") {
        job.remaining = interval * 1000;
      } else {
        // Schedule from acceptance, so slow tabs can never accumulate a burst.
        schedule(interval * 1000);
      }
    } catch (error) {
      if (active()) finish("error", error.name === "Error" ? error.message :
        "Relay couldn’t send the message. Check the chat and your draft.");
    } finally {
      job.pending = false;
      notifyPopup();
    }
  }

  function valid(config) {
    if (!["once", "repeat", "loop"].includes(config?.mode) ||
        (config.mode === "once" && config.count !== 1) ||
        config.loop !== (config.mode === "loop")) return false;
    return typeof config.message === "string" && normalized(config.message) &&
      config.message.length <= 500 && typeof config.loop === "boolean" &&
      Number.isInteger(config.interval) && config.interval >= 1 && config.interval <= 3600 &&
      Number.isInteger(config.count) && config.count >= 1 && config.count <= 999;
  }

  function start(request) {
    if (active() || job?.pending) return;
    if (!valid(request.config)) throw new Error("Check your message and sending options.");
    const chat = currentChat();
    if (!chat || request.token !== chat.token || request.confirmed !== true) {
      throw new Error(changed);
    }
    job = {
      target: chat, token: chat.token, config: request.config, state: "running", sent: 0,
      note: "", due: null, pending: false, prepared: false
    };
    badge("running");
    guard = setInterval(checkTarget, 500);
    sendNext();
  }

  function snapshot() {
    const chat = currentChat();
    if (active() && chat !== job.target) finish("error", changed);
    // A previous conversation's message must never prefill a different conversation.
    if (job && job.token !== chat?.token) {
      const interrupted = job.note === changed || job.pending;
      if (!job.pending) {
        job = interrupted && chat ? { token: chat.token, state: "error", note: changed } : null;
        badge(job?.state || "idle");
      }
      return {
        chat: chat && { name: chat.name, token: chat.token },
        state: interrupted ? "error" : "idle", note: interrupted ? changed : "",
        pending: !!job?.pending
      };
    }
    return {
      chat: chat && { name: chat.name, token: chat.token },
      state: job?.state || "idle",
      config: job?.config, sent: job?.sent || 0, note: job?.note,
      due: job?.due, remaining: job?.remaining, pending: !!job?.pending
    };
  }

  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== "progress" || port.sender?.url !== chrome.runtime.getURL("popup.html")) return;
    popup = port;
    port.onDisconnect.addListener(() => { if (popup === port) popup = null; });
  });

  chrome.runtime.onMessage.addListener((request, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("popup.html")) return;
    try {
      switch (request.type) {
        case "status": break;
        case "start": start(request); break;
        case "pause": pause(); break;
        case "resume":
          if (job?.state === "paused" && !job.pending && !document.hidden) {
            job.state = "running";
            job.note = "";
            if (checkTarget()) {
              badge("running");
              schedule(job.remaining);
            }
          }
          break;
        case "stop": if (active()) finish("stopped"); break;
        default: return;
      }
      respond(snapshot());
    } catch (error) {
      respond({ ...snapshot(), note: error.message });
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause("Paused while the tab was hidden. Select Resume to continue.");
  });
  // Stop before a user action can switch the target or modify a prepared draft.
  document.addEventListener("pointerdown", event => {
    if (active() && event.isTrusted && event.target.closest("#pane-side, #side, #main footer")) {
      finish("stopped", "Sending stopped because you selected a chat or clicked the message box.");
    }
  }, true);
  document.addEventListener("keydown", event => {
    if (!active() || !event.isTrusted) return;
    if (event.key === "Escape" || event.target.closest?.('#main [contenteditable="true"]')) {
      finish("stopped");
    }
  }, true);
  window.addEventListener("offline", () => {
    if (active()) finish("error", "You’re offline. Check your connection before starting again.");
  });
  window.addEventListener("pagehide", () => { if (active()) finish("stopped"); });
  badge("idle");
})();
