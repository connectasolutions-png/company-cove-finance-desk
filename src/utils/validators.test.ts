import { test } from "vitest";
import assert from "node:assert/strict";
import {
  formatCountdown,
  formatCpfInput,
  isSafeBase64Image,
  isSafeHttpsUrl,
  isValidCpf,
  parseCurrencyToCents,
  sanitizePhoneNumber,
  splitFullName,
  validatePixPayerInput,
} from "./validators";

test("sanitizePhoneNumber normalizes valid Brazilian mobile and landline numbers", () => {
  assert.deepEqual(sanitizePhoneNumber("(11) 99999-1234"), {
    valid: true,
    sanitized: "5511999991234",
  });
  assert.deepEqual(sanitizePhoneNumber("11999991234"), {
    valid: true,
    sanitized: "5511999991234",
  });
  assert.deepEqual(sanitizePhoneNumber("1133334444"), {
    valid: true,
    sanitized: "551133334444",
  });
  assert.deepEqual(sanitizePhoneNumber("+55 (21) 9.8877-6655"), {
    valid: true,
    sanitized: "5521988776655",
  });
});

test("sanitizePhoneNumber rejects invalid DDD, missing 9 prefix, repeated digits, and foreign DDI", () => {
  assert.equal(sanitizePhoneNumber("00999991234").valid, false);
  assert.equal(sanitizePhoneNumber("11899991234").valid, false);
  assert.equal(sanitizePhoneNumber("11999999999").valid, false);
  assert.equal(sanitizePhoneNumber("1199999").valid, false);
  assert.equal(sanitizePhoneNumber("14155552671").valid, false);
});

test("isValidCpf validates module-11 check digits and rejects repeated sequences", () => {
  assert.equal(isValidCpf("52998224725"), true);
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(isValidCpf("52998224726"), false);
  assert.equal(formatCpfInput("52998224725"), "529.982.247-25");
});

test("splitFullName requires both first and last name", () => {
  assert.deepEqual(splitFullName("Mariana Costa"), {
    firstName: "Mariana",
    lastName: "Costa",
    valid: true,
  });
  assert.equal(splitFullName("Mariana").valid, false);
});

test("parseCurrencyToCents handles Brazilian and decimal currency formats", () => {
  assert.equal(parseCurrencyToCents("R$ 1.250,90"), 125090);
  assert.equal(parseCurrencyToCents("49,90"), 4990);
  assert.equal(parseCurrencyToCents("150.00"), 15000);
});

test("PIX security validators reject javascript URLs and invalid Base64", () => {
  assert.equal(isSafeHttpsUrl("https://www.mercadopago.com.br/payments/123"), true);
  assert.equal(isSafeHttpsUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpsUrl("http://insecure.example.com"), false);
  assert.equal(isSafeBase64Image("A".repeat(80)), true);
  assert.equal(isSafeBase64Image("<script>alert(1)</script>"), false);
});

test("formatCountdown returns MM:SS and expired status accurately", () => {
  const now = 1_700_000_000_000;
  const in5Min = new Date(now + 305_000).toISOString();
  const res = formatCountdown(in5Min, now);
  assert.equal(res.expired, false);
  assert.equal(res.label, "05:05");

  const past = new Date(now - 5_000).toISOString();
  assert.equal(formatCountdown(past, now).expired, true);
});

test("validatePixPayerInput enforces mandatory CPF for Mercado Pago PIX and supports saved client CPF", () => {
  // Missing CPF without saved CPF on client -> blocked
  const missing = validatePixPayerInput({
    payerName: "Mariana Costa",
    payerEmail: "mariana@empresa.com.br",
    payerCpf: "",
    hasSavedClientCpf: false,
  });
  assert.equal(missing.valid, false);
  assert.equal(missing.cpfValid, false);
  assert.match(missing.error ?? "", /CPF.*obrigatório/i);

  // Invalid CPF digits -> blocked even when client has saved CPF
  const invalid = validatePixPayerInput({
    payerName: "Mariana Costa",
    payerEmail: "mariana@empresa.com.br",
    payerCpf: "111.111.111-11",
    hasSavedClientCpf: true,
    overrideSavedCpf: true,
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.cpfValid, false);

  // Saved CPF on client with no override -> allowed and flagged as usingSavedCpf
  const saved = validatePixPayerInput({
    payerName: "Mariana Costa",
    payerEmail: "mariana@empresa.com.br",
    payerCpf: "",
    hasSavedClientCpf: true,
  });
  assert.equal(saved.valid, true);
  assert.equal(saved.usingSavedCpf, true);

  // Valid newly typed CPF -> allowed with sanitized 11 digits
  const typed = validatePixPayerInput({
    payerName: "Mariana Costa",
    payerEmail: "mariana@empresa.com.br",
    payerCpf: "529.982.247-25",
    hasSavedClientCpf: false,
  });
  assert.equal(typed.valid, true);
  assert.equal(typed.usingSavedCpf, false);
  assert.equal(typed.cpfDigits, "52998224725");
});

