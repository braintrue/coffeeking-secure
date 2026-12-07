/**
 * 토큰 저장소가 "평문 저장소(AsyncStorage) 대신 보안 저장소"를 쓰는지 고정하는 테스트.
 * 누군가 실수로 구현을 AsyncStorage 로 바꾸면 여기서 깨진다.
 */
const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 3;

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  setItemAsync: jest.fn(),
  getItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { clearAccessToken, getAccessToken, saveAccessToken } from '../tokenStorage';

const setItemAsync = SecureStore.setItemAsync as jest.Mock;
const getItemAsync = SecureStore.getItemAsync as jest.Mock;
const deleteItemAsync = SecureStore.deleteItemAsync as jest.Mock;

describe('tokenStorage (네이티브)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('이 테스트는 웹이 아닌 네이티브 경로를 검증한다', () => {
    expect(Platform.OS).not.toBe('web');
  });

  it('토큰은 SecureStore 에 잠금 해제 상태에서만 읽히도록 저장한다', async () => {
    setItemAsync.mockResolvedValueOnce(undefined);

    await expect(saveAccessToken('jwt-token')).resolves.toBe(true);

    expect(setItemAsync).toHaveBeenCalledWith('coffeeking.access_token', 'jwt-token', {
      keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  });

  it('빈 토큰은 저장하지 않는다', async () => {
    await expect(saveAccessToken('')).resolves.toBe(false);
    expect(setItemAsync).not.toHaveBeenCalled();
  });

  it('저장된 토큰을 돌려주고, 없으면 null', async () => {
    getItemAsync.mockResolvedValueOnce('jwt-token');
    await expect(getAccessToken()).resolves.toBe('jwt-token');

    getItemAsync.mockResolvedValueOnce(null);
    await expect(getAccessToken()).resolves.toBeNull();

    getItemAsync.mockResolvedValueOnce('');
    await expect(getAccessToken()).resolves.toBeNull();
  });

  it('저장소 예외는 앱을 죽이지 않고 null 로 흡수한다', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    getItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'));

    await expect(getAccessToken()).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('로그아웃 시 키를 삭제한다', async () => {
    deleteItemAsync.mockResolvedValueOnce(undefined);

    await clearAccessToken();

    expect(deleteItemAsync).toHaveBeenCalledWith('coffeeking.access_token');
  });
});
