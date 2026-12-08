import React, { useRef, useState } from 'react';
import {
  Text,
  StyleSheet,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import TextField from '../src/components/ui/TextField';
import CustomButton from '../src/components/CustomButton';
import { registerUser, loginUser } from '../src/services/api';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { colors, spacing } from '../src/theme';
import { isValidEmail, passwordPolicyError, usernamePolicyError } from '../src/utils/validation';
import { notify, messageFromError } from '../src/services/feedback';
import { saveLastLoginEmail } from '../src/services/lastLoginEmail';

const RegisterScreen = () => {
  const router = useRouter();
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const handleRegister = async () => {
    const next: Record<string, string> = {};
    const usernameError = usernamePolicyError(username);
    if (usernameError) next.username = usernameError;
    if (!email.trim()) next.email = 'El correo es obligatorio';
    else if (!isValidEmail(email)) next.email = 'Correo inválido';
    const passwordError = password ? passwordPolicyError(password) : 'La contraseña es obligatoria';
    if (passwordError) next.password = passwordError;
    setErrors(next);
    if (Object.keys(next).length) return;
    if (isLoading) return;

    setIsLoading(true);
    try {
      const response = await registerUser({ username: username.trim(), email: email.trim(), password });
      if (!response.success) {
        notify.error('No se pudo registrar', { text2: response.message });
        return;
      }

      const loginResponse = await loginUser(email, password);
      if (!loginResponse?.user || !loginResponse.token) {
        notify.error('Cuenta creada, pero no pudimos iniciar sesión');
        router.replace('/login');
        return;
      }

      await login(
        {
          id: loginResponse.user.id,
          username: loginResponse.user.username,
          email: loginResponse.user.email,
          created_at: loginResponse.user.created_at || new Date().toISOString(),
        },
        loginResponse.token
      );
      await saveLastLoginEmail(email);
      // Sin toast ni navegación aquí: AuthContext verifica el perfil y lleva a "crear perfil"
      // (antes se navegaba desde aquí y desde AuthContext a la vez).
    } catch (error: unknown) {
      notify.error('Error de registro', { text2: messageFromError(error) });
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
              label="Nombre de usuario"
              value={username}
              onChangeText={(t) => {
                setUsername(t);
                setErrors((e) => ({ ...e, username: '' }));
              }}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username-new"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => emailRef.current?.focus()}
              helper="De 3 a 30 caracteres, sin espacios"
              error={errors.username}
            />
            <TextField
              ref={emailRef}
              label="Correo electrónico"
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setErrors((e) => ({ ...e, email: '' }));
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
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
                setErrors((e) => ({ ...e, password: '' }));
              }}
              secureToggle
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={handleRegister}
              helper="Mínimo 8 caracteres, con letras y números"
              error={errors.password}
            />
            <CustomButton
              title="Crear cuenta"
              iconName="person-add-outline"
              iconPosition="right"
              iconSize={24}
              variant="primary"
              onPress={handleRegister}
              loading={isLoading}
              disabled={isLoading}
              style={styles.buttonPrimary}
            />
            {/* Texto corto en el botón (antes se partía en 2 líneas) y la pregunta como contexto */}
            <Text style={styles.haveAccount}>¿Ya tienes cuenta?</Text>
            <CustomButton
              title="Iniciar sesión"
              iconName="log-in-outline"
              iconPosition="right"
              iconSize={24}
              variant="outline"
              onPress={() => router.push('/login')}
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
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  logo: {
    width: '75%',
    maxWidth: 280,
    height: 120,
    marginBottom: spacing.xl,
    alignSelf: 'center',
  },
  buttonPrimary: { marginTop: spacing.md },
  buttonSecondary: { marginTop: spacing.xs },
  haveAccount: {
    marginTop: spacing.lg,
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: 14,
  },
});

export default RegisterScreen;
