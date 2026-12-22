import { test } from "vitest";
import assert from "node:assert/strict";
import {
  clampAntiBanSettings,
  computeRandomDelayMs,
  computeTypingDelayMs,
  DEFAULT_ANTIBAN_SETTINGS,
  estimateCampaignDurationSec,
  evaluateAntiBanGuard,
  isWithinQuietHours,
  resolveSpintax,
} from "./antiban";

test("resolveSpintax picks variations while preserving {{nome}} placeholders", () => {
  const tpl = "{Olá|Oi} {{nome}}, sua fatura {chegou|está disponível}!";
  const first = resolveSpintax(tpl, () => 0.0);
  const last = resolveSpintax(tpl, () => 0.99);
  assert.equal(first, "Olá {{nome}}, sua fatura chegou!");
  assert.equal(last, "Oi {{nome}}, sua fatura está disponível!");
});

test("computeRandomDelayMs and computeTypingDelayMs respect bounds", () => {
  assert.equal(
    computeRandomDelayMs(8, 18, () => 0),
    8000,
  );
  assert.equal(
    computeRandomDelayMs(8, 18, () => 1),
    18000,
  );
  assert.equal(computeTypingDelayMs("Oi"), 1200);
  assert.equal(computeTypingDelayMs("A".repeat(400)), 4500);
});

test("isWithinQuietHours supports overnight (22->8) and daytime (1->6) ranges", () => {
  assert.equal(isWithinQuietHours(23, 22, 8), true);
  assert.equal(isWithinQuietHours(3, 22, 8), true);
  assert.equal(isWithinQuietHours(14, 22, 8), false);
  assert.equal(isWithinQuietHours(4, 1, 6), true);
  assert.equal(isWithinQuietHours(9, 1, 6), false);
});

test("clampAntiBanSettings enforces delay_min <= delay_max and hourly <= daily", () => {
  const clamped = clampAntiBanSettings({
    delay_min_sec: 30,
    delay_max_sec: 10,
    hourly_limit: 90,
    daily_limit: 50,
  });
  assert.equal(clamped.delay_min_sec, 30);
  assert.equal(clamped.delay_max_sec, 30);
  assert.equal(clamped.hourly_limit, 90);
  assert.equal(clamped.daily_limit, 90);
});

test("evaluateAntiBanGuard blocks hourly, daily, quiet hours (bulk only), and dedup (bulk only)", () => {
  const s = DEFAULT_ANTIBAN_SETTINGS;
  assert.equal(
    evaluateAntiBanGuard({
      settings: s,
      isBulk: false,
      sentLastHour: 35,
      sentToday: 40,
      alreadySentRecently: false,
      currentHourBrt: 14,
    }).allowed,
    false,
  );
  assert.equal(
    evaluateAntiBanGuard({
      settings: s,
      isBulk: true,
      sentLastHour: 1,
      sentToday: 1,
      alreadySentRecently: false,
      currentHourBrt: 23,
    }).allowed,
    false,
  );
  // Transactional messages bypass quiet hours
  assert.equal(
    evaluateAntiBanGuard({
      settings: s,
      isBulk: false,
      sentLastHour: 1,
      sentToday: 1,
      alreadySentRecently: true,
      currentHourBrt: 23,
    }).allowed,
    true,
  );
  // Disabled antiban allows everything
  assert.equal(
    evaluateAntiBanGuard({
      settings: { ...s, antiban_enabled: false },
      isBulk: true,
      sentLastHour: 999,
      sentToday: 999,
      alreadySentRecently: true,
      currentHourBrt: 23,
    }).allowed,
    true,
  );
});

test("estimateCampaignDurationSec includes average random delays plus batch pauses", () => {
  const sec = estimateCampaignDurationSec(11, {
    ...DEFAULT_ANTIBAN_SETTINGS,
    delay_min_sec: 10,
    delay_max_sec: 20,
    batch_size: 5,
    batch_pause_sec: 30,
  });
  // 10 transitions * 15s + 2 batch pauses * 30s = 150 + 60 = 210s
  assert.equal(sec, 210);
});
