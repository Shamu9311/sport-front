import React from 'react';
import { Redirect } from 'expo-router';
import { useAuth } from '../context/AuthContext';

/**
 * Guarda declarativa para pantallas privadas: sin sesión redirige al login en el mismo render
 * (sin depender solo del efecto de navegación de AuthContext, que llega un frame tarde y dejaba
 * ver la pantalla o lanzar peticiones sin token, p. ej. al abrir un enlace directo en web).
 */
export function withAuthGuard<P extends object>(Component: React.ComponentType<P>) {
  function Guarded(props: P) {
    const { user, isLoadingAuth } = useAuth();
    if (isLoadingAuth) return null;
    if (!user) return <Redirect href="/login" />;
    return <Component {...props} />;
  }
  Guarded.displayName = `withAuthGuard(${Component.displayName || Component.name || 'Screen'})`;
  return Guarded;
}

export default withAuthGuard;
