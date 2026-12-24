import { ApiError } from "./authClient";

// Checks that spare a round trip: the same rules the server applies, said before
// asking. The server stays the authority and answers the same way, naming the
// field, so whatever it adds is shown where it belongs.

export type FieldErrors = Record<string, string>;

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[0-9+()\-.\s]{8,20}$/;

const MIN_PASSWORD = 8;

export function checkName(value: string, label: string): string | null {
  return value.trim() ? null : `${label} é obrigatório.`;
}

export function checkUsername(value: string): string | null {
  return USERNAME.test(value.trim().toLowerCase())
    ? null
    : "Use de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.";
}

export function checkEmail(value: string): string | null {
  return EMAIL.test(value.trim()) ? null : "Informe um e-mail válido.";
}

export function checkPhone(value: string): string | null {
  return PHONE.test(value.trim()) ? null : "Informe um telefone válido, com DDD.";
}

// A phone that may be left empty; when given it must be valid.
export function checkOptionalPhone(value: string): string | null {
  return value.trim() === "" ? null : checkPhone(value);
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
