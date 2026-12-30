// Correcciones de las pruebas manuales en la tarjeta: cantidad completa, hidratación flexible, cafeína y nota de sesión.
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import TrainingDetailModal from '../src/components/TrainingDetailModal';
import { formatTimingPlanWhen, timingBasisText } from '../src/utils/format';
import { quantityText, sessionCaffeineText } from '../src/utils/recommendationSlots';
import { buildConsumptionReminders } from '../src/services/notificationService';

jest.mock('../src/services/api', () => ({
  saveProductFeedback: jest.fn(async () => ({ success: true })),
  getUserFeedbackHistory: jest.fn(async () => ({ success: true, feedback: [] })),
  unwrapApiPayload: (payload: unknown) => payload,
  waitForTrainingRecommendations: jest.fn(async () => ({ recommendations: [], status: 'pending', note: null })),
}));

const NOTE = 'Los 500 ml corresponden al volumen de preparación de una porción de este producto y no representan tus necesidades totales de hidratación durante el entrenamiento.';
const FULL = 'hasta 13 porciones en la sesión (≈ hasta 87 g/h; máximo orientativo, sin mínimo fijado por la evidencia)';
const flexible = { version: 1, phase: 'durante', reference: 'session_start', session_minutes: 60, format: 'progressive_drink', optional: true,
  mode: 'flexible', servings: 1, window: null, basis: 'operational_policy', policies: ['P8'], intakes: [], strategies: [], default_strategy: null,
  first_intake_minute: null, last_intake_minute: null, interval_minutes: null, reminders: [] } as any;
const hydro = { product_id: 36, product_name: 'HYDRO', role: 'hydration', consumption_timing: 'durante', recommended_quantity: '1 porción (500 ml)',
  usage_plan: { type: 'servings', servings: 1, optional: true, policy_version: 'p-2026-12-29', text: '1 porción (500 ml)', timing_plan: flexible,
    preparation: { volume_ml: 500, note: NOTE, needs_note: 'El volumen que necesitas depende de tus pérdidas individuales de sudor.' } } } as any;

describe('Cantidad', () => {
  it('nueva: usa el texto completo del plan', () => {
    expect(quantityText({ recommended_quantity: FULL.slice(0, 100), usage_plan: { type: 'rate', text: FULL, policy_version: 'p-2026-12-29' } })).toBe(FULL);
  });
  it('histórica: completa el texto recortado, y si difiere conserva lo guardado', () => {
    expect(quantityText({ recommended_quantity: FULL.slice(0, 100), usage_plan: { type: 'rate', text: FULL } })).toBe(FULL);
    expect(quantityText({ recommended_quantity: '3 porciones', usage_plan: { type: 'rate', text: '2 porciones' } })).toBe('3 porciones');
    expect(quantityText({ recommended_quantity: '1 gel' })).toBe('1 gel');
  });
});

describe('Cafeína', () => {
  const caf = { mg_min: 200, mg_max: 200, mg_per_kg_min: 2.56, mg_per_kg_max: 2.56 };
  it('separa el plan principal del plan con el producto opcional', () => {
    const fuel = { usage_plan: { type: 'rate', timing_plan: { strategies: [{ includes_optional: false, caffeine_mg: 0 }, { includes_optional: true, caffeine_mg: 200 }] } } } as any;
    const noot = { product_name: 'Nootropics', usage_plan: { type: 'servings', optional: true, caffeine: caf } } as any;
    expect(sessionCaffeineText([fuel, noot])).toBe('Cafeína del plan principal: 0 mg · Si eliges Nootropics (opcional): 200 mg (≈2,56 mg/kg)');
    expect(sessionCaffeineText([fuel])).toBeNull();
  });
  it('sin opcionales conserva el encabezado anterior', () => {
    expect(sessionCaffeineText([{ usage_plan: { type: 'servings', caffeine: caf } } as any])).toBe('Cafeína total de la sesión: 200 mg (≈2,56 mg/kg)');
  });
});

it('hidratación flexible: sin minutos y sin avisos', () => {
  expect(formatTimingPlanWhen(flexible)).toMatch(/de forma flexible/);
  expect(formatTimingPlanWhen(flexible)).not.toMatch(/\d/);
  expect(timingBasisText(flexible)).toMatch(/Sin pauta fija/);
  expect(buildConsumptionReminders(hydro, new Date(2027, 0, 10, 8), 60, new Date(2027, 0, 9))).toEqual([]);
});

it('la tarjeta muestra la nota de preparación, el carácter opcional y el motivo de la ausencia de gel', async () => {
  await render(
    <TrainingDetailModal
      visible
      onClose={jest.fn()}
      session={{ session_id: 1, user_id: 1, session_date: '2027-01-10', start_time: '08:00:00', duration_min: 60, intensity: 'alto', type: 'cardio', weather: 'calido' } as any}
      userId={1}
      usePrefetchedRecommendations
      prefetchedRecommendations={[hydro]}
      prefetchedRecommendationsLoading={false}
      prefetchedRecommendationsStatus="ready"
      prefetchedRecommendationsNote="No te recomendamos un gel para esta sesión."
    />
  );
  expect(screen.getByTestId('recommendation-preparation-note').props.children).toContain(NOTE);
  expect(screen.getByText('Apoyo opcional')).toBeTruthy();
  expect(screen.getByTestId('session-recommendation-note')).toBeTruthy();
});

it('alternativa con combinación descartada: avisa de que no se combina y no muestra la estrategia ni el motivo técnico', async () => {
  const alt = { product_id: 17, product_name: 'BETA Fuel 80', reason: 'menor puntuación', usage_plan: { type: 'rate', text: '2 porción(es) en la sesión',
    not_combinable_with: { product_names: ['Nootropics'], note: 'En esta sesión no se ofrece un plan que combine este producto con Nootropics.' },
    timing_plan: { ...flexible, mode: 'progressive', strategies: [{ id: 'minimum', label: 'Plan mínimo', servings: 2, intakes: [] }],
      discarded_strategies: [{ id: 'with_optional_minimum', available: false, reason: 'MOTIVO TÉCNICO' }] } } };
  await render(
    <TrainingDetailModal
      visible
      onClose={jest.fn()}
      session={{ session_id: 1, user_id: 1, session_date: '2027-01-10', start_time: '08:00:00', duration_min: 185, intensity: 'alto', type: 'cardio', weather: 'calido' } as any}
      userId={1}
      usePrefetchedRecommendations
      prefetchedRecommendations={[{ ...hydro, alternatives: [alt] }]}
      prefetchedRecommendationsLoading={false}
      prefetchedRecommendationsStatus="ready"
      prefetchedRecommendationsNote={null}
    />
  );
  await fireEvent.press(screen.getByText(/Alternativas \(1\)/));
  expect(screen.getByTestId('alternative-not-combinable')).toBeTruthy();
  expect(screen.queryByText(/MOTIVO TÉCNICO/)).toBeNull();
  expect(screen.queryByText(/Si eliges/)).toBeNull();
});
