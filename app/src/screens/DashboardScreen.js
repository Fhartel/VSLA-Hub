import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errMsg } from '../api';
import { useAuth } from '../AuthContext';
import { useGroup } from '../GroupContext';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  H2,
  Loading,
  Muted,
  Screen,
  money,
  shortDate,
} from '../components/ui';
import { useFocusLoad } from '../hooks';
import { colors } from '../theme';

const typeLabel = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  loan_disbursement: 'Loan received',
  loan_repayment: 'Loan repayment',
  shareout: 'Share-out payout',
  loan_settlement: 'Loan settled at share-out',
};
export const isInflow = type => type === 'deposit' || type === 'loan_repayment';
export const isBookEntry = type => type === 'loan_settlement';

const Stat = ({ label, value, tone }) => (
  <View style={s.stat}>
    <Muted>{label}</Muted>
    <Text style={[s.statValue, tone && { color: tone }]}>{value}</Text>
  </View>
);

const Chart = ({ monthly }) => {
  const max = Math.max(1, ...monthly.flatMap(m => [m.inflow, m.outflow]));
  return (
    <View>
      <View style={s.chart}>
        {monthly.map(m => (
          <View key={m.month} style={s.chartCol}>
            <View style={s.bars}>
              <View
                style={[s.bar, { height: (m.inflow / max) * 110, backgroundColor: colors.inflow }]}
              />
              <View
                style={[
                  s.bar,
                  { height: (m.outflow / max) * 110, backgroundColor: colors.outflow },
                ]}
              />
            </View>
            <Muted style={{ fontSize: 11 }}>
              {m.month.slice(5)}/{m.month.slice(2, 4)}
            </Muted>
          </View>
        ))}
      </View>
      <Muted style={{ marginTop: 8 }}>Green: money in (deposits, repayments)</Muted>
      <Muted>Orange: money out (withdrawals, loans, share-outs)</Muted>
    </View>
  );
};

const dateKey = date => date.toISOString().slice(0, 10);

const calendarWeeks = (month, dailySavings) => {
  const year = month.getUTCFullYear();
  const monthIndex = month.getUTCMonth();
  const firstWeekday = (new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

  return Array.from({ length: cellCount / 7 }, (_, weekIndex) => {
    const days = Array.from({ length: 7 }, (_, dayIndex) => {
      const date = new Date(
        Date.UTC(year, monthIndex, weekIndex * 7 + dayIndex - firstWeekday + 1),
      );
      const key = dateKey(date);
      return {
        key,
        date,
        amount: dailySavings[key] || 0,
        inMonth: date.getUTCMonth() === monthIndex,
      };
    });
    return { days, total: days.reduce((total, day) => total + day.amount, 0) };
  });
};

const SavingsCalendar = ({ month, dailySavings, onMonthChange }) => {
  const now = new Date();
  const isCurrentMonth =
    month.getUTCFullYear() === now.getUTCFullYear() && month.getUTCMonth() === now.getUTCMonth();
  const weeks = calendarWeeks(month, dailySavings);
  const hasSavings = Object.keys(dailySavings).length > 0;

  return (
    <View>
      <View style={s.calendarHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() =>
            onMonthChange(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)))
          }
          style={s.monthArrow}
        >
          <Text style={s.monthArrowText}>{'<'}</Text>
        </Pressable>
        <Text style={s.monthTitle}>
          {month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          disabled={isCurrentMonth}
          onPress={() =>
            onMonthChange(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1)))
          }
          style={[s.monthArrow, isCurrentMonth && s.disabledArrow]}
        >
          <Text style={[s.monthArrowText, isCurrentMonth && s.disabledArrowText]}>{'>'}</Text>
        </Pressable>
      </View>
      {!hasSavings ? (
        <Muted>No recorded saving days yet.</Muted>
      ) : (
        <>
          <View style={s.calendarWeek}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
              <Text key={day} style={s.weekday}>
                {day}
              </Text>
            ))}
          </View>
          {weeks.map((week, index) => (
            <View key={week.days[0].key} style={s.weekBlock}>
              <View style={s.calendarWeek}>
                {week.days.map(day => (
                  <View
                    key={day.key}
                    accessible
                    accessibilityLabel={`${day.key}: UGX ${day.amount} saved`}
                    style={[
                      s.calendarDay,
                      day.amount > 0 && s.savedDay,
                      !day.inMonth && s.outsideDay,
                    ]}
                  >
                    <Text style={[s.dayNumber, !day.inMonth && s.outsideDayText]}>
                      {day.date.getUTCDate()}
                    </Text>
                    <View style={[s.savingDot, day.amount > 0 && s.activeSavingDot]} />
                  </View>
                ))}
              </View>
              <View style={s.weekTotal}>
                <Muted style={s.weekTotalLabel}>Week {index + 1}</Muted>
                <Text style={s.weekTotalAmount}>{money(week.total)}</Text>
              </View>
            </View>
          ))}
          <Muted style={s.calendarHint}>
            Green dots mark saving days. Weeks run Monday to Sunday.
          </Muted>
        </>
      )}
    </View>
  );
};

