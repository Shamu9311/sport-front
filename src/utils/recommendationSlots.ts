// Presentación de los huecos (fase + función) de Evidence RAG. La función interna es neutra
// (fueling, hydration, protein_support, caffeine, supplementation); la etiqueta visible depende de la fase.
import type {
  FunctionalRole,
  RecommendationTarget,
  RecommendationUsagePlan,
  SavedRecommendation,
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
  if (plan.type === 'rate' && plan.servings_per_hour_max != null) {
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
  if (plan.window) {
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

/** Cafeína total de la sesión: suma de todas las porciones de todas las recomendaciones principales. */
export function sessionCaffeineText(recs: SavedRecommendation[] = []): string | null {
  const parts = recs.map((r) => r.usage_plan?.caffeine).filter(Boolean) as NonNullable<RecommendationUsagePlan['caffeine']>[];
  if (!parts.length) return null;
  const sum = (k: keyof (typeof parts)[number]) => Math.round(parts.reduce((t, p) => t + (Number(p[k]) || 0), 0) * 100) / 100;
  const mg = sum('mg_min') === sum('mg_max') ? `${sum('mg_max')} mg` : `${sum('mg_min')}–${sum('mg_max')} mg`;
  const kgMin = sum('mg_per_kg_min');
  const kgMax = sum('mg_per_kg_max');
  const perKg = kgMax ? (kgMin === kgMax ? ` (≈${fmt(kgMax)} mg/kg)` : ` (≈${fmt(kgMin)}–${fmt(kgMax)} mg/kg)`) : '';
  return `Cafeína total de la sesión: ${mg}${perKg}`;
}
