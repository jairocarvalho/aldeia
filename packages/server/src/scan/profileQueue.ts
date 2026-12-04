import { fetchAldeiaPage } from "../http/aldeiaFetch.js";
import { getDb } from "../db/index.js";
import {
  applyProfileEnrichment,
  claimNextProfileJob,
  getCachedProfile,
  saveProfileCache,
} from "../db/scan.js";
import {
  characterProfileUrl,
  parseLastLoginFromProfileHtml,
} from "./parseCharacterProfile.js";

const PROFILE_MIN_INTERVAL_MS = 12_000;
const PROFILE_CACHE_MS = 12 * 60 * 60 * 1000;

let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;

async function processOneJob(): Promise<void> {
  const db = getDb();
  const job = claimNextProfileJob(db);
  if (!job) return;

  let lastLogin: string | null = null;
  const cached = getCachedProfile(db, job.candidateName, PROFILE_CACHE_MS);
  if (cached) {
    lastLogin = cached.lastLoginAt;
  } else {
    try {
      const html = await fetchAldeiaPage(
        characterProfileUrl(job.candidateName),
      );
      lastLogin = parseLastLoginFromProfileHtml(html);
      saveProfileCache(db, job.candidateName, lastLogin);
    } catch {
      /* evento permanece só com diff whoisonline */
    }
  }

  applyProfileEnrichment(
    db,
    job.eventId,
    lastLogin,
    job.subjectExitAt,
  );
}

function scheduleNext(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void tick();
  }, PROFILE_MIN_INTERVAL_MS);
}

async function tick(): Promise<void> {
  if (running) {
    scheduleNext();
    return;
  }
  running = true;
  try {
    await processOneJob();
  } finally {
    running = false;
    scheduleNext();
  }
}

export function startScanProfileQueue(): void {
  if (timer) return;
  void tick();
}

export function stopScanProfileQueue(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}