import { useAuth } from '../context/AuthContext';
import { loginUser } from '../services/api';
import { isValidEmail } from '../utils/validation';

type LoginPayload = {
  email: string;
  password: string;
  onInvalidEmail: () => void;
  onMissingFields: () => void;
  onIncompleteUser: () => void;
  onError: (message: string) => void;
};

/**
 * Flujo de login. Devuelve true si se inició sesión. La navegación (verificación de perfil → tabs o crear perfil)
 * la hace AuthContext; aquí no se navega para no competir con él.
 */
export function useLoginWithProfileRedirect() {
  const { login } = useAuth();

  const submitLogin = async ({
    email,
    password,
    onInvalidEmail,
    onMissingFields,
    onIncompleteUser,
    onError,
  }: LoginPayload): Promise<boolean> => {
    if (!email || !password) {
      onMissingFields();
      return false;
    }
    if (!isValidEmail(email)) {
      onInvalidEmail();
      return false;
    }

    try {
      const response = await loginUser(email, password);
      if (response?.user && response?.token) {
        if (!response.user.id) {
          onIncompleteUser();
          return false;
        }
        const userData = {
          id: response.user.id,
          username: response.user.username || '',
          email: response.user.email || '',
          created_at: response.user.created_at || new Date().toISOString(),
        };
        await login(userData, response.token);
        return true;
      }
      onIncompleteUser();
      return false;
    } catch (error: any) {
      console.error('Login failed:', error);
      let errorMessage = 'Ocurrió un error inesperado durante el inicio de sesión.';
      if (error.status === 401) {
        errorMessage = 'Usuario o contraseña incorrectos.';
      } else if (error.message) {
        errorMessage = error.message;
      }
      onError(errorMessage);
      return false;
    }
  };

  return { submitLogin };
}
