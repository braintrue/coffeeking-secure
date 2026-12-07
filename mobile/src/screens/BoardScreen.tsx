/** 테이블 보드: 장소 필터 · 당겨서 새로고침 · 합석/삭제 · 새 테이블 열기. */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, api } from '../api/client';
import type { CoffeeTable, User } from '../api/types';
import CreateTableModal from '../components/CreateTableModal';
import TableCard from '../components/TableCard';
import { colors, LOCATION_CODES, locationLabel, radius, spacing, typography } from '../theme';
import { formatWon } from '../utils/format';

interface Props {
  user: User;
  onLogout: () => void;
}

type Busy = { tableId: number; action: 'join' | 'delete' } | null;

export default function BoardScreen({ user, onLogout }: Props) {
  /** null = 전체 */
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [tables, setTables] = useState<CoffeeTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [createVisible, setCreateVisible] = useState(false);

  const insets = useSafeAreaInsets();

  /** 필터를 연달아 바꿀 때 늦게 도착한 이전 응답이 화면을 덮어쓰지 않도록 순번을 매긴다. */
  const requestSeq = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
      }
    };
  }, []);

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const seq = ++requestSeq.current;
      if (mode === 'initial') {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      try {
        const data = await api.listTables(selectedLocation);
        if (seq !== requestSeq.current) {
          return;
        }
        setTables(data);
      } catch (err) {
        if (seq !== requestSeq.current) {
          return;
        }
        setError(
          err instanceof ApiError ? err.message : '테이블 목록을 불러오지 못했습니다.',
        );
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [selectedLocation],
  );

  // 마운트 시 1회 + 필터 변경 시마다 재조회
  useEffect(() => {
    void load('initial');
  }, [load]);

  async function handleJoin(table: CoffeeTable) {
    if (busy) {
      return;
    }
    setBusy({ tableId: table.id, action: 'join' });
    try {
      const updated = await api.joinTable(table.id);
      // 서버가 돌려준 최신 상태(인원·할인·status)로 그 카드만 교체한다.
      setTables((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showToast(
        updated.status === 'matched'
          ? '합석 완료! 정원이 차서 테이블이 마감되었습니다.'
          : `합석 완료! ${updated.participant_count}/${updated.capacity}명 · 1인 ${formatWon(updated.final_price_per_person)}`,
      );
    } catch (err) {
      // 409(정원 초과/중복 참여)·404 는 서버 문구를 그대로 보여 준다.
      showToast(err instanceof ApiError ? err.message : '합석하지 못했습니다.');
      if (err instanceof ApiError && err.status === 409) {
        void load('refresh');
      }
    } finally {
      setBusy(null);
    }
  }

  function handleDeleteRequest(table: CoffeeTable) {
    if (busy) {
      return;
    }
    Alert.alert(
      '테이블을 삭제할까요?',
      `"${table.title}" 과(와) 참여 기록이 모두 사라집니다. 되돌릴 수 없습니다.`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => {
            void handleDelete(table);
          },
        },
      ],
    );
  }

  async function handleDelete(table: CoffeeTable) {
    setBusy({ tableId: table.id, action: 'delete' });
    try {
      await api.deleteTable(table.id);
      setTables((prev) => prev.filter((item) => item.id !== table.id));
      showToast('테이블을 삭제했습니다.');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '삭제하지 못했습니다.');
      if (err instanceof ApiError && err.status === 404) {
        void load('refresh');
      }
    } finally {
      setBusy(null);
    }
  }

  const filters: { key: string | null; label: string }[] = [
    { key: null, label: '전체' },
    ...LOCATION_CODES.map((code) => ({ key: code, label: locationLabel(code) })),
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.brand}>☕ CoffeeKing</Text>
          <Text style={styles.greeting}>{user.nickname}님, 오늘 어디서 커피 하실래요?</Text>
        </View>
        <Pressable
          onPress={onLogout}
          style={({ pressed }) => [styles.logoutButton, pressed && styles.logoutButtonPressed]}
          accessibilityRole="button"
          accessibilityLabel="로그아웃"
          hitSlop={6}
        >
          <Text style={styles.logoutText}>로그아웃</Text>
        </Pressable>
      </View>

      <View style={styles.filterBlock}>
        <FlatList
          horizontal
          data={filters}
          keyExtractor={(item) => item.key ?? 'all'}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterList}
          renderItem={({ item }) => {
            const active = selectedLocation === item.key;
            return (
              <Pressable
                onPress={() => setSelectedLocation(item.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{item.label}</Text>
              </Pressable>
            );
          }}
        />
      </View>

      {toast ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => void load('initial')} hitSlop={8}>
            <Text style={styles.retryText}>다시 시도</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>테이블을 불러오는 중…</Text>
        </View>
      ) : (
        <FlatList
          data={tables}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load('refresh')}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          renderItem={({ item }) => (
            <TableCard
              table={item}
              currentUserId={user.id}
              busyAction={busy && busy.tableId === item.id ? busy.action : null}
              onJoin={handleJoin}
              onDelete={handleDeleteRequest}
            />
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🪑</Text>
              <Text style={styles.emptyTitle}>
                {selectedLocation ? `${locationLabel(selectedLocation)}에 열린 테이블이 없어요` : '아직 열린 테이블이 없어요'}
              </Text>
              <Text style={styles.emptyHint}>첫 테이블을 열고 커피 메이트를 기다려 보세요.</Text>
            </View>
          }
        />
      )}

      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom: insets.bottom + spacing.lg },
          pressed && styles.fabPressed,
        ]}
        onPress={() => setCreateVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="새 테이블 열기"
      >
        <Text style={styles.fabText}>＋ 테이블 열기</Text>
      </Pressable>

      <CreateTableModal
        visible={createVisible}
        defaultLocationCode={selectedLocation}
        onClose={() => setCreateVisible(false)}
        onCreated={(created) => {
          setCreateVisible(false);
          showToast(`"${created.title}" 테이블을 열었습니다.`);
          // 필터 밖 지역에 만들었으면 목록에 안 보이므로, 필터를 전체로 되돌려 확인시킨다.
          if (selectedLocation && selectedLocation !== created.location_code) {
            setSelectedLocation(null);
          } else {
            void load('refresh');
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
  },
  brand: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.3,
  },
  greeting: {
    marginTop: 2,
    fontSize: typography.caption + 1,
    color: colors.textMuted,
  },
  logoutButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  logoutButtonPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  logoutText: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.textMuted,
  },
  filterBlock: {
    paddingBottom: spacing.sm,
  },
  filterList: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: {
    fontSize: typography.caption + 1,
    fontWeight: '600',
    color: colors.textMuted,
  },
  filterTextActive: {
    color: colors.textOnPrimary,
  },
  toast: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.primaryPressed,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  toastText: {
    color: colors.textOnPrimary,
    fontSize: typography.caption + 1,
    fontWeight: '600',
  },
  errorBanner: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: typography.caption + 1,
  },
  retryText: {
    color: colors.danger,
    fontSize: typography.caption + 1,
    fontWeight: '800',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: typography.caption + 1,
    color: colors.textMuted,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 120,
    flexGrow: 1,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
    gap: spacing.xs,
  },
  emptyEmoji: {
    fontSize: 40,
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  emptyHint: {
    fontSize: typography.caption + 1,
    color: colors.textMuted,
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    shadowColor: '#2B2118',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  fabPressed: {
    backgroundColor: colors.primaryPressed,
  },
  fabText: {
    color: colors.textOnPrimary,
    fontSize: typography.body,
    fontWeight: '800',
  },
});
