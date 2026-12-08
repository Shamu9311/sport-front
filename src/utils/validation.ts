/** Validación de email (misma lógica que el backend) */
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test((email || '').trim());
}

/** Política de contraseña (igual que el backend): 8–72 bytes, con al menos una letra y un número. */
export const PASSWORD_MIN_LENGTH = 8;
export function passwordPolicyError(password: string): string | null {
  if (!password || password.length < PASSWORD_MIN_LENGTH) return `Mínimo ${PASSWORD_MIN_LENGTH} caracteres`;
  const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(password).length : password.length;
  if (bytes > 72) return 'La contraseña es demasiado larga';
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) return 'Incluye al menos una letra y un número';
  return null;
}

/** Nombre de usuario (igual que el backend): 3–30 letras, números, punto, guion o guion bajo. */
export const USERNAME_REGEX = /^[\p{L}\p{N}_.-]{3,30}$/u;
export function usernamePolicyError(username: string): string | null {
  const value = (username || '').trim();
  if (!value) return 'El nombre de usuario es obligatorio';
  if (!USERNAME_REGEX.test(value)) return 'De 3 a 30 caracteres: letras, números, punto, guion o guion bajo';
  return null;
}

export function isValidProfileAge(age: string | number): boolean {
  const value = typeof age === 'number' ? age : parseInt(String(age), 10);
  return !Number.isNaN(value) && value >= 12 && value <= 120;
}

export function isValidPositiveNumber(value: string | number): boolean {
  const num = typeof value === 'number' ? value : parseInt(String(value), 10);
  return !Number.isNaN(num) && num > 0;
}

export function isValidTrainingDuration(duration: string | number): boolean {
  const num = typeof duration === 'number' ? duration : parseInt(String(duration), 10);
  return !Number.isNaN(num) && num > 0;
}
