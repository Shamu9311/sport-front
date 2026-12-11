// Presentación del plan temporal del servidor (usage_plan.timing_plan): el cliente no reconstruye calendarios.
import { formatConsumptionWhen, formatTimingPlanWhen, timingBasisText } from '../src/utils/format';
import { usagePlanLines, strategyLine } from '../src/utils/recommendationSlots';
import type { TimingPlan, TimingStrategy } from '../src/types/UserTypes';

const intake = (minute: number, from: number, to: number, product_id = 25) =>
  ({ minute, reminder_minute: minute, window: { from_minute: from, to_minute: to }, mode: 'intake' as const, product_id });

const base = (over: Partial<TimingPlan>): TimingPlan => ({
  version: 1, phase: 'durante', reference: 'session_start', session_minutes: 90, format: 'discrete', optional: false,
  mode: 'distributed', servings: 2, first_intake_minute: 25, last_intake_minute: 70, interval_minutes: 45,
  intakes: [intake(25, 10, 47), intake(70, 48, 80)], window: { from_minute: 10, to_minute: 80, basis: 'operational_policy' },
  basis: 'operational_policy', policies: ['P5'], strategies: [], default_strategy: 'minimum', reminders: [], ...over,
});

describe('formatTimingPlanWhen — "Cuándo" desde el plan del servidor', () => {
  it('una sola toma: ventana orientativa y NUNCA "cada X min"', () => {
    const tp = base({ mode: 'single', servings: 1, interval_minutes: null, intakes: [intake(30, 15, 45)] });
    const text = formatTimingPlanWhen(tp);
    expect(text).toBe('Durante el entrenamiento · 1 toma, orientativamente entre el min 15 y el 45');
    expect(text).not.toMatch(/cada/);
  });
  it('varias tomas: cantidad, minutos y el intervalo solo si es exacto', () => {
    expect(formatTimingPlanWhen(base({}))).toBe('Durante el entrenamiento · 2 tomas: aprox. min 25 y 70 (una cada 45 min)');
    const uneven = base({ servings: 4, interval_minutes: null, interval_approx_minutes: 3,
      intakes: [intake(1, 1, 2), intake(4, 3, 5), intake(6, 5, 7), intake(9, 8, 10)] });
    expect(formatTimingPlanWhen(uneven)).toBe('Durante el entrenamiento · 4 tomas: aprox. min 1, 4, 6 y 9 (aprox. una cada 3 min)');
  });
  it('bebida: consumo progresivo por tramos, sin minuto de ingesta de la porción entera', () => {
    const tp = base({ format: 'progressive_drink', mode: 'progressive', servings: 1, interval_minutes: null,
      intakes: [{ minute: null, reminder_minute: 5, window: { from_minute: 5, to_minute: 80 }, mode: 'progressive', product_id: 17 }] });
    expect(formatTimingPlanWhen(tp)).toBe('Durante el entrenamiento · bébela a sorbos entre el min 5 y el 80');
  });
  it('antes (referencia al inicio) y después (referencia al final), sin minutos obligatorios', () => {
    expect(formatTimingPlanWhen(base({ phase: 'antes', mode: 'before', reference: 'session_start' }))).toBe('Antes del entrenamiento · orientativamente en la hora previa');
    expect(formatTimingPlanWhen(base({ phase: 'despues', mode: 'after', reference: 'session_end' }))).toBe('Después del entrenamiento · orientativamente en las 2 h siguientes a terminar');
  });
  it('máximo orientativo: sin pauta ni calendario', () => {
    expect(formatTimingPlanWhen(base({ mode: 'max_only', intakes: [], servings: null, basis: 'undetermined' })))
      .toBe('Durante el entrenamiento · sin pauta fija: según tu tolerancia (máximo orientativo)');
  });
  it('ventana del fabricante (Nootropics) separada del minuto orientativo del sistema', () => {
    const tp = base({ mode: 'window', basis: 'manufacturer', window: { from_minute: 120, to_minute: 180, basis: 'manufacturer' },
      operational_intake: { minute: 150, window: { from_minute: 135, to_minute: 165 }, basis: 'operational_policy' }, intakes: [intake(150, 135, 165, 5)] });
    expect(formatTimingPlanWhen(tp)).toBe('Durante el entrenamiento · ventana de la ficha oficial: min 120–180 (si lo eliges, aprox. min 150)');
    expect(timingBasisText(tp)).toMatch(/ficha oficial/);
  });
  it('si el minuto del opcional cambia según la estrategia, no se presenta uno como universal', () => {
    const tp = base({ mode: 'window', basis: 'manufacturer', window: { from_minute: 120, to_minute: 180, basis: 'manufacturer' },
      operational_intake: null, intakes: [],
      operational_intakes_by_strategy: [
        { strategy_id: 'with_optional_minimum', minute: 150, window: { from_minute: 135, to_minute: 165 } },
        { strategy_id: 'with_optional_maximum', minute: 160, window: { from_minute: 145, to_minute: 170 } }] });
    expect(formatTimingPlanWhen(tp)).toBe('Durante el entrenamiento · ventana de la ficha oficial: min 120–180 (si lo eliges, según la estrategia: aprox. min 150 con el plan mínimo o min 160 con el plan de mayor ingesta)');
  });
  it('después con instrucción oficial verificada: se muestra como ficha oficial, separada del criterio del sistema', () => {
    const tp = base({ phase: 'despues', mode: 'after', reference: 'session_end',
      official_instruction: { text: 'Dentro de aproximadamente 30 min de finalizar, según la página oficial de gama.', claim_key: 'current-regoplus-post', basis: 'manufacturer' } });
    expect(timingBasisText(tp)).toBe('Ficha oficial del producto: Dentro de aproximadamente 30 min de finalizar, según la página oficial de gama. La ventana y el aviso por defecto son un criterio del sistema.');
    // Con la ventana de la ficha (0–30 min), el "Cuándo" no contradice la instrucción oficial con "2 h"
    const official = { ...tp, basis: 'manufacturer' as const, window: { from_minute: 0, to_minute: 30, basis: 'manufacturer' as const } };
    expect(formatTimingPlanWhen(official)).toBe('Después del entrenamiento · dentro de ~30 min tras terminar (ficha oficial)');
    expect(timingBasisText(official)).toBe('Ficha oficial del producto: Dentro de aproximadamente 30 min de finalizar, según la página oficial de gama.');
  });
  it('origen del momento: criterio del sistema, no evidencia', () => {
    expect(timingBasisText(base({}))).toMatch(/criterio práctico del sistema, no un minuto fijado por la evidencia/);
  });
});