export default function DashboardScreen() {
  const { user } = useAuth();
  const { group, groupId, role } = useGroup();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState('');
  const [dailySavings, setDailySavings] = useState(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  });
  const loader = useCallback(
    () => api.get(`/groups/${groupId}/dashboard`).then(r => r.data),
    [groupId],
  );
  const { data, error, loading, refreshing, onRefresh } = useFocusLoad(loader);

  useEffect(() => {
    setCalendarOpen(false);
    setCalendarError('');
    setDailySavings(null);
    const now = new Date();
    setCalendarMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  }, [groupId]);

  const openCalendar = async () => {
    setCalendarOpen(true);
    setCalendarLoading(true);
    setCalendarError('');
    try {
      const { data: result } = await api.get(`/groups/${groupId}/savings-calendar`);
      const totals = Object.fromEntries(result.days.map(day => [day.date, Number(day.amount)]));
      setDailySavings(totals);
      if (result.days.length) {
        const [year, month] = result.days[0].date.split('-').map(Number);
        setCalendarMonth(new Date(Date.UTC(year, month - 1, 1)));
      } else {
        const now = new Date();
        setCalendarMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
      }
    } catch (e) {
      setCalendarError(errMsg(e));
    } finally {
      setCalendarLoading(false);
    }
  };

  if (loading) return <Loading />;
  const { me, group: stats, cycle, monthly, recent } = data || {};

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Text style={s.hello}>Hello, {user.name.split(' ')[0]}</Text>
      <Muted style={{ marginBottom: 14 }}>
        {group.name} · {role === 'admin' ? 'you are an admin' : 'member'}
      </Muted>
      <ErrorText>{error}</ErrorText>
      {data && (
        <>
          <Card
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>
                Savings cycle {cycle.number}
              </Text>
              <Muted>
                Started {shortDate(cycle.startedAt)}
                {cycle.status === 'closing'
                  ? ' · share-out in progress, money movements paused'
                  : ''}
              </Muted>
            </View>
            <Badge status={cycle.status} />
          </Card>

          <Card>
            <H2>Your account</H2>
            <View style={s.row}>
              <Stat label="Savings this cycle" value={money(me.savings)} tone={colors.primary} />
              <Stat
                label="Loan balance"
                value={money(me.loanOutstanding)}
                tone={me.loanOutstanding ? colors.danger : undefined}
              />
              <Stat label="Can borrow up to" value={money(me.maxLoan)} />
            </View>
          </Card>

          <Card>
            <H2>The whole group</H2>
            <View style={s.row}>
              <Stat label="Cash in the box" value={money(stats.pool)} tone={colors.primary} />
              <Stat label="Members" value={stats.members} />
              <Stat label="Loans out" value={stats.activeLoans} />
              {role === 'admin' && (
                <Stat
                  label="Waiting for approval"
                  value={stats.pendingLoans}
                  tone={colors.warning}
                />
              )}
            </View>
          </Card>

          <Card>
            <H2>Savings by week</H2>
            <Muted style={{ marginBottom: 12 }}>
              Open the calendar to see past saving days and weekly totals.
            </Muted>
            <Button
              title={calendarOpen ? 'Close savings calendar' : 'Open savings calendar'}
              variant="ghost"
              loading={calendarLoading}
              onPress={() => (calendarOpen ? setCalendarOpen(false) : openCalendar())}
            />
            {calendarOpen && (
              <View style={s.calendarContainer}>
                <H2>
                  {role === 'admin' ? 'Group savings calendar' : 'Your savings calendar'} · cycle{' '}
                  {cycle.number}
                </H2>
                <Muted style={s.calendarDescription}>
                  {role === 'admin'
                    ? 'This calendar includes group deposits for the current savings cycle.'
                    : 'This calendar includes your deposits for the current savings cycle.'}
                </Muted>
                <ErrorText>{calendarError}</ErrorText>
                {calendarError ? (
                  <Button
                    title="Retry loading calendar"
                    variant="ghost"
                    loading={calendarLoading}
                    onPress={openCalendar}
                  />
                ) : null}
                {dailySavings && (
                  <SavingsCalendar
                    month={calendarMonth}
                    dailySavings={dailySavings}
                    onMonthChange={setCalendarMonth}
                  />
                )}
              </View>
            )}
          </Card>

          <Card>
            <H2>Money in and out this cycle</H2>
            {monthly.length ? (
              <Chart monthly={monthly} />
            ) : (
              <Muted>Nothing yet. Make the first deposit from the Money tab.</Muted>
            )}
          </Card>

          <Card>
            <H2>Your recent activity</H2>
            {recent.length === 0 && <Muted>No transactions yet.</Muted>}
            {recent.map(t => (
              <View key={t.id} style={s.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.txTitle}>{typeLabel[t.type]}</Text>
                  <Muted>
                    {shortDate(t.created_at)} · {t.reference.slice(0, 8)}
                  </Muted>
                </View>
                <Text
                  style={{
                    fontWeight: '700',
                    color: isBookEntry(t.type)
                      ? colors.muted
                      : isInflow(t.type)
                        ? colors.inflow
                        : colors.outflow,
                  }}
                >
                  {isBookEntry(t.type) ? '' : isInflow(t.type) ? '+' : '-'}
                  {money(t.amount)}
                </Text>
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  hello: { fontSize: 26, fontWeight: '800', color: colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  stat: { minWidth: 140, flexGrow: 1 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 2 },
  calendarContainer: { marginTop: 16 },
  calendarDescription: { marginBottom: 12 },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  monthArrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: colors.bg,
  },
  monthArrowText: { color: colors.primary, fontSize: 18, fontWeight: '700' },
  disabledArrow: { opacity: 0.4 },
  disabledArrowText: { color: colors.muted },
  monthTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  calendarWeek: { flexDirection: 'row' },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    color: colors.muted,
    fontWeight: '600',
    paddingVertical: 6,
  },
  weekBlock: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6 },
  calendarDay: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    marginHorizontal: 1,
  },
  savedDay: { backgroundColor: '#E2F0E5' },
  outsideDay: { opacity: 0.45 },
  dayNumber: { color: colors.text, fontSize: 13, fontWeight: '600' },
  outsideDayText: { color: colors.muted },
  savingDot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  activeSavingDot: { backgroundColor: colors.success },
  weekTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  weekTotalLabel: { fontSize: 12 },
  weekTotalAmount: { color: colors.text, fontSize: 12, fontWeight: '700' },
  calendarHint: { fontSize: 12, marginTop: 10 },
  chart: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    height: 140,
  },
  chartCol: { alignItems: 'center' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 115 },
  bar: { width: 14, borderTopLeftRadius: 3, borderTopRightRadius: 3, minHeight: 2 },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  txTitle: { fontWeight: '600', color: colors.text },
});
