import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { SavedRecommendation, TimingPlan } from '../types/UserTypes';

type NotificationsModule = typeof import('expo-notifications');

/** Aviso de consumo ya resuelto a una fecha concreta (o diario). */
export interface PlannedReminder {
  fireAt: Date | null;
  daily?: { hour: number; minute: number };
  title: string;
  body: string;
}

const MIN = 60 * 1000;

/** Valores por defecto del sistema para recomendaciones HISTÓRICAS sin timing_plan (política operativa P7). */
const LEGACY_PRE_MINUTES = 30;
const LEGACY_POST_MINUTES = 30;

/**
 * Avisos de una recomendación. Para recomendaciones nuevas usa EXCLUSIVAMENTE timing_plan.reminders (estrategia por
 * defecto validada por el servidor): no recalcula porciones ni intervalos. Nunca programa alternativas, productos
 * opcionales, máximos orientativos ni estrategias con opcional/cafeína. Omite los avisos vencidos y, si la sesión ya
 * terminó, cualquier aviso "durante"; un aviso de recuperación futuro (fin + X) sí se mantiene.
 */
export function buildConsumptionReminders(
  rec: Pick<SavedRecommendation, 'product_name' | 'consumption_timing' | 'usage_plan' | 'timing_minutes'>,
  sessionStart: Date,
  durationMin: number | null | undefined,
  now: Date = new Date(),
  preferredDailyTime = '09:00'
): PlannedReminder[] {
  const name = rec.product_name || 'tu producto';
  const timing = (rec.consumption_timing || '').toLowerCase();
  const duration = Number(durationMin) > 0 ? Number(durationMin) : null;
  const sessionEnd = duration != null ? new Date(sessionStart.getTime() + duration * MIN) : null;
  const sessionOver = sessionEnd != null && sessionEnd.getTime() <= now.getTime();
  const future = (d: Date) => d.getTime() > now.getTime();
  const tp: TimingPlan | null | undefined = rec.usage_plan?.timing_plan;
  const out: PlannedReminder[] = [];

  const daily = () => {
    const [h, m] = preferredDailyTime.split(':').map((x) => parseInt(x, 10));
    out.push({ fireAt: null, daily: { hour: Number.isFinite(h) ? h : 9, minute: Number.isFinite(m) ? m : 0 },
      title: '🏋️ Recordatorio de consumo', body: `Recuerda tu dosis diaria de ${name}` });
  };

  if (tp) {
    for (const r of tp.reminders || []) {
      if (r.reference === 'daily') { daily(); continue; }
      if (r.minute == null) continue;
      if (r.reference === 'session_end' && !sessionEnd) continue;
      const ref = r.reference === 'session_end' ? (sessionEnd as Date) : sessionStart;
      const fireAt = new Date(ref.getTime() + r.minute * MIN);
      if (!future(fireAt)) continue; // vencido: no se convierte en un aviso inmediato
      if (tp.phase === 'durante') {
        if (sessionOver || (sessionEnd && fireAt.getTime() >= sessionEnd.getTime())) continue;
      }
      out.push(reminderText(tp, r.kind, r.label, name, fireAt));
    }
    return out;
  }

  // Recomendación histórica (sin timing_plan): sin inventar minutos de toma "durante"
  if (rec.usage_plan?.optional) return out;
  if (timing === 'antes') {
    const fireAt = new Date(sessionStart.getTime() - (rec.timing_minutes || LEGACY_PRE_MINUTES) * MIN);
    if (future(fireAt)) out.push({ fireAt, title: '🏋️ Recordatorio de consumo', body: `Antes de entrenar: ${name}` });
  } else if (timing === 'despues' && sessionEnd) {
    const fireAt = new Date(sessionEnd.getTime() + (rec.timing_minutes || LEGACY_POST_MINUTES) * MIN);
    if (future(fireAt)) out.push({ fireAt, title: '🏋️ Recordatorio de consumo', body: `Después de entrenar: ${name} para tu recuperación` });
  } else if (timing === 'diario') {
    daily();
  }
  return out;
}

