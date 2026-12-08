import {
  isValidEmail,
  isValidProfileAge,
  isValidPositiveNumber,
  isValidTrainingDuration,
  passwordPolicyError,
  usernamePolicyError,
} from '../src/utils/validation';

describe('validation utils', () => {
  it('valida emails correctos', () => {
    expect(isValidEmail('user@test.com')).toBe(true);
  });

  it('rechaza emails inválidos', () => {
    expect(isValidEmail('bad-email')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('valida edad del perfil entre 12 y 120', () => {
    expect(isValidProfileAge(25)).toBe(true);
    expect(isValidProfileAge(8)).toBe(false);
    expect(isValidProfileAge(130)).toBe(false);
  });

  it('valida peso y altura positivos', () => {
    expect(isValidPositiveNumber('70')).toBe(true);
    expect(isValidPositiveNumber('0')).toBe(false);
  });

  it('valida duración de entrenamiento positiva', () => {
    expect(isValidTrainingDuration('60')).toBe(true);
    expect(isValidTrainingDuration('0')).toBe(false);
    expect(isValidTrainingDuration('abc')).toBe(false);
  });

  it('política de contraseña igual que el backend (8+, letra y número, ≤72 bytes)', () => {
    expect(passwordPolicyError('abc1')).toMatch(/Mínimo 8/);
    expect(passwordPolicyError('soloLetras')).toMatch(/letra y un número/);
    expect(passwordPolicyError('a1'.repeat(40))).toMatch(/larga/);
    expect(passwordPolicyError('Secreta123')).toBeNull();
  });

  it('política de nombre de usuario igual que el backend', () => {
    expect(usernamePolicyError('')).toBeTruthy();
    expect(usernamePolicyError('ab')).toBeTruthy();
    expect(usernamePolicyError('con espacio')).toBeTruthy();
    expect(usernamePolicyError('María_92')).toBeNull();
  });
});
