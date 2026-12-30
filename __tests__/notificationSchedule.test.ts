// Recordatorios de consumo: solo desde timing_plan.reminders (estrategia por defecto del servidor), sin avisos
// vencidos, "después" desde la hora de FINALIZACIÓN y sin duplicados al reprogramar.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import NotificationService, { buildConsumptionReminders } from '../src/services/notificationService';
import type { TimingPlan } from '../src/types/UserTypes';

jest.mock('expo-constants', () => ({ __esModule: true, default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } }));

const START = new Date(2026, 11, 20, 10, 0, 0); // 10:00
const at = (min: number) => new Date(START.getTime() + min * 60000);
const BEFORE = new Date(2026, 11, 19, 12, 0, 0);

const tp = (over: Partial<TimingPlan>): TimingPlan => ({
  version: 1, phase: 'durante', reference: 'session_start', session_minutes: 90, format: 'discrete', optional: false,
  mode: 'distributed', servings: 2, first_intake_minute: 25, last_intake_minute: 70, interval_minutes: 45, intakes: [],
  window: null, basis: 'operational_policy', policies: ['P5'], strategies: [], default_strategy: 'minimum',
  reminders: [
    { reference: 'session_start', minute: 25, kind: 'intake', label: 'Toma 1 de 2' },
    { reference: 'session_start', minute: 70, kind: 'intake', label: 'Toma 2 de 2' },
  ],
  ...over,
});
const rec = (timing: string, timing_plan?: TimingPlan | null, extra: Record<string, unknown> = {}) =>
  ({ product_name: 'Gel', consumption_timing: timing, timing_minutes: null, usage_plan: timing_plan === undefined ? null : { type: 'rate', timing_plan, ...extra } }) as any;

describe('buildConsumptionReminders', () => {
  it('durante: exactamente los avisos del plan (minutos 25 y 70), no al inicio ni recalculados', () => {
    const out = buildConsumptionReminders(rec('durante', tp({})), START, 90, BEFORE);
    expect(out.map((x) => x.fireAt)).toEqual([at(25), at(70)]);
    expect(out[0].body).toMatch(/Toma 1 de 2/);
  });
  it('una sola toma con ventana: un aviso; producto opcional (P6, Nootropics) o máximo orientativo: ninguno', () => {
    expect(buildConsumptionReminders(rec('durante', tp({ mode: 'single', reminders: [{ reference: 'session_start', minute: 30, kind: 'intake', label: 'Toma única' }] })), START, 60, BEFORE)).toHaveLength(1);
    expect(buildConsumptionReminders(rec('durante', tp({ optional: true, reminders: [] })), START, 61, BEFORE)).toEqual([]);
    expect(buildConsumptionReminders(rec('durante', tp({ mode: 'window', basis: 'manufacturer', reminders: [] })), START, 180, BEFORE)).toEqual([]);
    expect(buildConsumptionReminders(rec('durante', tp({ mode: 'max_only', reminders: [] })), START, 240, BEFORE)).toEqual([]);
  });
  it('estrategias con opcional/cafeína no generan avisos: solo cuenta reminders (estrategia por defecto)', () => {
    const plan = tp({ strategies: [
      { id: 'minimum', label: 'mín', includes_optional: false, servings: 2, intakes: [], reminders: true },
      { id: 'with_optional_minimum', label: 'con opcional', includes_optional: true, servings: 1, intakes: [], reminders: false, caffeine_mg: 200 },
    ] });
    expect(buildConsumptionReminders(rec('durante', plan), START, 90, BEFORE)).toHaveLength(2);
  });
  it('después: desde la hora de FINALIZACIÓN (inicio + duración) + 30 min', () => {
    const after = tp({ phase: 'despues', mode: 'after', reference: 'session_end', reminders: [{ reference: 'session_end', minute: 30, kind: 'after', label: 'Después' }] });
    expect(buildConsumptionReminders(rec('despues', after), START, 90, BEFORE)[0].fireAt).toEqual(at(120));
  });
  it('antes: 30 min antes del inicio', () => {
    const pre = tp({ phase: 'antes', mode: 'before', reminders: [{ reference: 'session_start', minute: -30, kind: 'before', label: 'Antes' }] });
    expect(buildConsumptionReminders(rec('antes', pre), START, 90, BEFORE)[0].fireAt).toEqual(at(-30));
  });
  it('avisos vencidos: se omiten (no se convierten en inmediatos)', () => {
    const out = buildConsumptionReminders(rec('durante', tp({})), START, 90, at(40));
    expect(out.map((x) => x.fireAt)).toEqual([at(70)]);
  });
  it('sesión terminada: ningún aviso "durante", pero sí un aviso de recuperación aún futuro', () => {
    expect(buildConsumptionReminders(rec('durante', tp({})), START, 90, at(100))).toEqual([]);
    const after = tp({ phase: 'despues', mode: 'after', reference: 'session_end', reminders: [{ reference: 'session_end', minute: 30, kind: 'after', label: 'Después' }] });
    expect(buildConsumptionReminders(rec('despues', after), START, 90, at(100)).map((x) => x.fireAt)).toEqual([at(120)]);
    expect(buildConsumptionReminders(rec('despues', after), START, 90, at(125))).toEqual([]);
  });
  it('un aviso "durante" nunca cae en el final o después de terminar', () => {
    const bad = tp({ reminders: [{ reference: 'session_start', minute: 90, kind: 'intake', label: 'x' }] });
    expect(buildConsumptionReminders(rec('durante', bad), START, 90, BEFORE)).toEqual([]);
  });
  it('bebidas: aviso de inicio del tramo de consumo progresivo', () => {
    const drink = tp({ format: 'progressive_drink', mode: 'progressive', reminders: [{ reference: 'session_start', minute: 5, kind: 'progressive_start', label: 'Empieza a beber la porción' }] });
    expect(buildConsumptionReminders(rec('durante', drink), START, 120, BEFORE)[0].body).toMatch(/a sorbos/);
  });
  describe('recomendaciones históricas sin timing_plan', () => {
    it('durante: no se inventa un minuto (ni al inicio ni al minuto 15)', () => {
      expect(buildConsumptionReminders(rec('durante', undefined), START, 60, BEFORE)).toEqual([]);
    });
    it('después: desde el final de la sesión, no desde el inicio', () => {
      expect(buildConsumptionReminders(rec('despues', undefined), START, 60, BEFORE)[0].fireAt).toEqual(at(90));
    });
    it('antes vencido: omitido', () => {
      expect(buildConsumptionReminders(rec('antes', undefined), START, 60, at(-10))).toEqual([]);
    });
  });
});

