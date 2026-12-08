// app.config.js - Permite usar variables de entorno para la URL del API
// Crear archivo .env en la raíz con: EXPO_PUBLIC_API_URL=http://TU_IP:5000
// Sin la variable, en desarrollo la app usa el host de Metro (hostUri) y el puerto 5000; en producción es obligatoria.
export default ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    apiUrl: process.env.EXPO_PUBLIC_API_URL || undefined,
  },
});