function reminderText(tp: TimingPlan, kind: string, label: string, name: string, fireAt: Date): PlannedReminder {
  if (kind === 'before') return { fireAt, title: '🏋️ Recordatorio de consumo', body: `Antes de entrenar: ${name} (momento orientativo)` };
  if (kind === 'after') return { fireAt, title: '🏋️ Recordatorio de consumo', body: `Ya terminaste: ${name} para tu recuperación (momento orientativo)` };
  if (kind === 'progressive_start') {
    return { fireAt, title: '🏃 Consumo durante el entrenamiento', body: `${label}: empieza a beber ${name} a sorbos` };
  }
  return { fireAt, title: '🏃 Consumo durante el entrenamiento', body: `${label}: ${name} (momento orientativo)` };
}

const TRAINING_ALERT_ID_KEY = 'training_alert_notification_id';

let notificationsImport: Promise<NotificationsModule> | null = null;
let handlerRegistered = false;

/**
 * En Expo Go (StoreClient) las notificaciones remotas/locales están muy limitadas (SDK 53+)
 * y el paquete muestra warnings. No importamos el módulo ahí para evitar ruido en consola.
 * Para probar notificaciones reales: development build (`npx expo run:android` / `run:ios` o EAS Build).
 */
function isNotificationsModuleAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  return Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

async function getNotifications(): Promise<NotificationsModule | null> {
  if (!isNotificationsModuleAvailable()) return null;
  if (!notificationsImport) {
    notificationsImport = import('expo-notifications');
  }
  const Notifications = await notificationsImport;
  if (!handlerRegistered) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    handlerRegistered = true;
  }
  return Notifications;
}

/** Extrae interval_minutes persistido en consumption_instructions del backend */
export function parseIntervalMinutesFromInstructions(
  instructions?: string | null
): number | undefined {
  if (!instructions) return undefined;
  const match = instructions.match(/\[interval_minutes=(\d+)\]/);
  return match ? parseInt(match[1], 10) : undefined;
}

/** Limpia el prefijo técnico para mostrar instrucciones al usuario */
export function stripIntervalPrefixFromInstructions(instructions?: string | null): string {
  if (!instructions) return '';
  return instructions.replace(/\[interval_minutes=\d+\]\s*/, '').trim();
}

