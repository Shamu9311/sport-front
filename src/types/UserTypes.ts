// Valores alineados con ENUMs MySQL / edición de perfil en la app
export type Gender = 'hombre' | 'mujer' | 'otro' | 'prefiero no decir';
export type ActivityLevel = 'sedentario' | 'moderado' | 'activo' | 'muy activo';
export type TrainingFrequency = '1-2' | '3-4' | '5+' | 'ocasional';
export type PrimaryGoal =
  | 'mejor rendimiento'
  | 'perder peso'
  | 'ganar musculo'
  | 'resistencia'
  | 'recuperacion'
  | 'por salud';
export type SweatLevel = 'bajo' | 'medio' | 'alto';
export type CaffeineTolerance = 'no' | 'bajo' | 'medio' | 'alto';
export type DietaryRestriction = string;

export interface UserProfileData {
  age: string | number;
  weight: string | number;
  height: string | number;
  gender: Gender;
  activity_level: ActivityLevel;
  training_frequency: TrainingFrequency;
  primary_goal: PrimaryGoal;
  sweat_level: SweatLevel;
  caffeine_tolerance: CaffeineTolerance;
  /** Una sola restricción principal o lista para compatibilidad */
  dietary_restrictions: string | string[];
  allergies?: string[];
  preferred_supplements?: string[];
}

export interface UserData {
  id?: number;
  username: string;
  email: string;
  password?: string;
}

export interface User {
  id: number;
  username: string;
  email: string;
  profile: UserProfileData;
}

export interface ProductCategory {
  category_id: number;
  name: string;
  description: string;
  usage_context: string;
}

export interface ProductType {
  type_id: number;
  category_id: number;
  name: string;
  description: string;
}

export interface Product {
  product_id: number;
  type_id: number;
  name: string;
  description: string;
  image_url: string;
  usage_recommendation: string;
  is_active: boolean;
  type_name?: string;
  type_description?: string;
}

export interface ProductFlavor {
  flavor_id: number;
  product_id: number;
  name: string;
}

export interface ProductNutrition {
  nutrition_id: number;
  product_id: number;
  serving_size: string;
  energy_kcal: number;
  protein_g: number;
  carbs_g: number;
  sugars_g: number;
  sodium_mg: number;
  potassium_mg: number;
  magnesium_mg: number;
  caffeine_mg: number;
  other_components: string;
}

export interface ProductAttribute {
  attribute_id: number;
  name: string;
  description: string;
}

export interface ProductDetail {
  product: Product;
  nutrition: ProductNutrition;
  flavors: ProductFlavor[];
  attributes: ProductAttribute[];
}

export interface AuthContextType {
  user: UserData | null;
  userToken: string | null;
  isLoadingAuth: boolean;
  hasProfile: boolean | null;
  isCheckingProfile: boolean;
  profileVerified: boolean;
  login: (userData: UserData, token?: string) => Promise<void>;
  logout: () => Promise<void>;
  checkUserProfile: () => Promise<boolean>;
  setHasProfile: (value: boolean) => void;
  handleRouteChanges: () => void;
}

export interface TrainingSession {
  session_id: number;
  user_id: number;
  session_date: string;
  start_time: string;
  duration_min: number;
  intensity: string;
  type: string;
  weather: string;
  sport_type: string;
  notes?: string;
}

/** Fuente que respalda (o matiza) una recomendación Evidence RAG. Sin datos técnicos. */
export interface RecommendationEvidence {
  source_id: number;
  title: string;
  year?: number | null;
  source_type?: string | null;
  source_category?: string | null;
  summary?: string | null;
  doi?: string | null;
  url?: string | null;
  role: 'supports' | 'caveat' | 'context' | 'usage_constraint';
}

/** Estado de generación de recomendaciones de una sesión (solo Evidence RAG). */
export type RecommendationStatus = 'pending' | 'ready' | 'none' | 'failed';

/** Función neutra del hueco (fase + función) que ocupa una recomendación Evidence RAG. */
export type FunctionalRole = 'fueling' | 'hydration' | 'protein_support' | 'caffeine' | 'supplementation';

