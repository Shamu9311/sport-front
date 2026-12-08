import * as React from 'react';
import { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getProfile } from '../services/api';
import { setSessionInvalidatedHandler } from '../services/sessionInvalidation';
import NotificationService from '../services/notificationService';
import { saveToken, getToken, removeToken } from '../services/tokenStorage';
import { isJwtExpired, decodeJwtPayload } from '../utils/jwt';
import { AppState } from 'react-native';
import { notifySessionInvalidated } from '../services/sessionInvalidation';
import { setSessionExpiredNoticePending } from '../services/lastLoginEmail';
import { notify } from '../services/feedback';
import { usePathname, useRouter, useSegments } from 'expo-router';

interface User {
  id: number;
  username: string;
  email: string;
  created_at: string;
}

interface AuthContextType {
  user: User | null;
  userToken: string | null;
  isLoadingAuth: boolean;
  hasProfile: boolean | null; // null significa que aún no se ha verificado
  isCheckingProfile: boolean;
  profileVerified: boolean; // Nuevo flag para indicar que la verificación ha terminado
  /** Error de red/servidor al verificar el perfil (distinto de "no tiene perfil"). */
  profileError: string | null;
  login: (userData: User, token?: string) => Promise<void>;
  /** Sustituye el token guardado (p. ej. tras cambiar la contraseña). */
  updateToken: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  checkUserProfile: () => Promise<boolean>;
  setHasProfile: (value: boolean) => void;
  handleRouteChanges: () => void; // Nueva función para manejar cambios de ruta
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  const [isCheckingProfile, setIsCheckingProfile] = useState(false);
  const [profileVerified, setProfileVerified] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [redirectingFromAuth, setRedirectingFromAuth] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  // Ruta pedida antes de la verificación de perfil (deep links / URL directa en web)
  const pendingRouteRef = React.useRef<string | null>(null);

  // Usar un ref para saber si el componente está montado
  const mountedRef = React.useRef(false);

