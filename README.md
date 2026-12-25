# Relay — Message Sender for WhatsApp Web

Relay is an independent Chrome extension for composing, reviewing, and sending a message to one chat you select manually. It uses Manifest V3 and runs locally in your browser.

**Use with consent.** Automated or unwanted messages may violate WhatsApp’s terms and result in account restrictions. Read the [WhatsApp Messaging Guidelines](https://www.whatsapp.com/legal/messaging-guidelines) before using automation. For customer messaging, review the [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy) and consider the official WhatsApp Business Platform.

## Install or update

1. Extract `Relay.zip` to a permanent folder. If you already have the unpacked Relay folder, use it directly.
2. In desktop Chrome, open `chrome://extensions` and enable **Developer mode**.
3. Select **Load unpacked** and choose the folder containing `manifest.json`.
4. Pin Relay from the Extensions menu. Look for the green paper plane.
5. Open [WhatsApp Web](https://web.whatsapp.com/) and sign in. Reload any WhatsApp Web tab that was already open.

If you updated the files in an existing extension folder, select **Reload** on its card in Chrome and refresh WhatsApp Web. Keep only one copy enabled. No build step, API key, or external account is needed for the extension.

## Send a message

1. Open the intended conversation in WhatsApp Web. Leave the WhatsApp message box empty.
2. Open Relay and verify **Selected chat**. If names are identical, check the phone number in WhatsApp before proceeding.
3. Write a message or choose **Templates**. Each template is appended to your draft and can be edited. The message limit is 500 UTF-16 code units, so some emoji count as more than one.
4. Choose a mode. Select **Review & send** or **Start**, then verify the recipient, message, and timing. Only the final confirmation starts sending.

| Mode | Behavior |
| --- | --- |
| Once (default) | Sends a single message after confirmation. |
| Repeat | Sends the first message immediately and stops at the selected total, including the first message. The default is 5 messages at 10-second intervals. |
| Loop | Sends immediately and repeats until paused, stopped, or interrupted by a safety check. |

Intervals range from 1 to 3,600 whole seconds. Repeat accepts a total of 1 to 999 messages. Intervals are measured after the message box clears. Delays can extend the interval. Relay never sends a burst to catch up.

## Monitor and stop

- **Closing the popup does not stop a run.** Reopen it in the same tab to view the countdown and count. The toolbar badge displays **ON** during a run.
- **Pause** freezes the countdown. **Resume** continues from the remaining time.
- **Stop** cancels future sends. With the popup closed, press **Esc** on the WhatsApp page to stop. A click already submitted to WhatsApp cannot be recalled.
- **Messages sent** counts submissions for which WhatsApp cleared the editor. It does not verify delivery, receipt, or reading.
- Hiding the tab or a substantial timer delay pauses the run. Changing the chat, editing in WhatsApp, going offline, or reloading the page can stop it.
- If Relay cannot verify the intended chat, editor contents, or Send button, it stops. Check WhatsApp for an unsent draft or a previous submission before trying again. Relay never retries an uncertain click.

## Privacy and permissions

Relay requests site access only to `https://web.whatsapp.com/*`. It checks the active conversation header, editor, and visible controls. It does not export contacts, read conversation history, access the system clipboard, or send analytics. It uses no remote scripts, external backend, or persistent message storage.

Unconfirmed text is held in the popup. Closing the popup discards unsaved changes. A confirmed run keeps its configuration in the WhatsApp tab’s memory so the controls can be reopened. A previous chat’s message is not prefilled in a different chat. Refreshing the tab resets the session. WhatsApp handles its own drafts, message transmission, and history.

## Before deployment

Relay interacts with the visible WhatsApp Web interface. Changes to that interface can break integration. This build was tested in Chrome with a simulated conversation. It has not been verified against a live WhatsApp account or reviewed by WhatsApp or the Chrome Web Store.

Start with **Message yourself** in **Once** mode and verify the recipient and message. Check cancellation, draft protection, and Stop in your own test chat before enabling repeats. Recheck after WhatsApp Web updates. Stop using automation if WhatsApp displays a warning or restriction.
