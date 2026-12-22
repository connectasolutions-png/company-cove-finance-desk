import type { AntiBanSettings } from "../types";

export const DEFAULT_ANTIBAN_SETTINGS: AntiBanSettings = {
  antiban_enabled: true,
  delay_min_sec: 8,
  delay_max_sec: 18,
  batch_size: 10,
  batch_pause_sec: 45,
  hourly_limit: 35,
  daily_limit: 120,
  quiet_hours_enabled: true,
  quiet_start_hour: 22,
  quiet_end_hour: 8,
  simulate_typing: true,
  spintax_enabled: true,
  dedup_window_hours: 24,
};

export function clampAntiBanSettings(raw: Partial<AntiBanSettings>): AntiBanSettings {
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const delayMin = clamp(raw.delay_min_sec, 2, 60, DEFAULT_ANTIBAN_SETTINGS.delay_min_sec);
  const delayMax = clamp(
    raw.delay_max_sec,
    delayMin,
    120,
    Math.max(delayMin, DEFAULT_ANTIBAN_SETTINGS.delay_max_sec),
  );
  const hourly = clamp(raw.hourly_limit, 5, 200, DEFAULT_ANTIBAN_SETTINGS.hourly_limit);
  const daily = clamp(
    raw.daily_limit,
    hourly,
    1000,
    Math.max(hourly, DEFAULT_ANTIBAN_SETTINGS.daily_limit),
  );

  return {
    antiban_enabled: raw.antiban_enabled !== false,
    delay_min_sec: delayMin,
    delay_max_sec: delayMax,
    batch_size: clamp(raw.batch_size, 3, 50, DEFAULT_ANTIBAN_SETTINGS.batch_size),
    batch_pause_sec: clamp(raw.batch_pause_sec, 10, 300, DEFAULT_ANTIBAN_SETTINGS.batch_pause_sec),
    hourly_limit: hourly,
    daily_limit: daily,
    quiet_hours_enabled: raw.quiet_hours_enabled !== false,
    quiet_start_hour: clamp(raw.quiet_start_hour, 0, 23, DEFAULT_ANTIBAN_SETTINGS.quiet_start_hour),
    quiet_end_hour: clamp(raw.quiet_end_hour, 0, 23, DEFAULT_ANTIBAN_SETTINGS.quiet_end_hour),
    simulate_typing: raw.simulate_typing !== false,
    spintax_enabled: raw.spintax_enabled !== false,
    dedup_window_hours: clamp(
      raw.dedup_window_hours,
      0,
      168,
      DEFAULT_ANTIBAN_SETTINGS.dedup_window_hours,
    ),
  };
}

export function computeRandomDelayMs(
  minSec: number,
  maxSec: number,
  rng: () => number = Math.random,
): number {
  const safeMin = Math.max(1, minSec);
  const safeMax = Math.max(safeMin, maxSec);
  return Math.round((safeMin + rng() * (safeMax - safeMin)) * 1000);
}

export function computeTypingDelayMs(text: string): number {
  return Math.min(4500, Math.max(1200, Math.round(1000 + text.trim().length * 28)));
}

export function resolveSpintax(template: string, rng: () => number = Math.random): string {
  let result = template;
  const rx = /\{([^{}]+)\}/g;
  let guard = 0;
  while (rx.test(result) && guard < 8) {
    guard += 1;
    result = result.replace(rx, (full, inner: string) => {
      if (!inner.includes("|")) return full;
      const options = inner
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!options.length) return "";
      return options[Math.min(options.length - 1, Math.floor(rng() * options.length))];
    });
  }
  return result;
}

export function isWithinQuietHours(
  currentHour: number,
  startHour: number,
  endHour: number,
): boolean {
  if (startHour === endHour) return false;
  return startHour > endHour
    ? currentHour >= startHour || currentHour < endHour
    : currentHour >= startHour && currentHour < endHour;
}

export function evaluateAntiBanGuard(params: {
  settings: AntiBanSettings;
  isBulk: boolean;
  sentLastHour: number;
  sentToday: number;
  alreadySentRecently: boolean;
  currentHourBrt: number;
}): { allowed: boolean; reason?: string } {
  const { settings } = params;
  if (!settings.antiban_enabled) return { allowed: true };

  if (params.sentLastHour >= settings.hourly_limit) {
    return {
      allowed: false,
      reason: `Limite por hora atingido (${params.sentLastHour}/${settings.hourly_limit}).`,
    };
  }
  if (params.sentToday >= settings.daily_limit) {
    return {
      allowed: false,
      reason: `Limite diário atingido (${params.sentToday}/${settings.daily_limit}).`,
    };
  }
  if (params.isBulk && settings.quiet_hours_enabled) {
    if (
      isWithinQuietHours(params.currentHourBrt, settings.quiet_start_hour, settings.quiet_end_hour)
    ) {
      return {
        allowed: false,
        reason: `Horário de descanso ativo (${settings.quiet_start_hour}h às ${settings.quiet_end_hour}h BRT).`,
      };
    }
  }
  if (params.isBulk && settings.dedup_window_hours > 0 && params.alreadySentRecently) {
    return {
      allowed: false,
      reason: `Contato já recebeu campanha nas últimas ${settings.dedup_window_hours}h.`,
    };
  }
  return { allowed: true };
}

export function estimateCampaignDurationSec(recipientCount: number, cfg: AntiBanSettings): number {
  if (recipientCount <= 1 || !cfg.antiban_enabled) return 0;
  const avgDelay = (cfg.delay_min_sec + cfg.delay_max_sec) / 2;
  const transitions = recipientCount - 1;
  const batchPauses = cfg.batch_size > 0 ? Math.floor(transitions / cfg.batch_size) : 0;
  return Math.round(transitions * avgDelay + batchPauses * cfg.batch_pause_sec);
}

export function formatDurationSec(totalSec: number): string {
  if (totalSec <= 0) return "Imediato";
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}s`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}
