/** 새 테이블(합석 모임)을 여는 모달. 서버 검증 규칙과 같은 조건으로 미리 막는다. */
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ApiError, api } from '../api/client';
import { MAX_TABLE_CAPACITY, MIN_TABLE_CAPACITY, type CoffeeTable } from '../api/types';
import { colors, LOCATION_CODES, locationLabel, radius, spacing, typography } from '../theme';
import { validateTableForm, type TableFormErrors } from '../utils/validation';

interface Props {
  visible: boolean;
  /** 필터로 고른 장소를 기본값으로 채운다. */
  defaultLocationCode?: string | null;
  onClose: () => void;
  onCreated: (table: CoffeeTable) => void;
}

/**
 * 프리셋 외 지역도 코드로 입력할 수 있게 열어 두되,
 * 오타가 그대로 코드가 되지 않도록 소문자·숫자·-·_ 만 허용한다(validation.ts).
 */

export default function CreateTableModal({ visible, defaultLocationCode, onClose, onCreated }: Props) {
  const [title, setTitle] = useState('');
  const [locationCode, setLocationCode] = useState(defaultLocationCode ?? LOCATION_CODES[0]);
  const [cafeName, setCafeName] = useState('');
  const [capacity, setCapacity] = useState(3);
  const [errors, setErrors] = useState<TableFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 모달을 열 때마다 이전 입력이 남아 있지 않도록 초기화한다.
  useEffect(() => {
    if (visible) {
      setTitle('');
      setCafeName('');
      setCapacity(3);
      setLocationCode(defaultLocationCode ?? LOCATION_CODES[0]);
      setErrors({});
      setSubmitError(null);
      setSubmitting(false);
    }
  }, [visible, defaultLocationCode]);

  function validate(): TableFormErrors {
    return validateTableForm({ title, cafeName, locationCode, capacity });
  }

  async function handleSubmit() {
    if (submitting) {
      return;
    }
    const nextErrors = validate();
    setErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createTable({
        title: title.trim(),
        cafe_name: cafeName.trim(),
        location_code: locationCode.trim().toLowerCase(),
        capacity,
      });
      onCreated(created);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : '테이블을 열지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetWrapper}
        >
          <View style={styles.sheet}>
            <View style={styles.grabber} />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetContent}
            >
              <Text style={styles.heading}>새 테이블 열기</Text>
              <Text style={styles.subheading}>
                열면 내가 1번째 참여자가 되고, 정원이 차면 자동으로 matched 로 바뀝니다.
              </Text>

              {submitError ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{submitError}</Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>제목</Text>
                <TextInput
                  style={[styles.input, errors.title ? styles.inputError : null]}
                  value={title}
                  onChangeText={(value) => {
                    setTitle(value);
                    if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  placeholder="예: 성수 로스터리에서 커피 한 잔"
                  placeholderTextColor={colors.textMuted}
                  maxLength={60}
                  editable={!submitting}
                />
                {errors.title ? <Text style={styles.errorText}>{errors.title}</Text> : null}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>장소</Text>
                <View style={styles.chipRow}>
                  {LOCATION_CODES.map((code) => {
                    const active = code === locationCode;
                    return (
                      <Pressable
                        key={code}
                        onPress={() => {
                          setLocationCode(code);
                          if (errors.location) setErrors((prev) => ({ ...prev, location: undefined }));
                        }}
                        style={[styles.chip, active && styles.chipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {locationLabel(code)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  style={[styles.input, styles.codeInput, errors.location ? styles.inputError : null]}
                  value={locationCode}
                  onChangeText={(value) => {
                    setLocationCode(value);
                    if (errors.location) setErrors((prev) => ({ ...prev, location: undefined }));
                  }}
                  placeholder="직접 입력: gangnam"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={24}
                  editable={!submitting}
                />
                {errors.location ? <Text style={styles.errorText}>{errors.location}</Text> : null}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>카페 이름</Text>
                <TextInput
                  style={[styles.input, errors.cafe ? styles.inputError : null]}
                  value={cafeName}
                  onChangeText={(value) => {
                    setCafeName(value);
                    if (errors.cafe) setErrors((prev) => ({ ...prev, cafe: undefined }));
                  }}
                  placeholder="예: 어니언 성수"
                  placeholderTextColor={colors.textMuted}
                  maxLength={80}
                  editable={!submitting}
                />
                {errors.cafe ? <Text style={styles.errorText}>{errors.cafe}</Text> : null}
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>정원 (2~6명)</Text>
                <View style={styles.stepperRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.stepperButton,
                      pressed && styles.stepperButtonPressed,
                      capacity <= MIN_TABLE_CAPACITY && styles.stepperButtonDisabled,
                    ]}
                    onPress={() => setCapacity((prev) => Math.max(MIN_TABLE_CAPACITY, prev - 1))}
                    disabled={capacity <= MIN_TABLE_CAPACITY || submitting}
                    accessibilityRole="button"
                    accessibilityLabel="정원 줄이기"
                  >
                    <Text style={styles.stepperSymbol}>−</Text>
                  </Pressable>
                  <Text style={styles.stepperValue}>{capacity}</Text>
                  <Pressable
                    style={({ pressed }) => [
                      styles.stepperButton,
                      pressed && styles.stepperButtonPressed,
                      capacity >= MAX_TABLE_CAPACITY && styles.stepperButtonDisabled,
                    ]}
                    onPress={() => setCapacity((prev) => Math.min(MAX_TABLE_CAPACITY, prev + 1))}
                    disabled={capacity >= MAX_TABLE_CAPACITY || submitting}
                    accessibilityRole="button"
                    accessibilityLabel="정원 늘리기"
                  >
                    <Text style={styles.stepperSymbol}>+</Text>
                  </Pressable>
                  <Text style={styles.stepperHint}>
                    {capacity === 2 ? '1:1 커피' : '3인 이상 · 1인당 500원 할인'}
                  </Text>
                </View>
                {errors.capacity ? <Text style={styles.errorText}>{errors.capacity}</Text> : null}
              </View>

              <View style={styles.footer}>
                <Pressable
                  style={({ pressed }) => [
                    styles.cancelButton,
                    pressed && styles.cancelButtonPressed,
                  ]}
                  onPress={onClose}
                  disabled={submitting}
                  accessibilityRole="button"
                >
                  <Text style={styles.cancelText}>취소</Text>
                </Pressable>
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
                    <Text style={styles.submitText}>테이블 열기</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(43, 33, 24, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetWrapper: {
    maxHeight: '92%',
  },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    paddingTop: spacing.sm,
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    marginBottom: spacing.md,
  },
  sheetContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  heading: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  subheading: {
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    fontSize: typography.caption + 1,
    color: colors.textMuted,
    lineHeight: 18,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorBannerText: {
    color: colors.danger,
    fontSize: typography.body,
  },
  errorText: {
    marginTop: spacing.xs,
    fontSize: typography.caption,
    color: colors.danger,
  },
  field: {
    marginBottom: spacing.lg,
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
  codeInput: {
    marginTop: spacing.sm,
  },
  inputError: {
    borderColor: colors.danger,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: typography.caption + 1,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipTextActive: {
    color: colors.textOnPrimary,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepperButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  stepperButtonDisabled: {
    opacity: 0.4,
  },
  stepperSymbol: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.primary,
    lineHeight: 26,
  },
  stepperValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
  },
  stepperHint: {
    flex: 1,
    fontSize: typography.caption,
    color: colors.textMuted,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancelButtonPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  cancelText: {
    fontSize: typography.body,
    fontWeight: '700',
    color: colors.textMuted,
  },
  submitButton: {
    flex: 2,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  submitButtonPressed: {
    backgroundColor: colors.primaryPressed,
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitText: {
    fontSize: typography.body,
    fontWeight: '700',
    color: colors.textOnPrimary,
  },
});
