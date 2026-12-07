/**
 * CoffeeKing 모바일 앱 루트.
 *
 * 세션 흐름
 *  1) 부팅: SecureStore 에서 JWT 조회 → GET /auth/me 로 유효성 확인
 *  2) 미로그인/만료: AuthScreen
 *  3) 로그인됨: BoardScreen
 *  4) 어느 요청이든 401 → 토큰 삭제 + 이 화면으로 복귀(AuthScreen + 안내 문구)
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError, api, onUnauthorized } from './src/api/client';
import type { User } from './src/api/types';
import AuthScreen from './src/screens/AuthScreen';
import BoardScreen from './src/screens/BoardScreen';
import { clearAccessToken, getAccessToken } from './src/storage/tokenStorage';
import { colors, spacing, typography } from './src/theme';

function Root() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** 401 은 클라이언트가 토큰을 이미 지운 뒤 알려 준다. 여기서는 화면만 되돌린다. */
  useEffect(
    () =>
      onUnauthorized(() => {
        setUser(null);
        setNotice('세션이 만료되었습니다. 다시 로그인해 주세요.');
      }),
    [],
  );

  useEffect(() => {
    let active = true;

    void (async () => {
      const token = await getAccessToken();
      if (!token) {
        if (active) {
          setBooting(false);
        }
        return;
      }

      try {
        const currentUser = await api.me();
        if (active) {
          setUser(currentUser);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          // 만료·폐기된 토큰: 지우고 로그인 화면으로.
          await clearAccessToken();
          if (active) {
            setNotice('세션이 만료되었습니다. 다시 로그인해 주세요.');
          }
        } else if (active) {
          // 네트워크 문제로 확인만 못한 경우 토큰은 남겨 두고 안내한다.
          setNotice('서버에 연결할 수 없어 로그인 상태를 확인하지 못했습니다.');
        }
      } finally {
        if (active) {
          setBooting(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = useCallback((nextUser: User) => {
    setUser(nextUser);
    setNotice(null);
  }, []);

  const handleLogout = useCallback(() => {
    setUser(null);
    setNotice(null);
    void clearAccessToken();
  }, []);

  if (booting) {
    return (
      <View style={styles.splash}>
        <Text style={styles.splashLogo}>☕</Text>
        <Text style={styles.splashTitle}>CoffeeKing</Text>
        <ActivityIndicator color={colors.primary} style={styles.splashSpinner} />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} notice={notice} />;
  }

  return <BoardScreen user={user} onLogout={handleLogout} />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashLogo: {
    fontSize: 48,
  },
  splashTitle: {
    marginTop: spacing.sm,
    fontSize: typography.title,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.5,
  },
  splashSpinner: {
    marginTop: spacing.xl,
  },
});
