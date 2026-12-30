// Presentación de los huecos (fase + función) de Evidence RAG. La función interna es neutra
// (fueling, hydration, protein_support, caffeine, supplementation); la etiqueta visible depende de la fase.
import type {
  FunctionalRole,
  RecommendationTarget,
  RecommendationUsagePlan,
  SavedRecommendation,
  TimingStrategy,
} from '../types/UserTypes';

const PHASE_LABELS: Record<string, string> = {
  antes: 'Antes',
  durante: 'Durante',
  despues: 'Después',
  diario: 'Diario',
};

const ROLE_LABELS: Record<FunctionalRole, string> = {
  fueling: 'Combustible',
  hydration: 'Hidratación',
  protein_support: 'Proteína',
  caffeine: 'Cafeína',
  supplementation: 'Suplementación',
};

/** Etiqueta de la función según la fase (p. ej. después + protein_support → "Recuperación proteica"). */
export function roleLabel(role: FunctionalRole, timing?: string | null): string {
  if (timing === 'despues' && role === 'protein_support') return 'Recuperación proteica';
  if (timing === 'despues' && role === 'fueling') return 'Reposición de carbohidratos';
  return ROLE_LABELS[role] || role;
}

/** "Durante · Combustible", o solo la fase si la recomendación no tiene hueco (flujo anterior). */
export function slotLabel(timing?: string | null, role?: FunctionalRole | null): string {
  const phase = timing ? PHASE_LABELS[timing] || timing : 'Recomendado';
  return role ? `${phase} · ${roleLabel(role, timing)}` : phase;
}

const NUTRIENT_LABELS: Record<string, string> = {
  carbohydrate: 'carbohidrato',
  protein: 'proteína',
  sodium: 'sodio',
  caffeine: 'cafeína',
  creatine_monohydrate: 'creatina',
};

const fmt = (n?: number | null) => (n == null ? '…' : String(n).replace('.', ','));

/** "30–60 g/h de carbohidrato", "hasta 90 g/h … (máximo orientativo)". */
export function targetText(target?: RecommendationTarget | null): string | null {
  if (!target || (target.min == null && target.max == null)) return null;
  const unit = target.unit === 'g' ? 'g por toma' : target.unit || '';
  const nutrient = NUTRIENT_LABELS[target.nutrient] || target.nutrient;
  let text: string;
  if (target.type === 'up_to' || target.min == null) text = `hasta ${fmt(target.max)} ${unit} de ${nutrient} (máximo orientativo)`;
  else if (target.max == null) text = `al menos ${fmt(target.min)} ${unit} de ${nutrient}`;
  else if (target.min === target.max) text = `${fmt(target.min)} ${unit} de ${nutrient}`;
  else text = `${fmt(target.min)}–${fmt(target.max)} ${unit} de ${nutrient}`;
  return text.replace(/\s+/g, ' ').trim();
}

/** Líneas del plan de uso calculado por el servidor (no las inventa el modelo). */
export function usagePlanLines(plan?: RecommendationUsagePlan | null): string[] {
  if (!plan) return [];
  const lines: string[] = [];
  const tp = plan.timing_plan;
  if (tp && tp.strategies.length && (plan.type === 'rate' || tp.strategies.length > 1)) {
    // Recomendaciones nuevas: cada estrategia con sus propias porciones, totales, cafeína y momentos (no se mezclan)
    lines.push(...tp.strategies.map(strategyLine));
    if (tp.strategies.length > 1) lines.push('Son opciones distintas: elige una; no se suman.');
    if (plan.orientative?.note) lines.push(plan.orientative.note);
    if (plan.contextual_target?.note) lines.push(plan.contextual_target.note);
  } else if (plan.type === 'rate' && plan.servings_per_hour_max != null) {
    lines.push(
      plan.servings_per_hour_min != null
        ? `${fmt(plan.servings_per_hour_min)}–${fmt(plan.servings_per_hour_max)} porciones por hora en promedio` +
            (plan.interval_minutes_min && plan.interval_minutes_max
              ? ` (1 cada ~${plan.interval_minutes_min}–${plan.interval_minutes_max} min)`
              : '')
        : `Hasta ${fmt(plan.servings_per_hour_max)} porciones por hora (máximo orientativo, sin un mínimo fijado por la evidencia)`
    );
    if (plan.discrete) lines.push(discreteLine('En total', plan.discrete));
    if (plan.discrete_without_optional) {
      lines.push(
        discreteLine(`Sin ${plan.discrete_without_optional.without.join(' ni ')}`, plan.discrete_without_optional) +
          ' Son dos opciones: no se suman.'
      );
    }
    if (plan.repeat_same_product) lines.push('Puedes repetir el mismo producto durante toda la sesión.');
    if (plan.orientative?.note) lines.push(plan.orientative.note);
    if (plan.contextual_target?.note) lines.push(plan.contextual_target.note);
  }
  if (plan.not_combinable_with) lines.push(plan.not_combinable_with.note);
  for (const inc of plan.includes || []) {
    lines.push(
      `${inc.product_name} aporta ${inc.carbohydrate_g} g que cuentan en este objetivo: sustituye ${fmt(inc.replaces_servings)} porción(es) (en lugar de, no además).`
    );
  }
  if (plan.replaces) {
    lines.push(
      `Sus ${plan.replaces.carbohydrate_g} g de carbohidrato cuentan en el objetivo: sustituye ${fmt(plan.replaces.servings)} porción(es) de ${plan.replaces.product_name}.`
    );
  }
  if (plan.window && !tp) {
    lines.push(
      `Ventana orientativa: minutos ${plan.window.from_minute}–${plan.window.to_minute} (${plan.window.minutes === 60 ? 'última hora' : `últimos ${plan.window.minutes} min`}, según la ficha oficial).`
    );
  }
  if (plan.caffeine) {
    const { mg_min, mg_max, mg_per_kg_min, mg_per_kg_max } = plan.caffeine;
    const mg = mg_min === mg_max ? `${mg_max} mg` : `${mg_min}–${mg_max} mg`;
    const perKg =
      mg_per_kg_max == null ? '' : mg_per_kg_min === mg_per_kg_max ? ` (≈${fmt(mg_per_kg_max)} mg/kg)` : ` (≈${fmt(mg_per_kg_min)}–${fmt(mg_per_kg_max)} mg/kg)`;
    lines.push(`Cafeína de todas las porciones: ${mg}${perKg}.`);
  }
  return lines;
}

