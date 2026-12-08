import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TextField from './ui/TextField';
import CustomButton from './CustomButton';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { changePassword, deleteAccount, logoutAllDevices } from '../services/api';
import { notify } from '../services/feedback';
import { passwordPolicyError } from '../utils/validation';
import { colors, fontFamily, spacing } from '../theme';

type Panel = 'password' | 'delete' | null;

/**
 * Seguridad de la cuenta (perfil): cambiar contraseña, cerrar sesión en todos los dispositivos y eliminar
 * la cuenta con todos sus datos. Las tres operaciones revocan los tokens en el servidor.
 */
export default function AccountSecuritySection() {
  const { updateToken, logout } = useAuth();
  const { confirm } = useConfirm();
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const newRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const repeatRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const resetForms = () => {
    setCurrentPassword('');
    setNewPassword('');
    setRepeatPassword('');
    setDeletePassword('');
    setErrors({});
  };

  const togglePanel = (next: Panel) => {
    resetForms();
    setPanel((p) => (p === next ? null : next));
  };

  const handleChangePassword = async () => {
    const next: Record<string, string> = {};
    if (!currentPassword) next.current = 'Escribe tu contraseña actual';
    const policy = passwordPolicyError(newPassword);
    if (policy) next.new = policy;
    else if (newPassword === currentPassword) next.new = 'Debe ser distinta de la actual';
    if (!next.new && repeatPassword !== newPassword) next.repeat = 'Las contraseñas no coinciden';
    setErrors(next);
    if (Object.keys(next).length || busy) return;

    setBusy(true);
    try {
      const res = await changePassword(currentPassword, newPassword);
      if (res?.token) await updateToken(res.token);
      notify.success('Contraseña actualizada', {
        text2: 'Se cerró la sesión en tus otros dispositivos.',
      });
      resetForms();
      setPanel(null);
    } catch (error: any) {
      if (error?.status === 403) setErrors({ current: 'La contraseña actual no es correcta' });
      else notify.fromError(error, 'No se pudo cambiar la contraseña');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutAll = async () => {
    const ok = await confirm({
      title: 'Cerrar sesión en todos los dispositivos',
      message: 'Se cerrará la sesión en este y en cualquier otro dispositivo donde hayas iniciado sesión.',
      confirmLabel: 'Cerrar todas',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await logoutAllDevices();
      await logout();
      notify.success('Sesión cerrada en todos los dispositivos');
    } catch (error) {
      notify.fromError(error, 'No se pudo cerrar la sesión en todos los dispositivos');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      setErrors({ delete: 'Escribe tu contraseña para confirmar' });
      return;
    }
    const ok = await confirm({
      title: 'Eliminar cuenta',
      message:
        'Se borrarán tu perfil, tus entrenamientos, tus recomendaciones y tus valoraciones. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar definitivamente',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteAccount(deletePassword);
      await logout();
      notify.success('Tu cuenta fue eliminada');
    } catch (error: any) {
      if (error?.status === 403) setErrors({ delete: 'La contraseña no es correcta' });
      else notify.fromError(error, 'No se pudo eliminar la cuenta');
    } finally {
      setBusy(false);
    }
  };

  const Row = ({
    icon,
    label,
    onPress,
    danger,
    expanded,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    danger?: boolean;
    expanded?: boolean;
  }) => (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded, disabled: busy }}
    >
      <Ionicons name={icon} size={20} color={danger ? colors.error : colors.textSecondary} />
      <Text style={[styles.rowText, danger && styles.dangerText]}>{label}</Text>
      {expanded !== undefined ? (
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      )}
    </TouchableOpacity>
  );

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Ionicons name="shield-checkmark" size={24} color={colors.primary} />
        <Text style={styles.cardTitle} accessibilityRole="header">
          Seguridad de la cuenta
        </Text>
      </View>

      <Row
        icon="key-outline"
        label="Cambiar contraseña"
        onPress={() => togglePanel('password')}
        expanded={panel === 'password'}
      />
      {panel === 'password' && (
        <View style={styles.panel}>
          <TextField
            label="Contraseña actual"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            secureToggle
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => newRef.current?.focus()}
            error={errors.current}
          />
          <TextField
            ref={newRef}
            label="Nueva contraseña"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            secureToggle
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => repeatRef.current?.focus()}
            helper="Mínimo 8 caracteres, con letras y números"
            error={errors.new}
          />
          <TextField
            ref={repeatRef}
            label="Repite la nueva contraseña"
            value={repeatPassword}
            onChangeText={setRepeatPassword}
            secureTextEntry
            secureToggle
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={handleChangePassword}
            error={errors.repeat}
          />
          <CustomButton
            title="Guardar contraseña"
            iconName="checkmark"
            onPress={handleChangePassword}
            loading={busy}
            disabled={busy}
          />
        </View>
      )}

      <View style={styles.divider} />
      <Row icon="phone-portrait-outline" label="Cerrar sesión en todos los dispositivos" onPress={handleLogoutAll} />

      <View style={styles.divider} />
      <Row
        icon="trash-outline"
        label="Eliminar cuenta"
        onPress={() => togglePanel('delete')}
        danger
        expanded={panel === 'delete'}
      />
      {panel === 'delete' && (
        <View style={styles.panel}>
          <Text style={styles.warning}>
            Se borrarán tu perfil, entrenamientos, recomendaciones y valoraciones. No se puede deshacer.
          </Text>
          <TextField
            label="Confirma con tu contraseña"
            value={deletePassword}
            onChangeText={setDeletePassword}
            secureTextEntry
            secureToggle
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={handleDeleteAccount}
            error={errors.delete}
          />
          <TouchableOpacity
            style={[styles.deleteBtn, busy && { opacity: 0.6 }]}
            onPress={handleDeleteAccount}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Eliminar mi cuenta definitivamente"
          >
            <Ionicons name="trash" size={18} color={colors.error} />
            <Text style={styles.deleteBtnText}>Eliminar mi cuenta</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 17,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
    marginLeft: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 44,
  },
  rowText: {
    flex: 1,
    fontSize: 15,
    fontFamily: fontFamily.medium,
    color: colors.textPrimary,
  },
  dangerText: {
    color: colors.error,
  },
  panel: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  divider: {
    height: 1,
    backgroundColor: colors.divider,
  },
  warning: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: 999,
    paddingVertical: 12,
  },
  deleteBtnText: {
    color: colors.error,
    fontFamily: fontFamily.bold,
    fontSize: 15,
  },
});
