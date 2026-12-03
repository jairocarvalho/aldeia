import notifier from "node-notifier";
import { execFile } from "node:child_process";
import type { MatchResult } from "../rules/types.js";
import type { AppSettings } from "../db/index.js";

function playWindowsBeep(): void {
  if (process.platform === "win32") {
    execFile(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        "[console]::beep(880,200); [console]::beep(1100,250)",
      ],
      { windowsHide: true },
      () => {},
    );
  }
}

export function notifyMatch(match: MatchResult, settings: AppSettings): void {
  if (!settings.desktopNotifyEnabled) return;

  const title = `Aldeia: ${match.ruleName}`;
  const price =
    match.perUnitText != null
      ? `R$ ${match.comparedPrice.toFixed(2)} (${match.perUnitText})`
      : `R$ ${match.totalPrice.toFixed(2)}`;
  const message = `${match.name}\n${price} · ${match.seller}`;

  notifier.notify({
    title,
    message,
    open: match.url,
    timeout: 10,
    sound: false,
    wait: false,
  });

  if (settings.soundEnabled) {
    playWindowsBeep();
  }
}