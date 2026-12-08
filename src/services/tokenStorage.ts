import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

// Almacenamiento del JWT:
// - iOS/Android: expo-secure-store (Keychain / Keystore cifrado).
// - Web: AsyncStorage = localStorage. Es accesible desde JavaScript, así que un XSS podría leerlo. Riesgo aceptado
//   porque la versión web solo se usa para desarrollo/demostración; mitigaciones: tokens con caducidad (7 d),
//   revocación en el servidor (token_version: logout global, cambio de contraseña) y sin HTML dinámico en la app.
//   Para publicar la web habría que pasar a una cookie httpOnly + SameSite emitida por el backend.
const TOKEN_KEY = 'auth_token';
const LEGACY_TOKEN_KEY = 'token';

export async function saveToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(LEGACY_TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
}

export async function getToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(LEGACY_TOKEN_KEY);
  }

  const secureToken = await SecureStore.getItemAsync(TOKEN_KEY);
  if (secureToken) {
    return secureToken;
  }

  const legacyToken = await AsyncStorage.getItem(LEGACY_TOKEN_KEY);
  if (legacyToken) {
    await SecureStore.setItemAsync(TOKEN_KEY, legacyToken);
    await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
    return legacyToken;
  }

  return null;
}

export async function removeToken(): Promise<void> {
  if (Platform.OS !== 'web') {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
  await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
}
