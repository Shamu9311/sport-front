import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import TrainingDetailModal, { getRecommendationReason } from '../src/components/TrainingDetailModal';
import { getUserFeedbackHistory } from '../src/services/api';

jest.mock('../src/services/api', () => ({
  saveProductFeedback: jest.fn(async () => ({ success: true })),
  getTrainingRecommendations: jest.fn(async () => ({ data: [] })),
  getUserFeedbackHistory: jest.fn(async () => ({
    success: true,
    feedback: [{ product_id: 1, feedback: 'positivo' }],
  })),
  unwrapApiPayload: (payload: unknown) => payload,
  waitForTrainingRecommendations: jest.fn(async () => ({ recommendations: [], status: 'pending', note: null })),
}));

describe('TrainingDetailModal', () => {
  // Sesión pasada (ya terminada) → se puede calificar
  const session = {
    session_id: 1,
    user_id: 1,
    session_date: '2026-08-21',
    start_time: '08:00:00',
    duration_min: 60,
    intensity: 'medio',
    type: 'entrenamiento',
    weather: 'calido',
    sport_type: '10K',
    notes: '',
  } as any;

  const recs = [
    {
      product_id: 1,
      product_name: 'Gel Test',
      consumption_timing: 'durante',
      feedback: null,
      feedback_notes: 'Aporta carbohidratos de rápida absorción. | Estrategia general del entrenamiento',
    } as any,
  ];

  it('renderiza recomendaciones precargadas', async () => {
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={recs}
        prefetchedRecommendationsLoading={false}
      />
    );

    expect(screen.getByText('Productos Recomendados')).toBeTruthy();
    expect(screen.getByText('Gel Test')).toBeTruthy();
  });

  it('muestra el porqué de la recomendación (feedback_notes, sin la estrategia general)', async () => {
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={recs}
        prefetchedRecommendationsLoading={false}
      />
    );

    expect(screen.getByText('Por qué te lo recomendamos')).toBeTruthy();
    expect(screen.getByText('Aporta carbohidratos de rápida absorción.')).toBeTruthy();
    expect(getRecommendationReason({ feedback_notes: '' })).toBe('');
  });

  it('muestra el clima con la etiqueta del formulario', async () => {
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={recs}
        prefetchedRecommendationsLoading={false}
      />
    );
    expect(screen.getByText('Soleado')).toBeTruthy();
  });

  it('renderiza botones Bueno y Malo en una sesión ya realizada y carga el feedback guardado', async () => {
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={recs}
        prefetchedRecommendationsLoading={false}
      />
    );

    expect(screen.getByText('Bueno')).toBeTruthy();
    expect(screen.getByText('Malo')).toBeTruthy();
    await waitFor(() => expect(getUserFeedbackHistory).toHaveBeenCalled());
  });

  it('en una sesión futura no pide calificar todavía', async () => {
    const future = { ...session, session_date: '2099-01-01' };
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={future}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={recs}
        prefetchedRecommendationsLoading={false}
      />
    );

    expect(screen.queryByText('Bueno')).toBeNull();
    expect(screen.getByText('Podrás calificarlo después de tu entrenamiento.')).toBeTruthy();
  });

  it('muestra un esqueleto genérico mientras se generan (sin asumir 4 fases)', async () => {
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={[]}
        prefetchedRecommendationsLoading
      />
    );

    expect(screen.getByText('Analizando tu entrenamiento...')).toBeTruthy();
    expect(screen.getAllByTestId('recommendation-skeleton-card').length).toBe(2);
    ['Antes', 'Durante', 'Después', 'Diario'].forEach((label) => {
      expect(screen.queryByText(label)).toBeNull();
    });
  });

  it('muestra un número variable de recomendaciones y su sección "Evidencia" sin datos técnicos', async () => {
    const evidenceRecs = [
      {
        recommendation_id: 21, product_id: 25, product_name: 'BETA Fuel 40g Gel Orange', consumption_timing: 'durante',
        recommended_quantity: '0.8–1.5 porciones/h', feedback_notes: 'Respaldado por la guía.',
        evidence_mode: 'evidence_rag', cadence_status: 'cadence_verified',
        evidence_note: 'Evidencia del ingrediente, no del producto específico.',
        evidence: [
          { source_id: 7, title: 'AIS Sports Gels', year: null, source_type: 'guideline', summary: '30–60 g/h durante 1–2.5 h.', doi: null, url: 'https://www.ais.gov.au/gels', role: 'supports' },
          { source_id: 7, title: 'AIS Sports Gels', year: null, source_type: 'guideline', summary: 'Geles antes del ejercicio.', doi: null, url: 'https://www.ais.gov.au/gels', role: 'supports' },
          { source_id: 9, title: 'Ficha BETA Fuel Gel', year: null, source_type: 'manufacturer_specification', summary: 'Uso durante el ejercicio.', doi: null, url: null, role: 'usage_constraint' },
        ],
      },
    ] as any[];
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={evidenceRecs}
        prefetchedRecommendationsLoading={false}
      />
    );

    expect(screen.getAllByTestId('recommendation-evidence')).toHaveLength(1);
    expect(screen.getByText('Evidencia')).toBeTruthy();
    expect(screen.getAllByText('AIS Sports Gels')).toHaveLength(1); // agrupada por fuente
    expect(screen.getByText('Guía · Respalda')).toBeTruthy();
    expect(screen.getByText(/Instrucción del fabricante \(no es evidencia de eficacia\)/)).toBeTruthy();
    expect(screen.getByText('Evidencia del ingrediente, no del producto específico.')).toBeTruthy();
    expect(screen.queryByText(/similarity|embedding/i)).toBeNull();
    // Sin hueco funcional (datos antiguos) no se muestra cabecera de función ni alternativas
    expect(screen.queryByTestId('recommendation-slot')).toBeNull();
    expect(screen.queryByTestId('recommendation-alternatives')).toBeNull();
  });

  it('muestra el hueco fase + función, el plan repetible y las alternativas "en lugar de, no además"', async () => {
    const slotRecs = [
      {
        recommendation_id: 31, product_id: 25, product_name: 'BETA Fuel 40g Gel Orange', consumption_timing: 'durante',
        recommended_quantity: '1.5–2.3 porciones/h', feedback_notes: 'Respaldado por la guía.', evidence_mode: 'evidence_rag',
        cadence_status: 'cadence_verified', role: 'fueling', also_covers: [],
        target: { nutrient: 'carbohydrate', type: 'range', min: 30, max: 60, unit: 'g/h', tier: 'principal', upper_orientative: 90 },
        usage_plan: { type: 'rate', servings_per_hour_min: 0.8, servings_per_hour_max: 1.5, interval_minutes_min: 40,
          interval_minutes_max: 75, repeat_same_product: true, text: '0.8–1.5 porciones/h',
          discrete: { servings_min: 2, servings_max: 3, total_g_min: 120, total_g_max: 160, avg_g_per_hour_min: 40, avg_g_per_hour_max: 53,
            complements: [{ product_id: 5, product_name: 'BETA Fuel + Nootropics', carbohydrate_g: 40, optional: true }] },
          discrete_without_optional: { servings_min: 3, servings_max: 4, total_g_min: 120, total_g_max: 160, avg_g_per_hour_min: 40, avg_g_per_hour_max: 53, without: ['BETA Fuel + Nootropics'] },
          orientative: { max_g_per_hour: 90, servings_per_hour_max: 2.2, note: 'Máximo orientativo de la evidencia (hasta 90 g/h), no un objetivo obligatorio.' },
          policy_notes: [] },
        alternatives: [{ product_id: 6, product_name: 'GO Energy + Caffeine Gel', cadence_status: 'cadence_verified',
          usage_plan: { type: 'rate', text: '1.4–2.7 porciones/h' }, reason: 'necesita más porciones para el mismo objetivo',
          coverage_loss: ['caffeine'] }],
        evidence: [
          { source_id: 13, title: 'Hearris 2022', year: 2022, source_type: 'randomized_controlled_trial', summary: 'El formato no cambió la capacidad de ejercicio.', role: 'context' },
          { source_id: 7, title: 'AIS Sports Gels', year: null, source_type: 'guideline', summary: '30–60 g/h durante 1–2.5 h.', role: 'supports' },
        ],
      },
      {
        recommendation_id: 32, product_id: 11, product_name: 'REGO Rapid Recovery', consumption_timing: 'despues',
        feedback_notes: 'Proteína tras el ejercicio.', evidence_mode: 'evidence_rag', role: 'protein_support', also_covers: [],
        target: { nutrient: 'protein', min: 20, max: 40, unit: 'g' }, alternatives: [], evidence: [],
        usage_plan: { type: 'servings', servings: 1, optional: true,
          policy_notes: ['P1: una sola toma proteica por sesión, preferentemente después del ejercicio.'] },
      },
      {
        recommendation_id: 33, product_id: 5, product_name: 'BETA Fuel + Nootropics', consumption_timing: 'durante',
        feedback_notes: 'Cafeína en las fases finales.', evidence_mode: 'evidence_rag', role: 'caffeine', also_covers: [],
        target: { nutrient: 'caffeine', min: 2, max: 3, unit: 'mg/kg' },
        usage_plan: { type: 'servings', servings: 1, caffeine: { mg_min: 200, mg_max: 200, mg_per_kg_min: 2.86, mg_per_kg_max: 2.86 },
          replaces: { product_id: 25, product_name: 'BETA Fuel 40g Gel Orange', servings: 1, carbohydrate_g: 40 },
          window: { from_minute: 120, to_minute: 180, minutes: 60 } },
        alternatives: [], evidence: [],
      },
    ] as any[];
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={slotRecs}
        prefetchedRecommendationsLoading={false}
      />
    );

    expect(screen.getByText('Durante · Combustible')).toBeTruthy();
    expect(screen.getByText('Después · Recuperación proteica')).toBeTruthy();
    expect(screen.getByText('Durante · Cafeína')).toBeTruthy();
    expect(screen.queryByText(/Recuperación$/)).toBeNull();
    expect(screen.getByText('30–60 g/h de carbohidrato')).toBeTruthy();
    expect(screen.getByText('0,8–1,5 porciones por hora en promedio (1 cada ~40–75 min)')).toBeTruthy();
    expect(screen.getByText('En total: 2–3 porción(es) de este producto en la sesión + BETA Fuel + Nootropics (40 g, incluido en el total) — total 120–160 g ≈ 40–53 g/h.')).toBeTruthy();
    expect(screen.getByText('Máximo orientativo de la evidencia (hasta 90 g/h), no un objetivo obligatorio.')).toBeTruthy();
    expect(screen.getByText('Sin BETA Fuel + Nootropics: 3–4 porción(es) de este producto en la sesión — total 120–160 g ≈ 40–53 g/h. Son dos opciones: no se suman.')).toBeTruthy();
    expect(screen.getByText('Ventana orientativa: minutos 120–180 (última hora, según la ficha oficial).')).toBeTruthy();
    expect(screen.getByText('Puedes repetir el mismo producto durante toda la sesión.')).toBeTruthy();
    // Políticas del sistema aparte de la evidencia; apoyo opcional; matiz de contexto sin penalizar
    expect(screen.getAllByTestId('recommendation-policy')).toHaveLength(1);
    expect(screen.getByText('• P1: una sola toma proteica por sesión, preferentemente después del ejercicio.')).toBeTruthy();
    expect(screen.getAllByTestId('recommendation-optional')).toHaveLength(1);
    expect(screen.getByText(/Contexto \(no cambia la recomendación\)/)).toBeTruthy();
    expect(screen.getByText(/sustituye 1 porción\(es\) de BETA Fuel 40g Gel Orange/)).toBeTruthy();
    expect(screen.getByTestId('session-caffeine-total')).toBeTruthy();
    expect(screen.getByText('Cafeína total de la sesión: 200 mg (≈2,86 mg/kg)')).toBeTruthy();

    // Las alternativas están plegadas: no se muestran como recomendaciones
    expect(screen.getAllByTestId('recommendation-alternatives')).toHaveLength(1);
    expect(screen.queryByText('GO Energy + Caffeine Gel')).toBeNull();
    await fireEvent.press(screen.getByText('Alternativas (1) · en lugar de, no además'));
    expect(screen.getByText('GO Energy + Caffeine Gel')).toBeTruthy();
    expect(screen.getByText('No es la principal: necesita más porciones para el mismo objetivo')).toBeTruthy();
    expect(screen.getByText('No cubre: Cafeína')).toBeTruthy();
  });

  it('un objetivo "hasta" se muestra como máximo orientativo, sin mínimo obligatorio', async () => {
    const upTo = [{
      recommendation_id: 41, product_id: 25, product_name: 'BETA Fuel 40g Gel Orange', consumption_timing: 'durante',
      feedback_notes: 'x', evidence_mode: 'evidence_rag', role: 'fueling', also_covers: [], alternatives: [], evidence: [],
      target: { nutrient: 'carbohydrate', type: 'up_to', min: null, max: 90, unit: 'g/h' },
      usage_plan: { type: 'rate', servings_per_hour_min: null, servings_per_hour_max: 2, repeat_same_product: true,
        discrete: { target_type: 'up_to', servings_min: null, servings_max: 8, total_g_min: null, total_g_max: 320, avg_g_per_hour_min: null, avg_g_per_hour_max: 80 },
        applicability: { level: 'partial', notes: ['Evidencia obtenida en ciclismo, no en carrera a pie: aplicación parcial.'] } },
    }] as any[];
    await render(
      <TrainingDetailModal visible onClose={jest.fn()} session={session} userId={1} usePrefetchedRecommendations
        prefetchedRecommendations={upTo} prefetchedRecommendationsLoading={false} />
    );
    expect(screen.getByText('hasta 90 g/h de carbohidrato (máximo orientativo)')).toBeTruthy();
    expect(screen.getByText('Hasta 2 porciones por hora (máximo orientativo, sin un mínimo fijado por la evidencia)')).toBeTruthy();
    expect(screen.getByText('En total: hasta 8 porciones de este producto en la sesión — total ≤ 320 g ≈ hasta 80 g/h (máximo orientativo, no una cantidad necesaria).')).toBeTruthy();
    expect(screen.queryByText(/1 cada ~/)).toBeNull();
    expect(screen.getByTestId('recommendation-applicability')).toBeTruthy();
  });

  it('separa Editar del botón volver', async () => {
    const onEdit = jest.fn();
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        onEdit={onEdit}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={recs}
        prefetchedRecommendationsLoading={false}
      />
    );
    expect(screen.getByText('Editar')).toBeTruthy();
    expect(screen.getByLabelText('Volver a entrenamientos')).toBeTruthy();
  });
  it('si las recomendaciones siguen pendientes muestra "Seguimos preparando" con Actualizar', async () => {
    const onRefresh = jest.fn();
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={[]}
        prefetchedRecommendationsLoading={false}
        prefetchedRecommendationsStatus="pending"
        onRefreshRecommendations={onRefresh}
      />
    );
    expect(screen.getByText('Seguimos preparando tus recomendaciones…')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Actualizar recomendaciones'));
    expect(onRefresh).toHaveBeenCalled();
  });

  it('estado none: muestra la nota del backend y no ofrece actualizar', async () => {
    await render(
      <TrainingDetailModal
        visible
        onClose={jest.fn()}
        session={session}
        userId={1}
        usePrefetchedRecommendations
        prefetchedRecommendations={[]}
        prefetchedRecommendationsLoading={false}
        prefetchedRecommendationsStatus="none"
        prefetchedRecommendationsNote="Sin evidencia suficiente para esta sesión."
      />
    );
    expect(screen.getByText('Sin evidencia suficiente para esta sesión.')).toBeTruthy();
    expect(screen.queryByLabelText('Actualizar recomendaciones')).toBeNull();
  });
});