describe('Compatibilidad con recomendaciones históricas (sin timing_plan)', () => {
  it('se mantiene el formato anterior', () => {
    expect(formatConsumptionWhen('antes', 30)).toBe('Antes del entrenamiento · 30 min antes');
    expect(formatConsumptionWhen('durante', null, 45)).toBe('Durante el entrenamiento · cada 45 min');
  });
  it('una porción conocida no muestra intervalo de repetición', () => {
    expect(formatConsumptionWhen('durante', null, 60, null, { singleServing: true })).toBe('Durante el entrenamiento');
  });
  it('con timing_plan prevalece el plan del servidor sobre el prefijo [interval_minutes]', () => {
    const tp = base({ mode: 'single', servings: 1, interval_minutes: null, intakes: [intake(30, 15, 45)] });
    expect(formatConsumptionWhen('durante', null, 60, tp)).not.toMatch(/cada 60/);
  });
});

describe('Estrategias: cada una con sus porciones, totales, cafeína y momentos (no se mezclan)', () => {
  const minimum: TimingStrategy = { id: 'minimum', label: 'Plan mínimo para el objetivo', includes_optional: false, servings: 3,
    products: [{ product_id: 25, product_name: 'BETA Fuel 40g Gel Orange', servings: 3, carbohydrate_g: 120, caffeine_mg: 0 }],
    total_carbohydrate_g: 120, caffeine_mg: 0, caffeine_mg_per_kg: 0, intakes: [intake(30, 15, 45), intake(90, 75, 105), intake(150, 135, 165)],
    interval_minutes: 60, reminders: true };
  const withOpt: TimingStrategy = { id: 'with_optional_minimum', label: 'Si eliges BETA Fuel + Nootropics Gel', includes_optional: true, servings: 2,
    products: [{ product_id: 25, product_name: 'BETA Fuel 40g Gel Orange', servings: 2 }, { product_id: 5, product_name: 'BETA Fuel + Nootropics Gel', servings: 1, optional: true }],
    total_carbohydrate_g: 120, caffeine_mg: 200, caffeine_mg_per_kg: 2.86, intakes: [intake(30, 15, 45), intake(90, 75, 105), intake(150, 135, 165, 5)],
    interval_minutes: 60, reminders: false };
  it('línea por estrategia', () => {
    expect(strategyLine(minimum)).toBe('Plan mínimo para el objetivo: 3 porciones · 120 g de carbohidrato · tomas aprox. en los min 30, 90, 150 · una cada 60 min · con recordatorios.');
    expect(strategyLine(withOpt)).toBe('Si eliges BETA Fuel + Nootropics Gel: 2 × BETA Fuel 40g Gel Orange + 1 × BETA Fuel + Nootropics Gel (opcional) · 120 g de carbohidrato · 200 mg de cafeína (≈2,86 mg/kg) · tomas aprox. en los min 30, 90, 150 · una cada 60 min · sin recordatorios.');
  });
  it('usagePlanLines usa las estrategias del plan y no el intervalo mezclado "1 cada ~X–Y min"', () => {
    const lines = usagePlanLines({ type: 'rate', servings_per_hour_min: 0.67, servings_per_hour_max: 1.33, interval_minutes_min: 45, interval_minutes_max: 90,
      timing_plan: base({ strategies: [minimum, withOpt], session_minutes: 180 }),
      window: { from_minute: 120, to_minute: 180, minutes: 60 } });
    expect(lines[0]).toMatch(/^Plan mínimo para el objetivo/);
    expect(lines[1]).toMatch(/^Si eliges/);
    expect(lines).toContain('Son opciones distintas: elige una; no se suman.');
    expect(lines.join(' ')).not.toMatch(/1 cada ~/);
    expect(lines.join(' ')).not.toMatch(/Ventana orientativa: minutos/);
  });
});