  // Establecer el componente como montado después de un retraso
  useEffect(() => {
    mountedRef.current = true;
    setIsMounted(true);
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Cargar sesión guardada al iniciar la app
  useEffect(() => {
    const loadStoredSession = async () => {
      try {
        const storedUser = await AsyncStorage.getItem('user');
        const storedToken = await getToken();

        if (storedUser && storedToken) {
          if (isJwtExpired(storedToken)) {
            await AsyncStorage.removeItem('user');
            await removeToken();
          } else {
            const userData = JSON.parse(storedUser);
            setUser(userData);
            setUserToken(storedToken);
          }
        }
      } catch (error) {
        console.error('Error loading session:', error);
      } finally {
        setIsLoadingAuth(false);
      }
    };

    loadStoredSession();
  }, []);

  // Verificar si el usuario tiene un perfil
  const checkUserProfile = async (): Promise<boolean> => {
    if (!user) return false;

    setIsCheckingProfile(true);
    setProfileVerified(false); // Reiniciamos el flag de verificación completa
    setProfileError(null);

    try {
      const response = await getProfile(user.id);
      if (response?.success && response.data?.profile) {
        setHasProfile(true);
        setProfileVerified(true);
        return true;
      }
      if (response?.notFound) {
        // Solo un "no existe" confirmado lleva a crear perfil
        setHasProfile(false);
        setProfileVerified(true);
        return false;
      }
      // Error de red/servidor: no se asume "sin perfil" (evita sobrescribir un perfil existente).
      // La pantalla de carga muestra el error con Reintentar / Cerrar sesión.
      setHasProfile(null);
      setProfileError(response?.message || 'No se pudo verificar tu perfil');
      return false;
    } catch (error: any) {
      if (error?.status === 401) return false; // el interceptor ya invalida la sesión
      console.error('Error verificando perfil de usuario:', error);
      setHasProfile(null);
      setProfileError(error?.message || 'No se pudo verificar tu perfil');
      return false;
    } finally {
      setIsCheckingProfile(false);
    }
  };

  // Control directo de navegación basado en el estado de autenticación y perfil
  const handleRouteChanges = () => {
    if (!mountedRef.current || !isMounted) {
      return;
    }

    const seg = segments[0] || '';
    const isPublicRoute = ['login', 'register'].includes(seg);
    const isProfileCreationRoute = seg === 'create-profile';
    const isLoadingProfileRoute = seg === 'loading-profile';

    if (!user && isLoadingProfileRoute) {
      router.replace('/login');
      return;
    }

    if (user && profileError) {
      // Error al verificar el perfil: se queda en la pantalla de carga, que ofrece reintentar
      if (!isLoadingProfileRoute) {
        if (pathname && pathname !== '/' && !isPublicRoute) pendingRouteRef.current = pathname;
        router.replace('/loading-profile');
      }
      return;
    }

    if (isCheckingProfile && user) {
      // Tras iniciar sesión/registrarse (rutas públicas) también se pasa por la pantalla de carga: la navegación
      // la decide solo AuthContext (antes la hacían también login/registro y competían).
      const allowedDuringCheck = ['loading-profile', 'create-profile'];
      if (!allowedDuringCheck.includes(seg)) {
        // Recordar la ruta pedida (deep link / URL directa) para volver a ella tras verificar el perfil.
        // Antes siempre se terminaba en Inicio.
        if (pathname && pathname !== '/' && !isPublicRoute) {
          pendingRouteRef.current = pathname;
        }
        router.replace('/loading-profile');
      }
      return;
    }

    if (!user && !isPublicRoute && !isLoadingProfileRoute) {
      router.replace('/login');
      return;
    }

    if (user) {
      if (profileVerified) {
        if (isLoadingProfileRoute) {
          if (hasProfile) {
            const target = pendingRouteRef.current || '/';
            pendingRouteRef.current = null;
            router.replace(target as any);
          } else {
            router.replace('/create-profile');
          }
          return;
        }
        if (hasProfile) {
          if (isPublicRoute) {
            router.replace('/');
          } else if (isProfileCreationRoute) {
            router.replace('/');
          }
        } else {
          if (!isProfileCreationRoute) {
            setRedirectingFromAuth(true);
            router.replace('/create-profile');
          }
        }
        return;
      }
      return;
    }
  };

  // Verificar automáticamente el perfil cuando cambia el usuario
  useEffect(() => {
    if (user) {
      checkUserProfile();
    } else {
      setHasProfile(null);
      setProfileVerified(false);
      setProfileError(null);
    }
  }, [user]);

  // Refs para evitar re-renders innecesarios en navegación
  const lastNavigationRef = React.useRef<string>('');

  // 401 en peticiones autenticadas: limpiar estado React y volver al login (storage ya lo limpia api.ts)
  useEffect(() => {
    const onSessionInvalidated = async () => {
      try {
        await removeToken();
        await NotificationService.cancelAllNotifications();
      } catch (e) {
        console.error('Error clearing session:', e);
      }
      setUser(null);
      setUserToken(null);
      setHasProfile(null);
      setProfileVerified(false);
      setProfileError(null);
      setIsCheckingProfile(false);
      lastNavigationRef.current = '';
      if (mountedRef.current) {
        notify.warning('Tu sesión expiró', {
          text2: 'Inicia sesión de nuevo para continuar.',
        });
        router.replace('/login');
      }
    };
    setSessionInvalidatedHandler(onSessionInvalidated);
    return () => setSessionInvalidatedHandler(null);
  }, [router]);

  // Efecto para manejar navegación automática basada en el estado actual
  useEffect(() => {
    if (isLoadingAuth || !mountedRef.current || !isMounted) return;

    if (!user) {
      const isPublicRoute = ['login', 'register'].includes(segments[0] || '');
      if (!isPublicRoute) {
        router.replace('/login');
      }
      return;
    }

    if (user && (isCheckingProfile || profileError)) {
      handleRouteChanges();
      return;
    }

    if (!isCheckingProfile && profileVerified) {
      const stateKey = `${user.id}-${hasProfile}-${segments[0]}`;
      if (lastNavigationRef.current !== stateKey) {
        lastNavigationRef.current = stateKey;
        handleRouteChanges();
      }
    }
  }, [user?.id, hasProfile, profileVerified, profileError, segments[0], isLoadingAuth, isCheckingProfile, isMounted]);

  // Caducidad del JWT con la app abierta o al volver de segundo plano: antes solo se comprobaba al arrancar,
  // y el usuario descubría la sesión vencida con un error en mitad de una acción.
  useEffect(() => {
    if (!userToken) return;
    const expireNow = async () => {
      if (!isJwtExpired(userToken, 0)) return;
      try {
        await AsyncStorage.removeItem('user');
        await removeToken();
        await setSessionExpiredNoticePending();
      } catch (e) {
        console.error('Error clearing expired session:', e);
      }
      notifySessionInvalidated();
    };
    const exp = decodeJwtPayload(userToken)?.exp;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (typeof exp === 'number') {
      const ms = exp * 1000 - Date.now();
      // setTimeout admite como máximo ~24,8 días; los tokens de la app duran 7
      if (ms <= 0) void expireNow();
      else if (ms < 2_000_000_000) timer = setTimeout(() => void expireNow(), ms + 1000);
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void expireNow();
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [userToken]);

  // Resetear el flag de redirección cuando cambia la ruta
  useEffect(() => {
    setRedirectingFromAuth(false);
  }, [segments[0]]);

  const login = async (userData: User, token?: string) => {
    if (!token) {
      throw new Error('No se recibió token de autenticación');
    }

    setIsLoadingAuth(true);
    try {
      await AsyncStorage.setItem('user', JSON.stringify(userData));
      await saveToken(token);

      setUserToken(token);
      setUser(userData);
    } catch (error) {
      console.error('Error saving session:', error);
      throw error;
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const updateToken = async (token: string) => {
    await saveToken(token);
    setUserToken(token);
  };

  const logout = async () => {
    try {
      await NotificationService.cancelAllNotifications();
      await AsyncStorage.removeItem('user');
      await removeToken();

      // Limpiar estado
      setUser(null);
      setUserToken(null);
      setHasProfile(null);
      setProfileVerified(false);
      setProfileError(null);
    } catch (error) {
      console.error('Error during logout:', error);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userToken,
        isLoadingAuth,
        hasProfile,
        isCheckingProfile,
        profileVerified,
        profileError,
        login,
        updateToken,
        logout,
        checkUserProfile,
        setHasProfile,
        handleRouteChanges,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
