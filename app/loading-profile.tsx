import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import CustomButton from '../src/components/CustomButton';
import { colors, fontFamily, spacing } from '../src/theme';

const LOADING_HINTS = [
  'Verificando tu perfil...',
  'Un momento por favor...',
  'Preparando la app...',
];

/**
 * Pantalla mostrada mientras AuthContext verifica si el usuario tiene perfil.
 * La navegación posterior la controla AuthContext (tabs o create-profile).
 * Si la verificación falla por red/servidor se muestra el error con Reintentar y Cerrar sesión
 * (antes un fallo se trataba como "sin perfil" y llevaba a crear uno nuevo).
 */
const LoadingProfileScreen = () => {
  const { user, profileError, isCheckingProfile, checkUserProfile, logout } = useAuth();
  const [hintIndex, setHintIndex] = useState(0);

  useEffect(() => {
    if (profileError) return;
    const t = setInterval(() => {
      setHintIndex((i) => (i + 1) % LOADING_HINTS.length);
    }, 1800);
    return () => clearInterval(t);
  }, [profileError]);

  if (profileError && !isCheckingProfile) {
    return (
      <View style={styles.container} accessibilityLiveRegion="polite">
        <Ionicons name="cloud-offline-outline" size={56} color={colors.error} />
        <Text style={styles.title}>No pudimos cargar tu perfil</Text>
        <Text style={styles.subtitle}>
          Revisa tu conexión e inténtalo de nuevo. Tus datos están a salvo.
        </Text>
        <Text style={styles.detail} numberOfLines={3}>
          {profileError}
        </Text>
        <View style={styles.actions}>
          <CustomButton title="Reintentar" iconName="refresh" onPress={() => void checkUserProfile()} />
          <TouchableOpacity
            onPress={() => void logout()}
            style={styles.linkBtn}
            accessibilityRole="button"
            accessibilityLabel="Cerrar sesión"
          >
            <Text style={styles.linkText}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container} accessibilityLabel="Cargando tu perfil" accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.title}>Sport Funcional</Text>
      <Text style={styles.subtitle}>{LOADING_HINTS[hintIndex]}</Text>
      {user?.email ? (
        <Text style={styles.email} numberOfLines={1}>
          {user.email}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: 24,
  },
  title: {
    marginTop: 24,
    fontSize: 22,
    fontFamily: fontFamily.extrabold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 12,
    fontSize: 16,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  detail: {
    marginTop: 8,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
  email: {
    marginTop: 8,
    fontSize: 14,
    color: colors.textMuted,
  },
  actions: {
    marginTop: spacing.xl,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
  },
  linkBtn: {
    marginTop: spacing.lg,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  linkText: {
    color: colors.primary,
    fontFamily: fontFamily.semibold,
    fontSize: 15,
  },
});

export default LoadingProfileScreen;
