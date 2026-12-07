/** 테이블 한 건을 보여 주는 카드. 합석/삭제 버튼의 권한·상태 판단도 여기서 끝낸다. */
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { CoffeeTable } from '../api/types';
import { colors, locationLabel, radius, spacing, typography } from '../theme';
import { formatMeetingTime, formatWon } from '../utils/format';

interface Props {
  table: CoffeeTable;
  /** 로그인한 사용자 id. host_id 와 같으면 삭제 버튼을 노출한다. */
  currentUserId: number;
  /** 이 카드에서 진행 중인 동작(중복 탭 방지) */
  busyAction: 'join' | 'delete' | null;
  onJoin: (table: CoffeeTable) => void;
  onDelete: (table: CoffeeTable) => void;
}

export default function TableCard({ table, currentUserId, busyAction, onJoin, onDelete }: Props) {
  const isHost = table.host_id === currentUserId;
  const isFull = table.participant_count >= table.capacity;
  const isClosed = table.status !== 'open';
  const canJoin = !isHost && !isFull && !isClosed;
  const hasDiscount = table.discount_per_person > 0;
  const meetingTime = formatMeetingTime(table.meeting_at);

  function joinLabel(): string {
    if (isHost) return '내가 연 테이블';
    if (isClosed || isFull) return '마감됨';
    return '합석하기';
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.locationBadge}>
          <Text style={styles.locationText}>{locationLabel(table.location_code)}</Text>
        </View>
        <Text style={styles.title} numberOfLines={1}>
          {table.title}
        </Text>
        <View style={[styles.statusBadge, table.status === 'matched' ? styles.statusMatched : null]}>
          <Text
            style={[
              styles.statusText,
              table.status === 'matched' ? styles.statusTextMatched : null,
            ]}
          >
            {table.status}
          </Text>
        </View>
      </View>

      <Text style={styles.cafe} numberOfLines={1}>
        ☕ {table.cafe_name}
      </Text>

      <View style={styles.metaRow}>
        <Text style={styles.meta}>
          👥 {table.participant_count}/{table.capacity}명
        </Text>
        {meetingTime ? <Text style={styles.meta}>🕒 {meetingTime}</Text> : null}
      </View>

      <View style={styles.priceRow}>
        <Text style={styles.finalPrice}>{formatWon(table.final_price_per_person)}</Text>
        <Text style={styles.perPerson}>/ 1인</Text>
        {hasDiscount ? (
          <>
            <Text style={styles.originalPrice}>{formatWon(table.price_per_person)}</Text>
            <View style={styles.discountChip}>
              <Text style={styles.discountText}>
                {formatWon(table.discount_per_person)} 할인
              </Text>
            </View>
          </>
        ) : null}
      </View>

      {hasDiscount ? (
        <Text style={styles.discountNote}>
          3인 이상 모이면 1인당 {formatWon(table.discount_per_person)}이 자동으로 할인됩니다.
        </Text>
      ) : null}

      <View style={styles.actions}>
        {isHost ? (
          <Pressable
            style={({ pressed }) => [
              styles.button,
              styles.deleteButton,
              pressed && styles.deleteButtonPressed,
              busyAction !== null && styles.buttonDisabled,
            ]}
            onPress={() => onDelete(table)}
            disabled={busyAction !== null}
            accessibilityRole="button"
            accessibilityLabel={`${table.title} 테이블 삭제`}
          >
            {busyAction === 'delete' ? (
              <ActivityIndicator size="small" color={colors.danger} />
            ) : (
              <Text style={styles.deleteText}>테이블 삭제</Text>
            )}
          </Pressable>
        ) : (
          <View style={styles.hostHintPlaceholder} />
        )}

        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.joinButton,
            !canJoin && styles.joinButtonDisabled,
            pressed && canJoin && styles.joinButtonPressed,
            busyAction !== null && styles.buttonDisabled,
          ]}
          onPress={() => onJoin(table)}
          disabled={!canJoin || busyAction !== null}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canJoin }}
          accessibilityLabel={`${table.title} 테이블 ${joinLabel()}`}
        >
          {busyAction === 'join' ? (
            <ActivityIndicator size="small" color={colors.textOnPrimary} />
          ) : (
            <Text style={[styles.joinText, !canJoin && styles.joinTextDisabled]}>{joinLabel()}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  locationBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  locationText: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.primary,
  },
  title: {
    flex: 1,
    fontSize: typography.heading,
    fontWeight: '700',
    color: colors.text,
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  statusMatched: {
    backgroundColor: colors.successSoft,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.4,
  },
  statusTextMatched: {
    color: colors.success,
  },
  cafe: {
    marginTop: spacing.sm,
    fontSize: typography.body,
    color: colors.textMuted,
  },
  metaRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  meta: {
    fontSize: typography.caption + 1,
    color: colors.textMuted,
    fontWeight: '600',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: spacing.md,
    gap: spacing.xs + 2,
    flexWrap: 'wrap',
  },
  finalPrice: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  perPerson: {
    fontSize: typography.caption,
    color: colors.textMuted,
  },
  originalPrice: {
    fontSize: typography.caption,
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  discountChip: {
    backgroundColor: colors.successSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  discountText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
  },
  discountNote: {
    marginTop: spacing.xs,
    fontSize: typography.caption,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  hostHintPlaceholder: {
    flex: 1,
  },
  button: {
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 96,
    minHeight: 44,
  },
  joinButton: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  joinButtonPressed: {
    backgroundColor: colors.primaryPressed,
  },
  joinButtonDisabled: {
    backgroundColor: colors.surfaceMuted,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  joinText: {
    color: colors.textOnPrimary,
    fontSize: typography.body,
    fontWeight: '700',
  },
  joinTextDisabled: {
    color: colors.textMuted,
  },
  deleteButton: {
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  deleteButtonPressed: {
    backgroundColor: colors.dangerSoft,
  },
  deleteText: {
    color: colors.danger,
    fontSize: typography.body,
    fontWeight: '700',
  },
});
