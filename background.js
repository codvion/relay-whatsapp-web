// The tab owns the timer. The worker only updates its toolbar badge.
const badges = {
  running: ["#086655", "ON"],
  paused: ["#AD570B", "II"],
  done: ["#08795C", "✓"],
  error: ["#B83248", "!"],
  stopped: ["#086655", ""],
  idle: ["#086655", ""]
};

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "badge" || !Object.hasOwn(badges, message.state) ||
      sender.tab?.id == null || sender.frameId !== 0 ||
      !sender.url?.startsWith("https://web.whatsapp.com/")) return;

  const tabId = sender.tab.id;
  const [color, text] = badges[message.state];
  // A tab can disappear while Chrome is updating the badge.
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
});
