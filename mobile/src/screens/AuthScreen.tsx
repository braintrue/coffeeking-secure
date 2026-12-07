/** 로그인 / 회원가입 화면. */
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ApiError, api } from '../api/client';
import { saveAccessToken } from '../storage/tokenStorage';
import type { User } from '../api/types';
import { colors, radius, spacing, typography } from '../theme';
import { validateAuth, type AuthFieldErrors, type AuthMode } from '../utils/validation';

interface Props {
  /** 로그인 성공 시 상위(App)로 사용자를 넘긴다. */
  onAuthenticated: (user: User) => void;
  /** 세션 만료 등 상위에서 전달한 안내 문구 */
  notice?: string | null;
}

export default function AuthScreen({ onAuthenticated, notice }: Props) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(next: AuthMode) {
    if (submitting || next === mode) {
      return;
    }
    setMode(next);
    setFieldErrors({});
    setFormError(null);
  }

  async function handleSubmit() {
    if (submitting) {
      return;
    }

    const errors = validateAuth(mode, email, password, nickname);
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        // 회원가입은 UserOut 만 돌려주므로, 곧바로 로그인해 토큰을 받는다.
        await api.signup({
          email: normalizedEmail,
          password,
          nickname: nickname.trim(),
        });
      }

      const token = await api.login({ email: normalizedEmail, password });
      const saved = await saveAccessToken(token.access_token);
      if (!saved) {
        setFormError('기기 보안 저장소에 토큰을 저장하지 못했습니다. 다시 시도해 주세요.');
        return;
      }
      onAuthenticated(token.user);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('알 수 없는 오류가 발생했습니다.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <Text style={styles.logo}>☕</Text>
          <Text style={styles.title}>CoffeeKing</Text>
          <Text style={styles.tagline}>커피 한 잔으로 이어지는 테이블</Text>
        </View>

        <View style={styles.tabs}>
          {(['login', 'signup'] as const).map((item) => {
            const active = mode === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => switchMode(item)}
                style={[styles.tab, active && styles.tabActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {item === 'login' ? '로그인' : '회원가입'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {notice ? (
          <View style={[styles.banner, styles.bannerInfo]}>
            <Text style={styles.bannerInfoText}>{notice}</Text>
          </View>
        ) : null}

        {formError ? (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={styles.bannerErrorText}>{formError}</Text>
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>이메일</Text>
          <TextInput
            style={[styles.input, fieldErrors.email ? styles.inputError : null]}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            placeholder="you@example.com"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            editable={!submitting}
            returnKeyType="next"
          />
          {fieldErrors.email ? <Text style={styles.errorText}>{fieldErrors.email}</Text> : null}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>비밀번호</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={[styles.input, styles.passwordInput, fieldErrors.password ? styles.inputError : null]}
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              placeholder="8자 이상"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              editable={!submitting}
              returnKeyType={mode === 'signup' ? 'next' : 'go'}
              onSubmitEditing={mode === 'login' ? handleSubmit : undefined}
            />
            <Pressable
              onPress={() => setShowPassword((prev) => !prev)}
              style={styles.showPasswordButton}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
              hitSlop={8}
            >
              <Text style={styles.showPasswordText}>{showPassword ? '숨기기' : '보기'}</Text>
            </Pressable>
          </View>
          {fieldErrors.password ? <Text style={styles.errorText}>{fieldErrors.password}</Text> : null}
        </View>

        {mode === 'signup' ? (
          <View style={styles.field}>
            <Text style={styles.label}>닉네임</Text>
            <TextInput
              style={[styles.input, fieldErrors.nickname ? styles.inputError : null]}
              value={nickname}
              onChangeText={(value) => {
                setNickname(value);
                if (fieldErrors.nickname) {
                  setFieldErrors((prev) => ({ ...prev, nickname: undefined }));
                }
              }}
              placeholder="테이블에서 보일 이름 (2~20자)"
              placeholderTextColor={colors.textMuted}
              maxLength={20}
              autoCorrect={false}
              editable={!submitting}
              returnKeyType="go"
              onSubmitEditing={handleSubmit}
            />
            {fieldErrors.nickname ? <Text style={styles.errorText}>{fieldErrors.nickname}</Text> : null}
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [
            styles.submitButton,
            pressed && styles.submitButtonPressed,
            submitting && styles.submitButtonDisabled,
          ]}
          onPress={handleSubmit}
          disabled={submitting}
          accessibilityRole="button"
        >
          {submitting ? (
            <ActivityIndicator color={colors.textOnPrimary} />
          ) : (
            <Text style={styles.submitText}>{mode === 'login' ? '로그인' : '가입하고 시작하기'}</Text>
          )}
        </Pressable>

        <Text style={styles.hint}>
          {mode === 'login'
            ? '계정이 없다면 회원가입 탭에서 30초면 됩니다.'
            : '가입 즉시 로그인되며, 토큰은 기기 보안 저장소(Keychain/Keystore)에 보관됩니다.'}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  brand: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  logo: {
    fontSize: 44,
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: typography.title,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.5,
  },
  tagline: {
    marginTop: spacing.xs,
    fontSize: typography.body,
    color: colors.textMuted,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.xs,
    marginBottom: spacing.lg,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  tabActive: {
    backgroundColor: colors.surface,
  },
  tabText: {
    fontSize: typography.body,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.primary,
  },
  banner: {
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bannerInfo: {
    backgroundColor: colors.primarySoft,
  },
  bannerInfoText: {
    color: colors.primaryPressed,
    fontSize: typography.body,
  },
  bannerError: {
    backgroundColor: colors.dangerSoft,
  },
  bannerErrorText: {
    color: colors.danger,
    fontSize: typography.body,
  },
  field: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: spacing.xs + 2,
    letterSpacing: 0.3,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    fontSize: typography.body,
    color: colors.text,
  },
  inputError: {
    borderColor: colors.danger,
  },
  passwordRow: {
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 64,
  },
  showPasswordButton: {
    position: 'absolute',
    right: spacing.lg,
    paddingVertical: spacing.xs,
  },
  showPasswordText: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.primary,
  },
  errorText: {
    marginTop: spacing.xs,
    fontSize: typography.caption,
    color: colors.danger,
  },
  submitButton: {
    marginTop: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  submitButtonPressed: {
    backgroundColor: colors.primaryPressed,
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitText: {
    color: colors.textOnPrimary,
    fontSize: typography.body + 1,
    fontWeight: '700',
  },
  hint: {
    marginTop: spacing.lg,
    fontSize: typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
});
