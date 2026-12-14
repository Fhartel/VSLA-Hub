import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errMsg } from '../api';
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
  confirmAction,
  money,
  notify,
  shortDate,
} from '../components/ui';
import { useFocusLoad } from '../hooks';
import { colors } from '../theme';
import { isBookEntry, isInflow } from './DashboardScreen';

const labels = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  loan_disbursement: 'Loan paid out',
  loan_repayment: 'Loan repayment',
  shareout: 'Share-out payout',
  loan_settlement: 'Loan settled at share-out',
};

const TableRow = ({ cells, bold, tone }) => (
  <View style={[s.tableRow, bold && s.totalRow]}>
    {cells.map((cell, index) => (
      <Text
        key={index}
        style={[
          index === 0 ? s.tableName : s.tableCell,
          bold && s.boldText,
          tone?.[index] && { color: tone[index] },
        ]}
        numberOfLines={1}
      >
        {cell}
      </Text>
    ))}
  </View>
);

const Stat = ({ label, value }) => (
  <View style={s.stat}>
    <Muted>{label}</Muted>
    <Text style={s.statValue}>{value}</Text>
  </View>
);

export default function LedgerScreen() {
  const { groupId, role } = useGroup();
  const isAdmin = role === 'admin';
  const loader = useCallback(async () => {
    const [ledger, deposits, shareout, members] = await Promise.all([
      api.get(`/groups/${groupId}/ledger`),
      api.get(`/groups/${groupId}/money/deposits`),
      api.get(`/groups/${groupId}/shareout`),
      api.get(`/groups/${groupId}/members`),
    ]);
    return {
      ...ledger.data,
      deposits: deposits.data.deposits,
      shareout: shareout.data,
      members: members.data.members,
    };
  }, [groupId]);
  const { data, error, loading, refreshing, onRefresh, reload } = useFocusLoad(loader);
  const entries = data?.entries;
  const closing = data?.shareout?.mode === 'closing';
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!closing) return undefined;
    const timer = setInterval(reload, 6000);
    return () => clearInterval(timer);
  }, [closing, reload]);

  const verify = async () => {
    try {
      const { data } = await api.get(`/groups/${groupId}/ledger/verify`);
      notify(
        data.valid ? 'Ledger is intact' : 'Ledger was tampered with',
        data.valid
          ? `All ${data.checked} entries match their cryptographic fingerprints. Nothing was edited or removed.`
          : `Entry #${data.brokenAtId} does not match. Tell the group admin.`,
      );
    } catch {
      notify('Could not check', 'Try again in a moment.');
    }
  };

  const act = async (path, errorTitle) => {
    setBusy(true);
    try {
      await api.post(`/groups/${groupId}/shareout${path}`);
      await reload();
    } catch (e) {
      notify(errorTitle, errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const startShareOut = async () => {
    const confirmed = await confirmAction(
      'Start the share-out?',
      'Deposits, withdrawals and loans pause for everyone. The amounts below are frozen, then each member is paid by mobile money.',
    );
    if (confirmed) await act('/start', 'Cannot start the share-out');
  };

  const markPaidInCash = async payout => {
    const confirmed = await confirmAction(
      'Paid in cash?',
      `Record that you handed ${money(payout.net)} in cash to ${payout.name}?`,
    );
    if (confirmed) await act(`/payouts/${payout.id}/paid-in-cash`, 'Could not record it');
  };

  if (loading) return <Loading />;
  const { plan, payouts = [], history = [] } = data?.shareout || {};

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Card>
        <H2>Group ledger</H2>
        <Muted style={{ marginBottom: 12 }}>
          Admins can see all member transactions. Members see their own transactions and group
          totals. Each entry is chained to the one before it.
        </Muted>
        <Button title="Check the ledger is untouched" variant="ghost" onPress={verify} />
      </Card>
      <ErrorText>{error}</ErrorText>
      {data?.shareout?.mode === 'preview' && (
        <>
          <Card>
            <H2>Share-out preview · cycle {data.shareout.cycle.number}</H2>
            <Muted style={{ marginBottom: 12 }}>
              Everyone gets their savings back plus a share of the interest the group earned, in
              proportion to what they saved. A loan still owed is taken from the payout. What you
              see is what would be paid if the share-out started now.
            </Muted>
            <View style={s.stats}>
              <Stat label="Total savings" value={money(plan.totals.savings)} />
              <Stat label="Interest earned" value={money(plan.totals.interest)} />
              <Stat label="Return on savings" value={`${plan.totals.returnPercent.toFixed(1)}%`} />
              <Stat label="Cash to pay out" value={money(plan.totals.cash)} />
            </View>
          </Card>
          <Card>
            <H2>Share-out amounts</H2>
            <TableRow bold cells={['Member', 'Saved', 'Interest', 'Loan', 'Payout']} />
            {plan.rows.map(member => (
              <TableRow
                key={member.userId}
                cells={[
                  member.name,
                  money(member.savings),
                  `+${member.interestShare.toLocaleString()}`,
                  member.deduction ? `-${member.deduction.toLocaleString()}` : '-',
                  money(member.net),
                ]}
                tone={{
                  3: member.deduction ? colors.danger : undefined,
                  4: colors.primary,
                }}
              />
            ))}
            <TableRow
              bold
              cells={[
                'Total',
                money(plan.totals.savings),
                `+${plan.totals.interest.toLocaleString()}`,
                `-${plan.totals.deductions.toLocaleString()}`,
                money(plan.totals.paidOut),
              ]}
            />
            {plan.totals.writtenOff > 0 && (
              <Muted style={{ marginTop: 10, color: colors.danger }}>
                {money(plan.totals.writtenOff)} of unpaid loans cannot be covered by the borrowers'
                payouts. That loss is shared by the other members.
              </Muted>
            )}
          </Card>
          {isAdmin ? (
            <Button title="Start the share-out" onPress={startShareOut} loading={busy} />
          ) : (
            <Muted>Only a group admin can start the share-out.</Muted>
          )}
        </>
      )}
      {closing && (
        <>
          <Card>
            <H2>Share-out in progress · cycle {data.shareout.cycle.number}</H2>
            <Muted>
              Money movements are paused. Each member is paid to their mobile money number. When
              everyone is paid, the next cycle opens automatically.
            </Muted>
          </Card>
          {payouts.map(payout => (
            <Card key={payout.id}>
              <View style={s.head}>
                <Text style={s.memberName}>{payout.name}</Text>
                <Badge status={payout.status} />
              </View>
              <Muted>
                Saved {money(payout.savings)} + interest {money(payout.interest_share)}
                {payout.deduction ? ` - loan ${money(payout.deduction)}` : ''}
              </Muted>
              <Text style={s.payout}>{money(payout.net)}</Text>
              {payout.status === 'failed' && payout.reason ? (
                <Muted style={{ color: colors.danger }}>{payout.reason}</Muted>
              ) : null}
              {payout.status === 'pending' && payout.payment_status === 'pending' && (
                <Muted>Waiting for mobile money to confirm…</Muted>
              )}
              {isAdmin &&
                (payout.status === 'failed' ||
                  (payout.status === 'pending' && payout.payment_status !== 'pending')) &&
                payout.net > 0 && (
                  <Button
                    title="Paid in cash"
                    variant="ghost"
                    onPress={() => markPaidInCash(payout)}
                    disabled={busy}
                    style={{ marginTop: 10 }}
                  />
                )}
            </Card>
          ))}
          {isAdmin && (
            <Button
              title="Pay members now"
              onPress={() => act('/process', 'Could not send payouts')}
              loading={busy}
            />
          )}
        </>
      )}
      {data?.members && (
        <Card>
          <H2>
            Member savings
            {data.shareout?.cycle?.number ? ` · cycle ${data.shareout.cycle.number}` : ''}
          </H2>
          <Muted style={{ marginBottom: 8 }}>
            Every group member is listed, including those with no savings recorded.
          </Muted>
          {data.members.map(member => (
            <View key={member.id} style={s.memberRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.memberName}>{member.name}</Text>
                {member.savings === 0 ? (
                  <Muted style={s.noSavings}>No savings recorded</Muted>
                ) : null}
              </View>
              <Text style={s.memberSavings}>{money(member.savings)}</Text>
            </View>
          ))}
        </Card>
      )}
      {data?.groupTotals ? (
        <Card>
          <H2>Group totals</H2>
          <Muted>Deposits: {money(data.groupTotals.deposits)}</Muted>
          <Muted>Withdrawals: {money(data.groupTotals.withdrawals)}</Muted>
          <Muted>Loan repayments: {money(data.groupTotals.repayments)}</Muted>
        </Card>
      ) : null}
      <H2>Mobile money deposits</H2>
      {(data?.deposits || []).length === 0 && <Muted>No deposits yet.</Muted>}
      {(data?.deposits || []).map(deposit => (
        <Card key={`deposit-${deposit.id}`}>
          <View style={s.head}>
            <Text style={s.title}>
              {deposit.member_name} · cycle {deposit.cycle}
            </Text>
            <Badge status={deposit.status} />
          </View>
          <Text style={s.amount}>{money(deposit.amount)}</Text>
          <Muted>{new Date(deposit.created_at).toLocaleString('en-GB')}</Muted>
          <Muted>
            {deposit.provider === 'mtn'
              ? 'MTN MoMo'
              : deposit.provider === 'airtel'
                ? 'Airtel Money'
                : 'Demo mobile money'}
            {' · from '}
            {deposit.paid_from_phone}
          </Muted>
          {role === 'admin' ? <Muted>Member number: {deposit.member_phone}</Muted> : null}
          <Text selectable style={s.reference}>
            Provider reference: {deposit.reference}
          </Text>
          {deposit.reason ? <Muted style={{ color: colors.danger }}>{deposit.reason}</Muted> : null}
          {deposit.settled_at ? (
            <Muted>Confirmed {new Date(deposit.settled_at).toLocaleString('en-GB')}</Muted>
          ) : null}
        </Card>
      ))}
      {(entries || []).map(e => (
        <View key={e.id} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>
              {labels[e.type]} · {e.member_name}
            </Text>
            <Muted>
              {shortDate(e.created_at)} · {e.method === 'mobile_money' ? 'Mobile money' : e.method}{' '}
              · {e.reference.slice(0, 8)}
            </Muted>
            {e.note ? <Muted style={{ fontSize: 12 }}>{e.note}</Muted> : null}
            <Muted style={{ fontSize: 11 }}>fingerprint {e.hash.slice(0, 12)}</Muted>
          </View>
          <Text
            style={{
              fontWeight: '700',
              color: isBookEntry(e.type)
                ? colors.muted
                : isInflow(e.type)
                  ? colors.inflow
                  : colors.outflow,
            }}
          >
            {isBookEntry(e.type) ? '' : isInflow(e.type) ? '+' : '-'}
            {money(e.amount)}
          </Text>
        </View>
      ))}
      {entries?.length === 0 && <Muted>No transactions yet.</Muted>}
      {history.length > 0 && (
        <>
          <View style={{ height: 14 }} />
          <H2>Past share-outs</H2>
          {history.map(cycle => (
            <Card key={cycle.number}>
              <View style={s.head}>
                <Text style={s.memberName}>Cycle {cycle.number}</Text>
                <Muted>{cycle.closed_at ? shortDate(cycle.closed_at) : ''}</Muted>
              </View>
              <Muted>
                Saved {money(cycle.savings)} · interest shared {money(cycle.interest)}
              </Muted>
              <Text style={s.payout}>Paid out {money(cycle.paidOut)}</Text>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  stat: { minWidth: 130, flexGrow: 1 },
  statValue: { fontSize: 19, fontWeight: '800', color: colors.text, marginTop: 2 },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totalRow: { borderTopWidth: 2 },
  tableName: { flex: 1.3, color: colors.text, fontWeight: '600', fontSize: 13 },
  tableCell: { flex: 1, color: colors.text, fontSize: 12, textAlign: 'right' },
  boldText: { fontWeight: '800' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  memberName: { fontSize: 15, fontWeight: '700', color: colors.text },
  noSavings: { fontSize: 12 },
  memberSavings: { fontSize: 15, fontWeight: '700', color: colors.primary },
  amount: { fontSize: 18, fontWeight: '800', color: colors.primary, marginTop: 4 },
  reference: { color: colors.muted, fontSize: 11, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    padding: 14,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontWeight: '600', color: colors.text },
  payout: { fontSize: 20, fontWeight: '800', color: colors.primary, marginTop: 4 },
});