describe('Reprogramación sin duplicados', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    let n = 0;
    (Notifications.scheduleNotificationAsync as jest.Mock).mockReset().mockImplementation(async () => `id-${++n}`);
    (Notifications as any).cancelScheduledNotificationAsync = jest.fn();
    (Notifications as any).SchedulableTriggerInputTypes = { DATE: 'date', CALENDAR: 'calendar', TIME_INTERVAL: 'timeInterval' };
  });
  // Nota: la llamada real a expo-notifications usa import() dinámico, que Jest no ejecuta sin
  // --experimental-vm-modules; aquí se prueba el registro por sesión y el cálculo de horarios.
  it('cancelar y volver a registrar deja solo los avisos nuevos (sin duplicados) y con el nuevo horario', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await NotificationService.registerSessionNotificationIds(7, ['id-1', 'id-2']);
    await NotificationService.registerSessionNotificationIds(7, ['id-2']);
    expect(await NotificationService.getSessionNotificationIds(7)).toEqual(['id-1', 'id-2']);
    // Edición / regeneración: se cancela todo lo anterior antes de programar con el nuevo horario
    await NotificationService.cancelSessionNotifications(7);
    expect(await NotificationService.getSessionNotificationIds(7)).toEqual([]);
    await NotificationService.registerSessionNotificationIds(7, ['id-3', 'id-4']);
    expect(await NotificationService.getSessionNotificationIds(7)).toEqual(['id-3', 'id-4']);
    const moved = new Date(START.getTime() + 3600 * 1000);
    expect(buildConsumptionReminders(rec('durante', tp({})), moved, 90, BEFORE).map((x) => x.fireAt))
      .toEqual([new Date(moved.getTime() + 25 * 60000), new Date(moved.getTime() + 70 * 60000)]);
  });
  it('si la sesión se vuelve a editar mientras se programan, retira los avisos obsoletos y no registra ninguno', async () => {
    const signal = { cancelled: false };
    const schedule = jest.spyOn(NotificationService, 'scheduleRecommendationReminders')
      .mockResolvedValueOnce(['viejo-1'])
      .mockImplementationOnce(async () => { signal.cancelled = true; return ['viejo-2']; });
    const cancel = jest.spyOn(NotificationService, 'cancelNotification').mockResolvedValue(undefined);
    const session = { session_id: 7, duration_min: 90 };
    const recs = [rec('durante', tp({})), rec('despues', tp({})), rec('antes', tp({}))];
    expect(await NotificationService.replaceSessionReminders(session, START, recs, '09:00', signal)).toBe(0);
    expect(schedule).toHaveBeenCalledTimes(2);
    expect(cancel.mock.calls.map((c) => c[0])).toEqual(['viejo-1', 'viejo-2']);
    expect(await NotificationService.getSessionNotificationIds(7)).toEqual([]);
    // Ya cancelada antes de empezar: no toca los avisos vigentes
    await NotificationService.registerSessionNotificationIds(7, ['nuevo']);
    await NotificationService.replaceSessionReminders(session, START, recs, '09:00', signal);
    expect(await NotificationService.getSessionNotificationIds(7)).toEqual(['nuevo']);
    schedule.mockRestore(); cancel.mockRestore();
  });
  it('sin avisos que programar no pide permisos ni programa nada', async () => {
    const ids = await NotificationService.scheduleRecommendationReminders(rec('durante', tp({ reminders: [] })), new Date(Date.now() + 3600000), 90);
    expect(ids).toEqual([]);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
