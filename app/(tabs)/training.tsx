import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SectionList,
  RefreshControl,
  AppState,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useAuth } from '../../src/context/AuthContext';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  getUserTrainingSessions,
  createTrainingSession,
  updateTrainingSession,
  deleteTrainingSession,
  getTrainingSession,
  getNotificationPreferences,
  waitForTrainingRecommendations,
  RecommendationWaitStatus,
} from '../../src/services/api';
import TrainingSessionItem from '../../src/components/TrainingSessionItem';
import AddTrainingModal from '../../src/components/AddTrainingModal';
import TrainingDetailModal from '../../src/components/TrainingDetailModal';
import NotificationService from '../../src/services/notificationService';
import { colors, fontFamily, radius, shadows, spacing } from '../../src/theme';
import SkeletonLoader from '../../src/components/SkeletonLoader';
import EmptyState from '../../src/components/ui/EmptyState';
import PressableScale from '../../src/components/ui/PressableScale';
import Toast from 'react-native-toast-message';
import { notify } from '../../src/services/feedback';
import { groupTrainingSessions } from '../../src/utils/format';
import { TrainingSession, SavedRecommendation } from '../../src/types/UserTypes';

const SWIPE_HINT_KEY = 'training_swipe_hint_seen';

export default function TrainingScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [trainingSessions, setTrainingSessions] = useState<TrainingSession[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingSession, setEditingSession] = useState<TrainingSession | null>(null);
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedSession, setSelectedSession] = useState<TrainingSession | null>(null);
  const [prefetchedRecommendations, setPrefetchedRecommendations] = useState<
    SavedRecommendation[] | null
  >(null);
  const [prefetchedRecsLoading, setPrefetchedRecsLoading] = useState(false);
  const [prefetchedRecsStatus, setPrefetchedRecsStatus] = useState<RecommendationWaitStatus | null>(null);
  const [prefetchedRecsNote, setPrefetchedRecsNote] = useState<string | null>(null);
  const recsWaitRef = useRef<{ cancelled: boolean } | null>(null);
  const [usePrefetchedRecs, setUsePrefetchedRecs] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const isFetchingRef = useRef(false);
  const savedEditRef = useRef(false);
  // Borrados pendientes de confirmar (ventana de "Deshacer"): temporizador + función que confirma en el servidor
  const pendingDeletesRef = useRef<
    Map<number, { timer: ReturnType<typeof setTimeout>; commit: () => Promise<void> }>
  >(new Map());

  // Si la pantalla se desmonta o la app pasa a segundo plano durante la ventana de deshacer, el borrado se
  // confirma en ese momento (antes se perdía: el entrenamiento "eliminado" reaparecía al volver).
  const flushPendingDeletes = () => {
    pendingDeletesRef.current.forEach(({ timer, commit }) => {
      clearTimeout(timer);
      void commit();
    });
    pendingDeletesRef.current.clear();
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') flushPendingDeletes();
    });
    return () => {
      sub.remove();
      flushPendingDeletes();
      if (recsWaitRef.current) recsWaitRef.current.cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (user?.id) {
      fetchTrainingSessions();
    }
  }, [user?.id]);

  useEffect(() => {
    AsyncStorage.getItem(SWIPE_HINT_KEY).then((v) => {
      if (!v) setShowSwipeHint(true);
    });
  }, []);

  // Accesos directos desde Inicio:
  //   /training?new=1        → abre el formulario de nuevo entrenamiento (antes había que tocar "Nuevo" otra vez)
  //   /training?session=ID   → abre el detalle de ese entrenamiento
  const params = useLocalSearchParams<{ new?: string; session?: string }>();
  const router = useRouter();
  useEffect(() => {
    if (params.new === '1') {
      openCreateModal();
      router.setParams({ new: undefined });
    }
  }, [params.new]);

  useEffect(() => {
    const sessionId = Number(params.session);
    if (!sessionId || loading) return;
    const target = trainingSessions.find((s) => s.session_id === sessionId);
    if (target) {
      handleSessionPress(target);
      router.setParams({ session: undefined });
    }
  }, [params.session, loading, trainingSessions]);

  const fetchTrainingSessions = async (isRefresh = false) => {
    if (!user || !user.id) return;
    if (isFetchingRef.current && !isRefresh) return;

    isFetchingRef.current = true;
    try {
      if (!isRefresh) setLoading(true);
      const sessions = await getUserTrainingSessions(user.id);
      setTrainingSessions(sessions);
    } catch (error) {
      console.error('Error fetching training sessions:', error);
      if (!isRefresh) {
        notify.error('No se pudieron cargar los entrenamientos');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      isFetchingRef.current = false;
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchTrainingSessions(true);
  };

  const openCreateModal = () => {
    setFormMode('create');
    setEditingSession(null);
    setShowAddModal(true);
  };

  const openEditModal = (session: TrainingSession) => {
    savedEditRef.current = false;
    setFormMode('edit');
    setEditingSession(session);
    setShowAddModal(true);
  };

  // Al cerrar el formulario de edición sin guardar (o sin cambios) se vuelve al detalle desde el que se abrió.
  const handleCloseForm = () => {
    setShowAddModal(false);
    if (formMode === 'edit' && editingSession && !savedEditRef.current) {
      handleSessionPress(editingSession);
    }
    savedEditRef.current = false;
  };

  /**
   * Espera única (guiada por el estado del backend) de las recomendaciones de una sesión recién guardada.
   * Se muestra en el detalle; si al agotar la espera siguen pendientes, el detalle ofrece "Actualizar".
   */
  const waitRecommendationsFor = async (session: TrainingSession) => {
    if (recsWaitRef.current) recsWaitRef.current.cancelled = true;
    const signal = { cancelled: false };
    recsWaitRef.current = signal;
    setPrefetchedRecommendations(null);
    setPrefetchedRecsStatus(null);
    setPrefetchedRecsNote(null);
    setPrefetchedRecsLoading(true);
    setUsePrefetchedRecs(true);
    try {
      const result = await waitForTrainingRecommendations(session.session_id, { signal });
      if (signal.cancelled) return;
      setPrefetchedRecommendations(result.recommendations as SavedRecommendation[]);
      setPrefetchedRecsStatus(result.status);
      setPrefetchedRecsNote(result.note);
      if (result.recommendations.length > 0) {
        await scheduleConsumptionNotifications(session, result.recommendations as SavedRecommendation[], signal);
      }
    } catch (error) {
      if (signal.cancelled) return;
      console.error('Error esperando recomendaciones:', error);
      setPrefetchedRecommendations([]);
      setPrefetchedRecsStatus('pending');
    } finally {
      if (!signal.cancelled) setPrefetchedRecsLoading(false);
    }
  };

  const handleSaveTraining = async (trainingData: Record<string, unknown>) => {
    if (!user || !user.id) return;

    const isEdit = formMode === 'edit' && !!editingSession;
    let savedSessionId: number | null = null;
    let regenerating = false;
    // Lo que se estuviera esperando o programando para esta sesión queda obsoleto en cuanto se guarda la edición
    const discardPreviousWait = () => {
      if (isEdit && recsWaitRef.current) recsWaitRef.current.cancelled = true;
    };

    // 1) Guardar. Solo un fallo aquí es "no se pudo guardar" (el formulario sigue abierto para reintentar).
    try {
      if (isEdit && editingSession) {
        const response = await updateTrainingSession(editingSession.session_id, trainingData);
        discardPreviousWait();
        savedEditRef.current = true;
        savedSessionId = editingSession.session_id;
        regenerating = !!response?.recommendationsRegenerating;
      } else {
        const newSession = (await createTrainingSession({ userId: user.id, ...trainingData })) as { session_id?: number } | null;
        savedSessionId = newSession?.session_id ?? null;
        regenerating = true;
      }
    } catch (error) {
      console.error('Error saving training session:', error);
      notify.fromError(error, 'No se pudo guardar el entrenamiento');
      throw error;
    }

    // 2) Ya está guardado: lo que falle a partir de aquí no debe presentarse como error de guardado
    // (antes un fallo al leer la sesión o las recomendaciones mostraba "No se pudo guardar" y el usuario
    // volvía a crearlo, duplicándolo).
    setShowAddModal(false);
    notify.success(isEdit ? 'Cambios guardados' : 'Entrenamiento guardado', {
      text2: regenerating ? 'Preparando tus recomendaciones…' : undefined,
    });
    void fetchTrainingSessions(true);
    if (!savedSessionId) return;

    try {
      const fullSession = (await getTrainingSession(savedSessionId)) as TrainingSession;
      setSelectedSession(fullSession);
      if (regenerating) {
        // Las recomendaciones anteriores se borran en el servidor: sus avisos se cancelan ya (no quedan obsoletos)
        await NotificationService.cancelSessionNotifications(savedSessionId);
        setShowDetailModal(true);
        void waitRecommendationsFor(fullSession);
      } else {
        setUsePrefetchedRecs(false);
        setShowDetailModal(true);
        if (isEdit) void rescheduleSavedRecommendations(fullSession);
      }
    } catch (error) {
      console.error('Entrenamiento guardado, pero no se pudo abrir el detalle:', error);
      notify.info('Tu entrenamiento se guardó', {
        text2: 'Ábrelo desde la lista para ver tus recomendaciones.',
      });
    }
  };

  /**
   * (Re)programa los avisos de consumo de una sesión a partir del plan del servidor. Cancela SIEMPRE los avisos
   * anteriores de la sesión antes de programar (sin duplicados al editar o regenerar). Solo recomendaciones
   * principales: las alternativas nunca generan avisos.
   */
  const scheduleConsumptionNotifications = async (
    session: TrainingSession,
    recommendations: SavedRecommendation[],
    signal: { cancelled: boolean }
  ) => {
    if (!user?.id) return;

    try {
      await NotificationService.cancelSessionNotifications(session.session_id);
      const prefs = await getNotificationPreferences(user.id);
      const consumptionEnabled =
        prefs?.data?.consumption_reminders === true ||
        prefs?.data?.consumption_reminders === 1;
      if (!consumptionEnabled) {
        return;
      }

      const dateStr = session.session_date.split('T')[0];
      const timeStr = session.start_time || '18:00:00';
      const [year, month, day] = dateStr.split('-').map(Number);
      const [hours, minutes] = timeStr.split(':').map(Number);
      const sessionStart = new Date(year, month - 1, day, hours, minutes, 0);
      const preferredTime = prefs?.data?.preferred_time?.substring(0, 5) ?? '09:00';

      const programadas = await NotificationService.replaceSessionReminders(
        session, sessionStart, recommendations, preferredTime, signal);

      if (programadas > 0) {
        notify.info('Recordatorios programados', {
          text2: `Se programaron ${programadas} avisos de consumo.`,
        });
      }
    } catch (error) {
      console.error('Error verificando preferencias:', error);
    }
  };

  /**
   * Edición sin regenerar (cambio de fecha u hora): mismas recomendaciones, avisos movidos al nuevo horario. Si una
   * generación anterior sigue en curso, espera a que termine en lugar de leer una lista vacía.
   */
  const rescheduleSavedRecommendations = async (session: TrainingSession) => {
    const signal = { cancelled: false };
    recsWaitRef.current = signal;
    try {
      const result = await waitForTrainingRecommendations(session.session_id, { signal });
      if (signal.cancelled) return;
      await scheduleConsumptionNotifications(session, result.recommendations as SavedRecommendation[], signal);
    } catch (error) {
      console.error('No se pudieron reprogramar los avisos de la sesión:', error);
    }
  };

  const handleSessionPress = (session: TrainingSession) => {
    if (recsWaitRef.current) recsWaitRef.current.cancelled = true;
    setUsePrefetchedRecs(false);
    setPrefetchedRecommendations(null);
    setPrefetchedRecsLoading(false);
    setSelectedSession(session);
    setShowDetailModal(true);
  };

  // Eliminación optimista con opción de deshacer (~4 s antes de confirmar en el servidor)
  const UNDO_DELETE_MS = 4000;

  const handleDeleteSession = (session: TrainingSession) => {
    const sessionId = session.session_id;
    const index = trainingSessions.findIndex((s) => s.session_id === sessionId);
    if (index === -1) return;

    // Quitar de la lista inmediatamente (estado optimista)
    setTrainingSessions((prev) => prev.filter((s) => s.session_id !== sessionId));

    const restoreSession = () => {
      setTrainingSessions((prev) => {
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, session);
        return next;
      });
    };

    const commit = async () => {
      pendingDeletesRef.current.delete(sessionId);
      try {
        await NotificationService.cancelSessionNotifications(sessionId);
        await deleteTrainingSession(sessionId);
      } catch (error) {
        console.error('Error deleting session:', error);
        restoreSession();
        Toast.show({
          type: 'error',
          text1: 'No se pudo eliminar',
          text2: 'El entrenamiento fue restaurado. Intenta de nuevo.',
        });
      }
    };
    const timer = setTimeout(() => void commit(), UNDO_DELETE_MS);

    pendingDeletesRef.current.set(sessionId, { timer, commit });

    if (showSwipeHint) {
      AsyncStorage.setItem(SWIPE_HINT_KEY, '1');
      setShowSwipeHint(false);
    }

    Toast.show({
      type: 'info',
      text1: 'Entrenamiento eliminado',
      text2: 'Puedes deshacer esta acción',
      visibilityTime: UNDO_DELETE_MS,
      props: { actionLabel: 'Deshacer' },
      onPress: () => {
        const pending = pendingDeletesRef.current.get(sessionId);
        if (pending) {
          clearTimeout(pending.timer);
          pendingDeletesRef.current.delete(sessionId);
          restoreSession();
        }
        Toast.hide();
      },
    });
  };

  const sections = groupTrainingSessions(trainingSessions);

  return (
      <SafeAreaView style={styles.container}>
        <StatusBar style='light' />

        {/* Header renovado */}
        <View style={[styles.header, { paddingTop: 8 }]}>
          <View>
            <Text style={styles.headerTitle}>Entrenamientos</Text>
            <Text style={styles.headerSubtitle}>Registra y monitorea tu progreso</Text>
          </View>
          <PressableScale
            style={styles.addButton}
            onPress={openCreateModal}
            haptic="light"
            accessibilityRole='button'
            accessibilityLabel='Agregar nuevo entrenamiento'
          >
            <Ionicons name='add' size={20} color={colors.textOnPrimary} />
            <Text style={styles.addButtonText}>Nuevo</Text>
          </PressableScale>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <SkeletonLoader type='trainingList' />
          </View>
        ) : trainingSessions.length === 0 ? (
          <EmptyState
            iconName='barbell-outline'
            title='No hay entrenamientos'
            subtitle='Registra tu primer entrenamiento para comenzar a recibir recomendaciones personalizadas'
            style={styles.emptyState}
            action={
              <TouchableOpacity
                style={styles.emptyStateButton}
                onPress={openCreateModal}
                accessibilityRole='button'
              >
                <Ionicons name='add' size={20} color={colors.textOnPrimary} />
                <Text style={styles.addButtonText}>Agregar Entrenamiento</Text>
              </TouchableOpacity>
            }
          />
        ) : (
          <SectionList
            style={styles.content}
            sections={sections}
            keyExtractor={(item) => String(item.session_id)}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
            ListHeaderComponent={
              <View style={styles.sessionsHeader}>
                <Text style={styles.sessionsCount}>
                  {trainingSessions.length}{' '}
                  {trainingSessions.length === 1 ? 'entrenamiento' : 'entrenamientos'}
                </Text>
                {showSwipeHint ? (
                  <Text style={styles.swipeHint}>Desliza ← para eliminar</Text>
                ) : null}
              </View>
            }
            renderSectionHeader={({ section: { title } }) => (
              <Text style={styles.sectionTitle}>{title}</Text>
            )}
            renderItem={({ item, index }) => (
              <Animated.View entering={FadeInDown.duration(250).delay(Math.min(index, 6) * 40)}>
                <TrainingSessionItem
                  session={item}
                  onPress={handleSessionPress}
                  onDelete={handleDeleteSession}
                />
              </Animated.View>
            )}
            contentContainerStyle={styles.sessionsList}
          />
        )}

        {/* Modal para agregar entrenamiento */}
        <AddTrainingModal
          visible={showAddModal}
          onClose={handleCloseForm}
          onSave={handleSaveTraining}
          mode={formMode}
          initialSession={editingSession}
        />

        {/* Modal para ver detalles del entrenamiento */}
        {selectedSession && (
          <TrainingDetailModal
            visible={showDetailModal}
            onClose={() => {
              setShowDetailModal(false);
              setUsePrefetchedRecs(false);
              setPrefetchedRecommendations(null);
              setPrefetchedRecsLoading(false);
            }}
            session={selectedSession}
            userId={user?.id || 0}
            usePrefetchedRecommendations={usePrefetchedRecs}
            prefetchedRecommendations={prefetchedRecommendations}
            prefetchedRecommendationsLoading={prefetchedRecsLoading}
            prefetchedRecommendationsStatus={prefetchedRecsStatus}
            prefetchedRecommendationsNote={prefetchedRecsNote}
            onRefreshRecommendations={() => {
              if (selectedSession) void waitRecommendationsFor(selectedSession);
            }}
            onEdit={openEditModal}
          />
        )}
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: spacing.lg,
    backgroundColor: colors.background,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: fontFamily.extrabold,
    color: colors.textPrimary,
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  addButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radius.full,
    alignItems: 'center',
    flexDirection: 'row',
    ...shadows.card,
  },
  addButtonText: {
    color: colors.textOnPrimary,
    fontFamily: fontFamily.bold,
    fontSize: 15,
    marginLeft: 6,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  loadingContainer: {
    flex: 1,
    alignSelf: 'stretch',
    paddingTop: 8,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 16,
    marginTop: 15,
  },
  emptyState: {
    marginTop: 40,
  },
  emptyStateButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xxl,
    paddingVertical: 13,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    flexDirection: 'row',
    ...shadows.card,
  },
  sessionsList: {
    paddingTop: 16,
    paddingBottom: 30,
  },
  sessionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sessionsCount: {
    color: colors.textPrimary,
    fontSize: 15,
    fontFamily: fontFamily.bold,
  },
  swipeHint: {
    color: colors.textMuted,
    fontSize: 12,
  },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontFamily: fontFamily.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },
});