/** Una estrategia del plan temporal: porciones, carbohidrato, cafeína, momentos y si genera recordatorios. */
export function strategyLine(s: TimingStrategy): string {
  const parts: string[] = [];
  if (s.servings == null) {
    parts.push(`hasta ${s.servings_max} porciones según tu tolerancia`);
    if (s.total_carbohydrate_g_max != null) parts.push(`≤ ${s.total_carbohydrate_g_max} g de carbohidrato`);
  } else {
    const prods = (s.products || []).map((p) => `${p.servings} × ${p.product_name}${p.optional ? ' (opcional)' : ''}`);
    parts.push(prods.length > 1 ? prods.join(' + ') : `${s.servings} ${s.servings === 1 ? 'porción' : 'porciones'}`);
    if (s.total_carbohydrate_g != null) parts.push(`${s.total_carbohydrate_g} g de carbohidrato`);
  }
  const caf = s.caffeine_mg ?? s.caffeine_mg_max;
  if (caf) parts.push(`${caf} mg de cafeína${s.caffeine_mg_per_kg != null ? ` (≈${fmt(s.caffeine_mg_per_kg)} mg/kg)` : ''}`);
  if (s.intakes.length) {
    const progressive = s.intakes.every((x) => x.mode === 'progressive');
    parts.push(progressive
      ? `a sorbos en ${s.intakes.map((x) => `min ${x.window.from_minute}–${x.window.to_minute}`).join(', ')}`
      : s.intakes.length === 1
        ? `toma única, orientativamente min ${s.intakes[0].window.from_minute}–${s.intakes[0].window.to_minute}`
        : `tomas aprox. en los min ${s.intakes.map((x) => x.minute).join(', ')}`);
    if (s.intakes.length > 1 && !progressive) {
      if (s.interval_minutes) parts.push(`una cada ${s.interval_minutes} min`);
      else if (s.interval_approx_minutes) parts.push(`aprox. una cada ${s.interval_approx_minutes} min`);
    }
  }
  parts.push(s.reminders ? 'con recordatorios' : 'sin recordatorios');
  return `${s.label}: ${parts.join(' · ')}.`;
}

/** "En total: 2–3 porción(es) … + Nootropics (40 g) ≈ 40–53 g/h." · "hasta N" si solo hay un máximo orientativo. */
function discreteLine(label: string, d: NonNullable<RecommendationUsagePlan['discrete']>): string {
  const comp = (d.complements || []).map((c) => `${c.product_name} (${c.carbohydrate_g} g, incluido en el total)`).join(' + ');
  if (d.servings_min == null) {
    return `${label}: hasta ${d.servings_max} porciones de este producto en la sesión${comp ? ` + ${comp}` : ''} — total ≤ ${d.total_g_max} g ≈ hasta ${d.avg_g_per_hour_max} g/h (máximo orientativo, no una cantidad necesaria).`;
  }
  const n = d.servings_min === d.servings_max ? `${d.servings_min}` : `${d.servings_min}–${d.servings_max}`;
  const t = d.total_g_min === d.total_g_max ? `${d.total_g_max}` : `${d.total_g_min}–${d.total_g_max}`;
  const g = d.avg_g_per_hour_min === d.avg_g_per_hour_max ? `${d.avg_g_per_hour_max}` : `${d.avg_g_per_hour_min}–${d.avg_g_per_hour_max}`;
  return `${label}: ${n} porción(es) de este producto en la sesión${comp ? ` + ${comp}` : ''} — total ${t} g ≈ ${g} g/h.`;
}