/** Objetivo nutricional derivado del claim científico (no del producto). */
export interface RecommendationTarget {
  nutrient: string;
  min: number | null;
  max: number | null;
  unit: string | null;
  tier?: 'principal' | 'contextual';
  /** range: rango explícito; up_to: máximo orientativo; at_least: solo mínimo; derived: tomado de otro claim aplicable */
  type?: 'range' | 'up_to' | 'at_least' | 'derived';
  /** Máximo orientativo de la evidencia por encima del rango (no es un objetivo obligatorio) */
  upper_orientative?: number | null;
}

/** Porciones ENTERAS en la sesión, descontando el carbohidrato de los productos complementarios. */
export interface RecommendationDiscretePlan {
  target_type?: 'range' | 'up_to';
  /** null cuando la evidencia solo fija un máximo orientativo (no hay mínimo respaldado) */
  servings_min: number | null;
  servings_max: number;
  total_g_min: number | null;
  total_g_max: number;
  avg_g_per_hour_min: number | null;
  avg_g_per_hour_max: number;
  complements?: { product_id: number; product_name: string; carbohydrate_g: number; optional?: boolean }[];
}

/** Plan de uso calculado por el servidor. */
/** Origen de un momento de consumo: evidencia, ficha oficial, criterio del sistema o no determinado. */
export type TimingBasis = 'scientific_evidence' | 'manufacturer' | 'operational_policy' | 'undetermined';

export interface TimingWindow {
  from_minute: number;
  to_minute: number;
  basis?: TimingBasis;
}

export interface TimingIntake {
  /** Minuto relativo a la referencia (null en bebidas de consumo progresivo: solo ventana) */
  minute: number | null;
  reminder_minute: number | null;
  window: TimingWindow;
  mode: 'intake' | 'progressive';
  product_id: number;
}

export interface TimingStrategy {
  id: 'minimum' | 'maximum' | 'with_optional_minimum' | 'with_optional_maximum' | 'orientative_max' | string;
  label: string;
  kind?: string;
  includes_optional: boolean;
  servings: number | null;
  servings_max?: number | null;
  products?: { product_id: number; product_name: string; servings: number; carbohydrate_g?: number; caffeine_mg?: number; optional?: boolean }[];
  total_carbohydrate_g?: number | null;
  total_carbohydrate_g_max?: number | null;
  caffeine_mg?: number | null;
  caffeine_mg_max?: number | null;
  caffeine_mg_per_kg?: number | null;
  intakes: TimingIntake[];
  interval_minutes?: number | null;
  interval_approx_minutes?: number | null;
  constraints?: string[];
  reminders: boolean;
  basis?: TimingBasis;
}

export interface TimingReminder {
  reference: 'session_start' | 'session_end' | 'daily';
  /** Minutos relativos a la referencia (negativo = antes). null en recordatorios diarios. */
  minute: number | null;
  kind: 'intake' | 'progressive_start' | 'before' | 'after' | 'daily';
  label: string;
}

/** Plan temporal fijado por el servidor (usage_plan.timing_plan). El cliente no reconstruye calendarios. */
export interface TimingPlan {
  version: number;
  phase: 'antes' | 'durante' | 'despues' | 'diario';
  reference: 'session_start' | 'session_end' | 'daily';
  session_minutes: number | null;
  format: 'discrete' | 'progressive_drink';
  optional: boolean;
  /** flexible: hidratación contextual opcional (P8), sin horario ni plazo. */
  mode: 'single' | 'distributed' | 'progressive' | 'window' | 'max_only' | 'flexible' | 'before' | 'after' | 'daily' | 'undetermined';
  servings: number | null;
  servings_max?: number | null;
  first_intake_minute: number | null;
  last_intake_minute: number | null;
  interval_minutes: number | null;
  interval_approx_minutes?: number | null;
  intakes: TimingIntake[];
  window: TimingWindow | null;
  operational_intake?: { minute: number | null; window: TimingWindow; basis: TimingBasis } | null;
  /** Minuto del opcional en cada estrategia del combustible que lo incluye (si difieren, no hay minuto universal). */
  operational_intakes_by_strategy?: { strategy_id: string; minute: number | null; window: TimingWindow }[] | null;
  basis: TimingBasis;
  policies: string[];
  basis_note?: string | null;
  /** Instrucción de momento de la ficha oficial revisada (antes/después), si existe. */
  official_instruction?: { text: string; claim_key: string | null; basis: 'manufacturer' } | null;
  strategies: TimingStrategy[];
  default_strategy: string | null;
  /** Solo traza técnica: estrategias NO disponibles. Nunca se muestran como opción. */
  discarded_strategies?: { id: string; reason: string; available?: false; discarded_plan?: object }[];
  reminders: TimingReminder[];
  reminder_note?: string | null;
}

