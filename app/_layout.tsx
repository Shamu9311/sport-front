// app/_layout.tsx
import '../src/utils/silenceConsole';
import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import NetworkErrorBanner from '../src/components/NetworkErrorBanner';
import { AppErrorBoundary } from '../src/components/AppErrorBoundary';
import { ConfirmProvider } from '../src/context/ConfirmContext';
import { appToastConfig } from '../src/components/ui/AppToast';
import { colors, fontFamily } from '../src/theme';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import Toast from 'react-native-toast-message';

// El splash nativo se mantiene hasta tener fuentes Y sesión cargadas (antes se veía un spinner intermedio
// entre el splash y la primera pantalla).
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  if (!fontsLoaded) {
    return null; // sigue visible el splash nativo
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppErrorBoundary>
          <ConfirmProvider>
            <AuthProvider>
              <View style={{ flex: 1 }}>
                <RootLayoutNav />
                <NetworkErrorBanner />
                <Toast config={appToastConfig} topOffset={56} />
              </View>
            </AuthProvider>
          </ConfirmProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootLayoutNav() {
  const { isLoadingAuth } = useAuth();
  const splashHiddenRef = React.useRef(false);

  useEffect(() => {
    if (isLoadingAuth || splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, [isLoadingAuth]);

  if (isLoadingAuth && !splashHiddenRef.current) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.background,
        },
        headerTintColor: colors.primary,
        headerTitleStyle: {
          color: colors.textPrimary,
          fontFamily: fontFamily.semibold,
        },
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
        animation: 'slide_from_right',
        animationDuration: 300,
      }}
    >
      <Stack.Screen name='index' options={{ headerShown: false }} />
      <Stack.Screen name='(tabs)' options={{ headerShown: false }} />
      <Stack.Screen name='login' options={{ headerShown: false }} />
      <Stack.Screen name='register' options={{ headerShown: false }} />
      <Stack.Screen name='loading-profile' options={{ headerShown: false }} />
      <Stack.Screen name='create-profile' options={{ headerShown: false }} />
      <Stack.Screen name='edit-profile' options={{ headerShown: false }} />
      <Stack.Screen
        name='products/[productId]'
        options={{
          headerStyle: {
            backgroundColor: colors.background,
          },
          headerTintColor: colors.primary,
          headerTitleStyle: {
            color: colors.textPrimary,
          },
          headerShadowVisible: false,
          presentation: 'card',
        }}
      />
    </Stack>
  );
}
