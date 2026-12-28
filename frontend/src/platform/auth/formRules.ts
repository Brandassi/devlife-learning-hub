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
const MIN_PASSWORD = 8;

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

export function checkPhone(value: string): string | null {
  return PHONE.test(value.trim()) ? null : "Informe um telefone válido, com DDD.";
}

export function checkPassword(value: string): string | null {
  return value.length >= MIN_PASSWORD ? null : `A senha deve ter pelo menos ${MIN_PASSWORD} caracteres.`;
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