/** Notas de aplicabilidad de la evidencia (parcial o extrapolada). */
export function applicabilityText(plan?: RecommendationUsagePlan | null): string | null {
  const a = plan?.applicability;
  if (!a || a.level === 'direct') return null;
  const label = a.level === 'partial' ? 'Evidencia parcialmente aplicable' : 'Evidencia extrapolada';
  return a.notes?.length ? `${label}. ${a.notes.join(' ')}` : `${label}.`;
}

/** Pérdida de cobertura de una alternativa frente al principal ("no cubre la cafeína"). */
export function coverageLossText(lost?: FunctionalRole[] | null, timing?: string | null): string | null {
  if (!lost || !lost.length) return null;
  return `No cubre: ${lost.map((r) => roleLabel(r, timing)).join(', ')}`;
}

/**
 * Cantidad de la tarjeta. Las recomendaciones nuevas guardan el texto completo en usage_plan.text; en las históricas de
 * combustible ese texto podía incluir el producto opcional, así que se conserva la cantidad guardada.
 */
export function quantityText(rec: Pick<SavedRecommendation, 'recommended_quantity' | 'usage_plan'>): string | null {
  const saved = rec.recommended_quantity || null;
  const full = rec.usage_plan?.text || null;
  if (!full) return saved;
  if (!saved || rec.usage_plan?.policy_version) return full;
  return full.startsWith(saved) ? full : saved; // histórica recortada: se completa solo si es el mismo texto
}

type Range = { min: number; max: number };
const strategiesOf = (r: SavedRecommendation, withOptional: boolean) =>
  (r.usage_plan?.timing_plan?.strategies || []).filter((s) => !!s.includes_optional === withOptional);
const ownCaffeine = (r: SavedRecommendation): Range => ({
  min: r.usage_plan?.caffeine?.mg_min || 0,
  max: r.usage_plan?.caffeine?.mg_max || 0,
});
const addRanges = (xs: Range[]) => xs.reduce((t, x) => ({ min: t.min + x.min, max: t.max + x.max }), { min: 0, max: 0 });

/**
 * Cafeína de la sesión. El plan principal y el plan con productos opcionales son excluyentes: se muestran por separado y
 * la estrategia con opcional del combustible ya incluye la cafeína del producto opcional (no se suma dos veces).
 */
export function sessionCaffeineText(recs: SavedRecommendation[] = []): string | null {
  const optional = recs.filter((r) => r.usage_plan?.optional && (r.usage_plan.caffeine?.mg_max || 0) > 0);
  const main = recs.filter((r) => r.usage_plan && !r.usage_plan.optional);
  const optionalMin = optional.reduce((t, r) => t + ownCaffeine(r).min, 0);
  const rangeOf = (r: SavedRecommendation, withOptional: boolean): Range | null => {
    const list = strategiesOf(r, withOptional);
    if (!list.length) return null;
    return {
      min: Math.min(...list.map((s) => s.caffeine_mg ?? (withOptional ? optionalMin : 0))),
      max: Math.max(...list.map((s) => s.caffeine_mg ?? s.caffeine_mg_max ?? 0)),
    };
  };
  const base = addRanges(main.map((r) => rangeOf(r, false) || ownCaffeine(r)));
  if (!optional.length && !base.max) return null;

  // mg/kg con el peso usado al calcular el plan (no el peso actual del perfil)
  const ref = recs.map((r) => r.usage_plan?.caffeine).find((c) => c?.mg_max && c.mg_per_kg_max);
  const kg = (mg: number) => (ref ? Math.round(((mg * (ref.mg_per_kg_max as number)) / ref.mg_max) * 100) / 100 : null);
  const show = ({ min, max }: Range) => {
    if (!max) return '0 mg';
    const mg = min === max ? `${max} mg` : `${min}–${max} mg`;
    if (kg(max) == null) return mg;
    return `${mg} (≈${min === max ? fmt(kg(max)) : `${fmt(kg(min))}–${fmt(kg(max))}`} mg/kg)`;
  };
  if (!optional.length) return `Cafeína total de la sesión: ${show(base)}`;
  const joint = main.find((r) => rangeOf(r, true));
  const withOptional = addRanges([
    ...main.map((r) => (r === joint ? rangeOf(r, true) : rangeOf(r, false)) || ownCaffeine(r)),
    ...(joint ? [] : optional.map(ownCaffeine)),
  ]);
  const names = optional.map((r) => r.product_name).filter(Boolean).join(' y ') || 'el producto opcional';
  return `Cafeína del plan principal: ${show(base)} · Si eliges ${names} (opcional): ${show(withOptional)}`;
}
