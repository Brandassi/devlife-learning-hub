import { ApiError } from "./authClient";

// Checks that spare a round trip: the same rules the server applies, said before
// asking. The server stays the authority and answers the same way, naming the
// field, so whatever it adds is shown where it belongs.

export type FieldErrors = Record<string, string>;

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const EMAIL_LOCAL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const EMAIL_TLD = /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})$/;
const PHONE = /^[0-9+()\-.\s]{8,20}$/;

export const MAX_EMAIL_LENGTH = 254;
export const MAX_EMAIL_LOCAL_LENGTH = 64;
const MAX_EMAIL_DOMAIN_LENGTH = 253;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const PASSPHRASE_MIN_LENGTH = 12;

export interface PasswordStrengthReport {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Muito fraca" | "Fraca" | "Boa" | "Forte";
  valid: boolean;
  checks: {
    minLength: boolean;
    maxLength: boolean;
    notBlank: boolean;
    letterAndNumberOrPassphrase: boolean;
    mixedCaseOrSymbol: boolean;
  };
}

export function isValidRfc5321Email(rawValue: string): boolean {
  const value = rawValue.trim();
  if (!value || value.length > MAX_EMAIL_LENGTH) {
    return false;
  }

  const atIndex = value.indexOf("@");
  if (atIndex <= 0 || atIndex !== value.lastIndexOf("@")) {
    return false;
  }

  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);

  if (
    local.length === 0 ||
    local.length > MAX_EMAIL_LOCAL_LENGTH ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    !EMAIL_LOCAL.test(local)
  ) {
    return false;
  }

  if (
    domain.length < 3 ||
    domain.length > MAX_EMAIL_DOMAIN_LENGTH ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    domain.includes("..")
  ) {
    return false;
  }

  const labels = domain.split(".");
  if (labels.length < 2) {
    return false;
  }

  if (!labels.every((label) => label.length >= 1 && label.length <= 63 && EMAIL_DOMAIN_LABEL.test(label))) {
    return false;
  }

  const tld = labels[labels.length - 1];
  return EMAIL_TLD.test(tld);
}

export function checkName(value: string, label: string): string | null {
  return value.trim() ? null : `${label} é obrigatório.`;
}

export function checkUsername(value: string): string | null {
  return USERNAME.test(value.trim().toLowerCase())
    ? null
    : "Use de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.";
}

export function checkEmail(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length > MAX_EMAIL_LENGTH) {
    return `O e-mail deve ter no máximo ${MAX_EMAIL_LENGTH} caracteres.`;
  }
  return isValidRfc5321Email(trimmed) ? null : "Informe um e-mail válido.";
}

export function checkPhone(value: string, required = false): string | null {
  const trimmed = value.trim();
  if (!required && trimmed === "") {
    return null;
  }
  return PHONE.test(trimmed) ? null : "Informe um telefone válido, com DDD.";
}

export function evaluatePasswordStrength(value: string): PasswordStrengthReport {
  const trimmed = value.trim();
  const minLength = value.length >= MIN_PASSWORD_LENGTH;
  const maxLength = value.length <= MAX_PASSWORD_LENGTH;
  const notBlank = trimmed.length >= MIN_PASSWORD_LENGTH;
  const hasLetter = /\p{L}/u.test(value);
  const hasNumber = /\d/.test(value);
  const isPassphrase =
    trimmed.length >= PASSPHRASE_MIN_LENGTH &&
    /\s/.test(trimmed) &&
    hasLetter &&
    new Set(trimmed.replace(/\s+/g, "")).size >= 5;
  const letterAndNumberOrPassphrase = (hasLetter && hasNumber) || isPassphrase;
  const mixedCaseOrSymbol =
    (/\p{Ll}/u.test(value) && /\p{Lu}/u.test(value)) || /[^\p{L}\d\s]/u.test(value);

  const valid = minLength && maxLength && notBlank && letterAndNumberOrPassphrase;

  let rawScore = 0;
  if (minLength && notBlank) rawScore += 1;
  if (letterAndNumberOrPassphrase) rawScore += 1;
  if (mixedCaseOrSymbol) rawScore += 1;
  if (trimmed.length >= PASSPHRASE_MIN_LENGTH) rawScore += 1;
  if (!maxLength) rawScore = 0;

  const score = Math.min(4, rawScore) as 0 | 1 | 2 | 3 | 4;
  const label: PasswordStrengthReport["label"] =
    score <= 1 ? "Muito fraca" : score === 2 ? "Fraca" : score === 3 ? "Boa" : "Forte";

  return {
    score,
    label,
    valid,
    checks: {
      minLength,
      maxLength,
      notBlank,
      letterAndNumberOrPassphrase,
      mixedCaseOrSymbol,
    },
  };
}

export function checkStrongPassword(value: string): string | null {
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (value.length > MAX_PASSWORD_LENGTH) {
    return `A senha deve ter no máximo ${MAX_PASSWORD_LENGTH} caracteres.`;
  }
  if (value.trim().length < MIN_PASSWORD_LENGTH) {
    return "A senha não pode ser composta apenas por espaços.";
  }
  const report = evaluatePasswordStrength(value);
  if (!report.checks.letterAndNumberOrPassphrase) {
    return "Use pelo menos 1 letra e 1 número, ou uma frase-senha com 12+ caracteres.";
  }
  return null;
}

export function checkPassword(value: string): string | null {
  return checkStrongPassword(value);
}

export function checkConfirmation(password: string, confirmation: string): string | null {
  return password === confirmation ? null : "As senhas não são iguais.";
}

// Keeps the failures only: { field: message } for every check that returned one.
export function collect(checks: Record<string, string | null>): FieldErrors {
  return Object.fromEntries(Object.entries(checks).filter((entry): entry is [string, string] => entry[1] !== null));
}

// What the server said about one field, when it did.
export function serverFieldError(error: unknown): FieldErrors {
  return error instanceof ApiError && error.field ? { [error.field]: error.message } : {};
}
