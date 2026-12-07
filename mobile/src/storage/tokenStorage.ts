/**
 * JWT 액세스 토큰 저장소.
 *
 * 네이티브(iOS/Android): expo-secure-store 를 쓴다.
 *   - iOS  : Keychain(Secure Enclave 지원)에 암호화 저장
 *   - Android: Keystore 기반 암호화 SharedPreferences 에 저장
 *   일반 AsyncStorage 는 평문 저장이라 루팅/백업/디버그 빌드에서 토큰이 그대로 노출된다.
 *
 * 웹: SecureStore 미지원 → localStorage 로 떨어진다(개발/웹 미리보기 전용).
 *   localStorage 는 XSS 에 노출되므로 "웹은 데모용"이라는 전제에서만 쓴다.
 *   실제 서비스 웹은 httpOnly + Secure + SameSite 쿠키로 옮겨야 한다.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** 키 이름 한 곳에서만 관리한다. */
const ACCESS_TOKEN_KEY = 'coffeeking.access_token';

const IS_WEB = Platform.OS === 'web';

/**
 * 웹 환경의 Storage 접근. 사파리 프라이빗 모드·서드파티 쿠키 차단 등에서
 * localStorage 접근 자체가 예외를 던질 수 있어 매번 감싼다.
 */
function getWebStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined') {
      return null;
    }
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** 토큰 저장. 실패해도 앱이 죽지 않도록 boolean 으로 결과를 알린다. */
export async function saveAccessToken(token: string): Promise<boolean> {
  if (!token) {
    return false;
  }

  try {
    if (IS_WEB) {
      const storage = getWebStorage();
      if (!storage) {
        return false;
      }
      storage.setItem(ACCESS_TOKEN_KEY, token);
      return true;
    }

    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token, {
      // 잠금 해제된 동안에만 읽히고, 다른 기기 백업으로 복원되지 않게 한다.
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return true;
  } catch (error) {
    console.warn('[tokenStorage] 토큰 저장 실패', error);
    return false;
  }
}

/** 저장된 토큰 조회. 없거나 읽을 수 없으면 null. */
export async function getAccessToken(): Promise<string | null> {
  try {
    if (IS_WEB) {
      const storage = getWebStorage();
      return storage?.getItem(ACCESS_TOKEN_KEY) ?? null;
    }

    const token = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
    return token && token.length > 0 ? token : null;
  } catch (error) {
    console.warn('[tokenStorage] 토큰 조회 실패', error);
    return null;
  }
}

/** 로그아웃·세션 만료 시 토큰 삭제. */
export async function clearAccessToken(): Promise<void> {
  try {
    if (IS_WEB) {
      getWebStorage()?.removeItem(ACCESS_TOKEN_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  } catch (error) {
    console.warn('[tokenStorage] 토큰 삭제 실패', error);
  }
}
