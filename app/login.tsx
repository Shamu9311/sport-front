import React, { useState, useEffect, useRef } from 'react';
import {
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import TextField from '../src/components/ui/TextField';
import CustomButton from '../src/components/CustomButton';
import { useRouter } from 'expo-router';
import { colors, spacing } from '../src/theme';
import { useLoginWithProfileRedirect } from '../src/hooks/useLoginWithProfileRedirect';
import { isValidEmail } from '../src/utils/validation';
import { getLastLoginEmail, consumeSessionExpiredNotice } from '../src/services/lastLoginEmail';
import { saveLastLoginEmail } from '../src/services/lastLoginEmail';
import { notify } from '../src/services/feedback';

const LoginScreen = () => {
  const router = useRouter();
  const { submitLogin } = useLoginWithProfileRedirect();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    getLastLoginEmail().then((stored) => {
      if (stored) setEmail(stored);
    });
    consumeSessionExpiredNotice().then((pending) => {
      if (pending) {
        notify.warning('Tu sesión expiró', { text2: 'Inicia sesión de nuevo para continuar.' });
      }
    });
  }, []);

  const handleLogin = async () => {
    const nextErrors: typeof errors = {};
    if (!email || !password) {
      if (!email) nextErrors.email = 'El correo es obligatorio';
      if (!password) nextErrors.password = 'La contraseña es obligatoria';
    } else if (!isValidEmail(email)) {
      nextErrors.email = 'Introduce un correo válido';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    if (isLoading) return;
    setIsLoading(true);
    try {
      const ok = await submitLogin({
        email,
        password,
        onMissingFields: () => setErrors({ email: 'Completa todos los campos' }),
        onInvalidEmail: () => setErrors({ email: 'Correo inválido' }),
        onIncompleteUser: () => notify.error('Datos de usuario incompletos'),
        onError: (message) => notify.error(message),
      });
      // Solo se recuerda el correo de un inicio de sesión correcto
      if (ok) await saveLastLoginEmail(email);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
            <Image
              source={require('../assets/images/login.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <TextField
              label="Correo electrónico"
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setErrors((e) => ({ ...e, email: undefined }));
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
              error={errors.email}
            />
            <TextField
              ref={passwordRef}
              label="Contraseña"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                setErrors((e) => ({ ...e, password: undefined }));
              }}
              secureToggle
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={handleLogin}
              error={errors.password}
            />
            <CustomButton
              title="Iniciar sesión"
              iconName="log-in-outline"
              iconPosition="right"
              iconSize={24}
              variant="primary"
              onPress={handleLogin}
              loading={isLoading}
              disabled={isLoading}
              style={styles.buttonPrimary}
            />
            <CustomButton
              title="Crear cuenta"
              iconName="person-add-outline"
              iconPosition="right"
              iconSize={24}
              variant="outline"
              onPress={() => router.push('/register')}
              style={styles.buttonSecondary}
            />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  keyboardView: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xl,
    justifyContent: 'center',
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  logo: {
    width: '75%',
    maxWidth: 280,
    height: 120,
    alignSelf: 'center',
    marginBottom: spacing.xl,
  },
  buttonPrimary: { marginTop: spacing.md },
  buttonSecondary: { marginTop: spacing.sm },
});

export default LoginScreen;
