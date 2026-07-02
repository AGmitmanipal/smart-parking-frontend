import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    ActivityIndicator,
    Alert,
    RefreshControl,
    ScrollView,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { supabase } from '../services/supabase';
import api from '../services/api';
import { theme } from '../theme';
import {
    Calendar, Clock, MapPin, Trash2,
    LogOut as LogoutIcon, History, Menu,
    Car, BookOpen, CheckCircle, XCircle, AlertCircle
} from 'lucide-react-native';

// ─── Helpers ────────────────────────────────────────────────────────────────

// Parse a datetime string as UTC regardless of whether it has a Z suffix
const parseUTC = (iso) => {
    if (!iso) return new Date(0);
    // If already has timezone info, parse directly
    if (iso.endsWith('Z') || iso.includes('+') || /\d{2}:\d{2}$/.test(iso)) {
        return new Date(iso);
    }
    // Treat bare datetime string as UTC
    return new Date(iso + 'Z');
};

const fmt = (iso) => {
    if (!iso) return '—';
    const d = parseUTC(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
        ' · ' + d.toLocaleDateString([], { day: '2-digit', month: 'short' });
};

const getStatus = (item) => {
    const now = new Date();
    const endRaw = item.toTime || item.endTime;
    const end = endRaw ? parseUTC(endRaw) : null;
    if (item.status === 'cancelled') return 'cancelled';
    if (item.status === 'expired') return 'expired';
    if (end && now > end && item.status !== 'cancelled') return 'expired';
    if (item.status === 'reserved') return 'parked';
    if (item.status === 'booked') return 'booked';
    return item.status || 'expired';
};

const STATUS_META = {
    parked: { label: 'PARKED', color: '#10b981', bg: '#d1fae5', icon: Car },
    booked: { label: 'BOOKED', color: '#6366f1', bg: '#e0e7ff', icon: BookOpen },
    expired: { label: 'EXPIRED', color: '#9ca3af', bg: '#f3f4f6', icon: AlertCircle },
    cancelled: { label: 'CANCELLED', color: '#ef4444', bg: '#fee2e2', icon: XCircle },
    completed: { label: 'DONE', color: '#9ca3af', bg: '#f3f4f6', icon: CheckCircle },
};

const TABS = ['Active', 'Pre-Booked', 'History'];

// ─── Countdown Component ─────────────────────────────────────────────────────

const Countdown = ({ toTime }) => {
    const [remaining, setRemaining] = useState('');

    useEffect(() => {
        const tick = () => {
            const diff = parseUTC(toTime) - new Date();
            if (diff <= 0) { setRemaining('Expired'); return; }
            const h = Math.floor(diff / 3600000);
            const m = Math.floor((diff % 3600000) / 60000);
            const s = Math.floor((diff % 60000) / 1000);
            setRemaining(`${h > 0 ? `${h}h ` : ''}${m}m ${s}s`);
        };
        tick();
        const t = setInterval(tick, 1000);
        return () => clearInterval(t);
    }, [toTime]);

    return (
        <View style={styles.countdownRow}>
            <Clock size={13} color="#f59e0b" />
            <Text style={styles.countdownText}>Ends in: {remaining}</Text>
        </View>
    );
};

// ─── Reservation Card ─────────────────────────────────────────────────────────

const ReservationCard = React.memo(({ item, onCancel, actionLoading }) => {
    const status = getStatus(item);
    const meta = STATUS_META[status] || STATUS_META.expired;
    const Icon = meta.icon;

    const isActive = status === 'parked';
    const isBooked = status === 'booked';
    const canAct = isActive || isBooked;

    return (
        <View style={styles.card}>
            {/* Header row */}
            <View style={styles.cardHeader}>
                <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.zoneName} numberOfLines={1}>{item.zoneName || 'Parking Zone'}</Text>
                    <Text style={styles.zoneType}>{isActive ? '🚗 Active Parking' : isBooked ? '📅 Pre-Booking' : '📋 Past Record'}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                    <Icon size={11} color={meta.color} />
                    <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                </View>
            </View>

            {/* Time block */}
            <View style={styles.timeBlock}>
                <View style={styles.timeRow}>
                    <Calendar size={13} color={theme.colors.textSecondary} />
                    <Text style={styles.timeLabel}>From:</Text>
                    <Text style={styles.timeVal}>{fmt(item.fromTime || item.startTime)}</Text>
                </View>
                <View style={styles.timeRow}>
                    <Clock size={13} color={theme.colors.textSecondary} />
                    <Text style={styles.timeLabel}>Until:</Text>
                    <Text style={styles.timeVal}>{fmt(item.toTime || item.endTime)}</Text>
                </View>
                {canAct && <Countdown toTime={item.toTime || item.endTime} />}
            </View>

            {/* Actions */}
            {canAct && (
                <View style={styles.actions}>
                    <TouchableOpacity
                        style={[styles.actionBtn, styles.cancelBtn]}
                        onPress={() => onCancel(item._id, item.status)}
                        disabled={actionLoading === String(item._id)}
                    >
                        {actionLoading === String(item._id) ? (
                            <ActivityIndicator size="small" color="#ef4444" />
                        ) : (
                            <>
                                {isActive
                                    ? <LogoutIcon size={15} color="#ef4444" />
                                    : <Trash2 size={15} color="#ef4444" />}
                                <Text style={styles.cancelBtnText}>
                                    {isActive ? 'Check Out' : 'Cancel Booking'}
                                </Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            )}
        </View>
    );
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

const MyReservationsScreen = ({ navigation }) => {
    const [all, setAll] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [actionLoading, setActionLoading] = useState(null);
    const [tab, setTab] = useState(0);   // 0=Active, 1=Pre-Booked, 2=History

    const isFocused = useIsFocused();
    const intervalRef = useRef(null);

    // ── Fetch ──────────────────────────────────────────────────────────────
    const fetchAll = useCallback(async (silent = false) => {
        try {
            if (!silent) setLoading(true);
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) { setError('Not authenticated'); return; }

            const res = await api.get(`/reserve/book?userId=${session.user.id}`);
            const data = Array.isArray(res.data) ? res.data : [];
            setAll(data);
            setError(null);
        } catch (err) {
            console.error('Fetch reservations error:', err);
            if (!silent) setError('Failed to load. Pull down to retry.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    // Poll every 15 s while focused
    useEffect(() => {
        if (isFocused) {
            fetchAll(true);
            intervalRef.current = setInterval(() => fetchAll(true), 15000);
        }
        return () => clearInterval(intervalRef.current);
    }, [isFocused, fetchAll]);

    // Initial load
    useEffect(() => { fetchAll(); }, [fetchAll]);

    // ── Computed tabs ──────────────────────────────────────────────────────
    const active = useMemo(() => all.filter(r => getStatus(r) === 'parked'), [all]);
    const booked = useMemo(() => all.filter(r => getStatus(r) === 'booked'), [all]);
    const history = useMemo(() => all.filter(r => ['expired', 'cancelled', 'completed'].includes(getStatus(r))), [all]);
    const tabData = useMemo(() => [active, booked, history], [active, booked, history]);

    // ── Cancel / Check-out ─────────────────────────────────────────────────
    const handleCancel = useCallback((id, status) => {
        const isParking = status === 'reserved';
        const action = isParking ? 'Check Out' : 'Cancel Booking';
        const detail = isParking
            ? 'This will end your active parking session.'
            : 'This will cancel your upcoming booking.';

        Alert.alert(action, detail, [
            { text: 'No', style: 'cancel' },
            {
                text: 'Yes',
                style: 'destructive',
                onPress: async () => {
                    try {
                        setActionLoading(String(id));
                        const { data: { session } } = await supabase.auth.getSession();
                        const uid = session?.user?.id;
                        await api.delete(`/reserve/${id}${uid ? `?userId=${uid}` : ''}`);
                        // Optimistic: mark as cancelled locally
                        setAll(prev => prev.map(r =>
                            String(r._id) === String(id) ? { ...r, status: 'cancelled' } : r
                        ));
                        Alert.alert('✅ Done', `${action} successful.`);
                    } catch (err) {
                        const msg = err.response?.data?.detail || err.message || 'Failed. Please try again.';
                        Alert.alert('Error', msg);
                    } finally {
                        setActionLoading(null);
                        fetchAll(true);
                    }
                }
            }
        ]);
    }, [fetchAll]);

    // ── Render ─────────────────────────────────────────────────────────────
    const renderItem = useCallback(({ item }) => (
        <ReservationCard
            item={item}
            onCancel={handleCancel}
            actionLoading={actionLoading}
        />
    ), [handleCancel, actionLoading]);

    const currentData = tabData[tab];

    const emptyMessages = [
        { icon: '🅿️', text: 'No active parking sessions.\nHead to the dashboard to park!' },
        { icon: '📅', text: 'No upcoming bookings.\nPre-book a spot from the Map screen.' },
        { icon: '📋', text: 'No past records yet.' },
    ];

    return (
        <View style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <View style={styles.headerTop}>
                    <TouchableOpacity style={styles.menuBtn} onPress={() => navigation.toggleDrawer?.()}>
                        <Menu size={22} color={theme.colors.text} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>My Parkings</Text>
                    <View style={{ width: 38 }} />
                </View>

                {/* Summary pills */}
                <View style={styles.summaryRow}>
                    <View style={[styles.pill, { backgroundColor: '#d1fae5' }]}>
                        <Car size={13} color="#10b981" />
                        <Text style={[styles.pillText, { color: '#10b981' }]}>{active.length} Parked</Text>
                    </View>
                    <View style={[styles.pill, { backgroundColor: '#e0e7ff' }]}>
                        <BookOpen size={13} color="#6366f1" />
                        <Text style={[styles.pillText, { color: '#6366f1' }]}>{booked.length} Booked</Text>
                    </View>
                    <View style={[styles.pill, { backgroundColor: '#f3f4f6' }]}>
                        <History size={13} color="#9ca3af" />
                        <Text style={[styles.pillText, { color: '#9ca3af' }]}>{history.length} Past</Text>
                    </View>
                </View>

                {/* Tabs */}
                <View style={styles.tabs}>
                    {TABS.map((t, i) => (
                        <TouchableOpacity
                            key={t}
                            style={[styles.tabBtn, tab === i && styles.tabBtnActive]}
                            onPress={() => setTab(i)}
                        >
                            <Text style={[styles.tabText, tab === i && styles.tabTextActive]}>
                                {t}
                                {tabData[i].length > 0 && (
                                    <Text style={tab === i ? styles.tabBadgeActive : styles.tabBadge}>
                                        {' '}{tabData[i].length}
                                    </Text>
                                )}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            {/* Body */}
            {loading && !refreshing ? (
                <View style={styles.center}>
                    <ActivityIndicator size="large" color={theme.colors.primary} />
                    <Text style={styles.loadingText}>Loading your reservations…</Text>
                </View>
            ) : error ? (
                <View style={styles.center}>
                    <Text style={styles.errorText}>{error}</Text>
                    <TouchableOpacity style={styles.retryBtn} onPress={() => fetchAll()}>
                        <Text style={styles.retryText}>Retry</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <FlatList
                    data={currentData}
                    renderItem={renderItem}
                    keyExtractor={item => String(item._id)}
                    contentContainerStyle={styles.list}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={() => { setRefreshing(true); fetchAll(); }}
                            colors={[theme.colors.primary]}
                        />
                    }
                    ListEmptyComponent={
                        <View style={styles.emptyContainer}>
                            <Text style={styles.emptyIcon}>{emptyMessages[tab].icon}</Text>
                            <Text style={styles.emptyText}>{emptyMessages[tab].text}</Text>
                        </View>
                    }
                    initialNumToRender={6}
                    maxToRenderPerBatch={6}
                    windowSize={5}
                    removeClippedSubviews
                />
            )}
        </View>
    );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f4f6fa' },

    // Header
    header: {
        backgroundColor: '#fff',
        paddingTop: 54,
        paddingBottom: 0,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#f0f0f5',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 3,
    },
    headerTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    headerTitle: {
        fontSize: 22,
        fontWeight: '700',
        color: theme.colors.text,
    },
    menuBtn: {
        padding: 8,
        backgroundColor: '#f3f4f6',
        borderRadius: 10,
    },

    // Summary
    summaryRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 14,
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 20,
    },
    pillText: {
        fontSize: 12,
        fontWeight: '600',
    },

    // Tabs
    tabs: {
        flexDirection: 'row',
        borderTopWidth: 1,
        borderTopColor: '#f0f0f5',
    },
    tabBtn: {
        flex: 1,
        paddingVertical: 12,
        alignItems: 'center',
        borderBottomWidth: 2,
        borderBottomColor: 'transparent',
    },
    tabBtnActive: {
        borderBottomColor: theme.colors.primary,
    },
    tabText: {
        fontSize: 13,
        fontWeight: '500',
        color: '#9ca3af',
    },
    tabTextActive: {
        color: theme.colors.primary,
        fontWeight: '700',
    },
    tabBadge: { color: '#9ca3af' },
    tabBadgeActive: { color: theme.colors.primary },

    // List
    list: {
        padding: 16,
        paddingBottom: 40,
    },

    // Card
    card: {
        backgroundColor: '#fff',
        borderRadius: 16,
        padding: 16,
        marginBottom: 14,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 3,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 12,
    },
    zoneName: {
        fontSize: 16,
        fontWeight: '700',
        color: theme.colors.text,
    },
    zoneType: {
        fontSize: 12,
        color: theme.colors.textSecondary,
        marginTop: 2,
    },
    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
    },
    statusText: {
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.5,
    },

    // Times
    timeBlock: {
        backgroundColor: '#f9fafb',
        borderRadius: 10,
        padding: 10,
        gap: 6,
        marginBottom: 12,
    },
    timeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    timeLabel: {
        fontSize: 12,
        color: theme.colors.textSecondary,
        width: 38,
    },
    timeVal: {
        fontSize: 12,
        color: theme.colors.text,
        fontWeight: '500',
    },

    // Countdown
    countdownRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 2,
    },
    countdownText: {
        fontSize: 12,
        color: '#f59e0b',
        fontWeight: '700',
    },

    // Actions
    actions: {
        flexDirection: 'row',
        gap: 10,
        borderTopWidth: 1,
        borderTopColor: '#f0f0f5',
        paddingTop: 12,
    },
    actionBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 10,
        borderRadius: 10,
        minHeight: 40,
    },
    cancelBtn: {
        backgroundColor: '#fee2e2',
    },
    cancelBtnText: {
        color: '#ef4444',
        fontWeight: '700',
        fontSize: 13,
    },

    // States
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 30,
    },
    loadingText: {
        marginTop: 12,
        color: theme.colors.textSecondary,
        fontSize: 14,
    },
    errorText: {
        color: theme.colors.error,
        textAlign: 'center',
        marginBottom: 16,
        fontSize: 14,
    },
    retryBtn: {
        backgroundColor: theme.colors.primary,
        paddingHorizontal: 24,
        paddingVertical: 10,
        borderRadius: 10,
    },
    retryText: {
        color: '#fff',
        fontWeight: '700',
    },
    emptyContainer: {
        alignItems: 'center',
        marginTop: 80,
        paddingHorizontal: 30,
        gap: 12,
    },
    emptyIcon: {
        fontSize: 48,
    },
    emptyText: {
        color: theme.colors.textSecondary,
        fontSize: 15,
        textAlign: 'center',
        lineHeight: 22,
    },
});

export default MyReservationsScreen;