export interface RecommendationUsagePlan {
  /** Plan temporal estructurado del servidor (recomendaciones nuevas). Ausente en recomendaciones históricas. */
  timing_plan?: TimingPlan | null;
  type: 'rate' | 'servings';
  servings_per_hour_min?: number | null;
  servings_per_hour_max?: number;
  interval_minutes_min?: number | null;
  interval_minutes_max?: number | null;
  servings_total_min?: number | null;
  servings_total_max?: number | null;
  repeat_same_product?: boolean;
  servings?: number;
  concentration_mg_per_l?: number;
  dose_mg_per_kg?: number;
  achievable?: { min: number; max: number; unit: string };
  caffeine?: { mg_min: number; mg_max: number; mg_per_kg_min: number | null; mg_per_kg_max: number | null } | null;
  includes?: { product_id: number; product_name: string; carbohydrate_g: number; replaces_servings: number }[];
  replaces?: { product_id: number; product_name: string; servings: number; carbohydrate_g: number };
  discrete?: RecommendationDiscretePlan | null;
  /** Plan equivalente si el usuario no toma el producto opcional (no se suma al anterior) */
  discrete_without_optional?: (RecommendationDiscretePlan & { without: string[] }) | null;
  /** Productos con los que no hay un plan combinado viable en esta sesión */
  not_combinable_with?: { product_names: string[]; note: string } | null;
  /** Ventana orientativa al final de la sesión declarada por la ficha oficial */
  window?: { from_minute: number; to_minute: number; minutes: number; basis?: string } | null;
  orientative?: { max_g_per_hour: number; servings_per_hour_max: number; note: string } | null;
  /** Objetivo contextual (p. ej. de competición) mostrado aparte del rango principal; no obligatorio */
  contextual_target?: { min: number; max: number; unit: string; note: string } | null;
  /** Políticas operativas del recomendador (no son conclusiones de la evidencia) */
  policy_notes?: string[];
  optional?: boolean;
  applicability?: { level: 'direct' | 'partial' | 'extrapolated'; notes: string[] } | null;
  /** Hidratación: volumen de preparación de la porción, que no es la necesidad total de líquidos */
  preparation?: { volume_ml: number; note: string; needs_note: string; basis?: string } | null;
  /** Versión de las políticas del servidor. Ausente en recomendaciones anteriores a p-2026-12-29 */
  policy_version?: string;
  /** Cantidad completa (recommended_quantity puede venir recortada a 100 caracteres) */
  text?: string;
}

/** Alternativa del mismo hueco: en lugar del producto principal, no además. */
export interface RecommendationAlternative {
  product_id: number;
  product_name: string;
  image_url?: string | null;
  cadence_status?: 'cadence_verified' | 'cadence_unverified' | null;
  usage_plan?: RecommendationUsagePlan | null;
  reason: string;
  /** Funciones que cubre el principal y esta alternativa no */
  coverage_loss?: FunctionalRole[];
}

export interface SavedRecommendation {
  role?: FunctionalRole | null;
  functional_role?: FunctionalRole | null;
  also_covers?: FunctionalRole[];
  target?: RecommendationTarget | null;
  usage_plan?: RecommendationUsagePlan | null;
  alternatives?: RecommendationAlternative[];
  evidence?: RecommendationEvidence[];
  evidence_mode?: 'legacy' | 'evidence_rag';
  cadence_status?: 'cadence_verified' | 'cadence_unverified' | null;
  evidence_note?: string | null;
  recommendation_id?: number;
  product_id?: number;
  session_id?: number | null;
  product_name?: string;
  product_description?: string;
  image_url?: string;
  reasoning?: string;
  reasoningText?: string;
  feedback?: string;
  feedback_notes?: string;
  consumption_timing?: string | null;
  consumption_instructions?: string | null;
  recommended_quantity?: string | null;
  timing_minutes?: number | null;
  recommended_at?: string;
  // Contexto de la sesión (GET /recommendations/saved)
  session_date?: string | null;
  start_time?: string | null;
  duration_min?: number | null;
  session_sport_type?: string | null;
  product_details?: {
    product_id: number;
    name?: string;
    product_name?: string;
    description?: string;
    product_description?: string;
    image_url?: string;
  };
}