class NotificationService {
  /**
   * Solicitar permisos de notificaciones
   */
  static async requestPermissions(): Promise<boolean> {
    try {
      const Notifications = await getNotifications();
      if (!Notifications) return false;

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus === 'denied') {
        return false;
      }

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        return false;
      }

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#E8362D',
        });
      }

      return true;
    } catch (error) {
      console.error('Error solicitando permisos:', error);
      return false;
    }
  }

  /**
   * Programa los avisos de una recomendación a partir de su plan (ver buildConsumptionReminders).
   * Nunca programa avisos vencidos como notificaciones inmediatas.
   */
  static async scheduleRecommendationReminders(
    rec: Pick<SavedRecommendation, 'product_name' | 'consumption_timing' | 'usage_plan' | 'timing_minutes'>,
    sessionStart: Date,
    sessionDurationMin?: number | null,
    preferredDailyTime?: string
  ): Promise<string[]> {
    const scheduledIds: string[] = [];
    try {
      const planned = buildConsumptionReminders(rec, sessionStart, sessionDurationMin, new Date(), preferredDailyTime);
      if (!planned.length) return scheduledIds;
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) return scheduledIds;
      const Notifications = await getNotifications();
      if (!Notifications) return scheduledIds;
      for (const p of planned) {
        const content = { title: p.title, body: p.body, sound: true };
        const id = p.daily
          ? await Notifications.scheduleNotificationAsync({
              content,
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
                hour: p.daily.hour,
                minute: p.daily.minute,
                repeats: true,
              },
            })
          : await Notifications.scheduleNotificationAsync({
              content,
              trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.fireAt as Date },
            });
        scheduledIds.push(id);
      }
      return scheduledIds;
    } catch (error) {
      console.error('Error programando notificación:', error);
      return scheduledIds;
    }
  }

  /**
   * Cancelar solo la alerta diaria de entrenamiento (no afecta recordatorios de consumo)
   */
  static async cancelTrainingAlert(): Promise<void> {
    try {
      const storedId = await AsyncStorage.getItem(TRAINING_ALERT_ID_KEY);
      if (storedId) {
        await this.cancelNotification(storedId);
        await AsyncStorage.removeItem(TRAINING_ALERT_ID_KEY);
      }
    } catch (error) {
      console.error('Error cancelando alerta de entrenamiento:', error);
    }
  }

  /**
   * Programar alerta de entrenamiento
   */
  static async scheduleTrainingAlert(time: string): Promise<string | null> {
    try {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) return null;
      const Notifications = await getNotifications();
      if (!Notifications) return null;

      await this.cancelTrainingAlert();

      const [hours, minutes] = time.split(':').map(Number);

      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: '💪 Hora de Entrenar',
          body: '¡Es momento de tu sesión de entrenamiento! Mantén tu rutina activa.',
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          hour: hours,
          minute: minutes,
          repeats: true,
        },
      });

      if (notificationId) {
        await AsyncStorage.setItem(TRAINING_ALERT_ID_KEY, notificationId);
      }

      return notificationId;
    } catch (error) {
      console.error('Error programando alerta:', error);
      return null;
    }
  }

  /**
   * Cancelar todas las notificaciones programadas
   */
  static async cancelAllNotifications(): Promise<void> {
    try {
      const Notifications = await getNotifications();
      if (!Notifications) return;
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch (error) {
      console.error('Error cancelando notificaciones:', error);
    }
  }

  /**
   * Cancelar una notificación específica
   */
  static sessionNotifKey(sessionId: number) {
    return `consumption_notif_session_${sessionId}`;
  }

  static async getSessionNotificationIds(sessionId: number): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(this.sessionNotifKey(sessionId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static async registerSessionNotificationIds(sessionId: number, ids: string[]) {
    if (!ids.length) return;
    const prev = await this.getSessionNotificationIds(sessionId);
    const merged = [...new Set([...prev, ...ids])];
    await AsyncStorage.setItem(this.sessionNotifKey(sessionId), JSON.stringify(merged));
  }

  /**
   * Reemplaza los avisos de consumo de una sesión: cancela los anteriores y programa los del plan actual. Si `signal` se
   * cancela a mitad (la sesión se volvió a editar), retira lo que acaba de programar y no registra nada obsoleto.
   */
  static async replaceSessionReminders(
    session: { session_id: number; duration_min: number },
    sessionStart: Date,
    recommendations: SavedRecommendation[],
    preferredTime: string,
    signal?: { cancelled: boolean }
  ): Promise<number> {
    if (signal?.cancelled) return 0;
    await this.cancelSessionNotifications(session.session_id);
    const ids: string[] = [];
    for (const rec of recommendations) {
      if (signal?.cancelled) break;
      if (!rec.consumption_timing || !rec.product_name) continue;
      ids.push(...(await this.scheduleRecommendationReminders(rec, sessionStart, session.duration_min, preferredTime)));
    }
    if (signal?.cancelled) {
      for (const id of ids) await this.cancelNotification(id);
      return 0;
    }
    await this.registerSessionNotificationIds(session.session_id, ids);
    return ids.length;
  }

  static async cancelSessionNotifications(sessionId: number): Promise<void> {
    const ids = await this.getSessionNotificationIds(sessionId);
    for (const id of ids) {
      await this.cancelNotification(id);
    }
    await AsyncStorage.removeItem(this.sessionNotifKey(sessionId));
  }

  static async cancelNotification(notificationId: string): Promise<void> {
    try {
      const Notifications = await getNotifications();
      if (!Notifications) return;
      await Notifications.cancelScheduledNotificationAsync(notificationId);
    } catch (error) {
      console.error('Error cancelando notificación:', error);
    }
  }

  /**
   * Obtener todas las notificaciones programadas
   */
  static async getAllScheduledNotifications() {
    try {
      const Notifications = await getNotifications();
      if (!Notifications) return [];
      return await Notifications.getAllScheduledNotificationsAsync();
    } catch (error) {
      console.error('Error obteniendo notificaciones:', error);
      return [];
    }
  }
}

export default NotificationService;
