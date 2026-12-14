import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errMsg } from '../api';
import { useAuth } from '../AuthContext';
import { useGroup } from '../GroupContext';
import { paymentOutcome, waitForPayment } from '../payments';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  H2,
  Input,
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

export default function LoansScreen() {
  const { user } = useAuth();
  const { groupId, role } = useGroup();
  const loader = useCallback(
    () => api.get(`/groups/${groupId}/loans`).then(r => r.data),
    [groupId],
  );
  const { data, error, loading, refreshing, onRefresh, reload } = useFocusLoad(loader);
  const [form, setForm] = useState({ amount: '', months: '3', purpose: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [repayId, setRepayId] = useState(null);
  const [repayAmount, setRepayAmount] = useState('');

  if (loading) return <Loading />;
  const { loans = [], eligibility } = data || {};
  const amountNumber = Number(form.amount.replace(/,/g, '')) || 0;
  const interestPreview = Math.round(
    amountNumber * eligibility.monthlyRate * (Number(form.months) || 0),
  );

  // Runs an action that starts a mobile money payment, then waits for the outcome
  const withPayment = async (start, doneText) => {
    setBusy(true);
    try {
      const { data: res } = await start();
      const payment = await waitForPayment(groupId, res.payment, {
        onWaiting: () => setNote('Waiting for mobile money to confirm…'),
      });
      const { title, message } = paymentOutcome(payment, doneText);
      notify(title, message);
    } catch (e) {
      notify('Something went wrong', errMsg(e));
    } finally {
      setBusy(false);
      setNote('');
      await reload();
    }
  };

  const requestLoan = async () => {
    setFormError('');
    setBusy(true);
    try {
      await api.post(`/groups/${groupId}/loans`, {
        amount: amountNumber,
        months: Number(form.months),
        purpose: form.purpose,
      });
      setForm({ amount: '', months: '3', purpose: '' });
      notify('Request sent', 'The admins will review it. You will see the status here.');
      await reload();
    } catch (e) {
      setFormError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const approve = async loan => {
    const ok = await confirmAction(
      'Approve loan',
      `Send ${money(loan.amount)} to ${loan.member_name}'s mobile money account?`,
    );
    if (ok)
      withPayment(
        () => api.post(`/groups/${groupId}/loans/${loan.id}/approve`),
        `${money(loan.amount)} was sent to ${loan.member_name}.`,
      );
  };
  const reject = async loan => {
    if (!(await confirmAction('Reject loan', `Reject ${loan.member_name}'s request?`))) return;
    try {
      await api.post(`/groups/${groupId}/loans/${loan.id}/reject`);
      await reload();
    } catch (e) {
      notify('Something went wrong', errMsg(e));
    }
  };
  const repay = loan =>
    withPayment(
      () =>
        api.post(`/groups/${groupId}/loans/${loan.id}/repay`, {
          amount: Number(repayAmount.replace(/,/g, '')),
        }),
      'Thank you. Your balance has been updated.',
    ).then(() => {
      setRepayId(null);
      setRepayAmount('');
    });

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <ErrorText>{error}</ErrorText>
      {note ? <Muted style={{ marginBottom: 10 }}>{note}</Muted> : null}

      <Card>
        <H2>Request a loan</H2>
        <Muted style={{ marginBottom: 12 }}>
          You can borrow up to {money(eligibility.maxLoan)}. Interest is{' '}
          {(eligibility.monthlyRate * 100).toFixed(1)}% each month.
        </Muted>
        <ErrorText>{formError}</ErrorText>
        <Input
          label="Amount (UGX, 500–10,000,000)"
          value={form.amount}
          onChangeText={v => setForm(f => ({ ...f, amount: v }))}
          keyboardType="number-pad"
        />
        <Input
          label="Months to repay (1 to 12)"
          value={form.months}
          onChangeText={v => setForm(f => ({ ...f, months: v }))}
          keyboardType="number-pad"
        />
        <Input
          label="What is it for?"
          value={form.purpose}
          onChangeText={v => setForm(f => ({ ...f, purpose: v }))}
          maxLength={255}
          autoCapitalize="sentences"
          placeholder="Seeds, school fees, stock..."
        />
        {interestPreview > 0 && (
          <Muted style={{ marginBottom: 12 }}>
            You would repay {money(amountNumber + interestPreview)} in total.
          </Muted>
        )}
        <Button title="Send request" onPress={requestLoan} loading={busy} />
      </Card>

      <H2>{role === 'admin' ? 'All loans in this group' : 'Your loans'}</H2>
      {loans.length === 0 && <Muted>No loans yet.</Muted>}
      {loans.map(loan => (
        <Card key={loan.id}>
          <View style={s.head}>
            <Text style={s.amount}>{money(loan.amount)}</Text>
            <Badge status={loan.status} />
          </View>
          {role === 'admin' && <Text style={s.who}>{loan.member_name}</Text>}
          <Muted>
            {loan.purpose} · {loan.months} months · requested {shortDate(loan.created_at)}
          </Muted>
          <Muted>
            Total due {money(loan.total_due)} · repaid {money(loan.repaid)}
            {loan.due_date ? ` · due ${loan.due_date}` : ''}
          </Muted>
          {loan.status === 'disbursing' && (
            <Muted>Waiting for mobile money to confirm the payout.</Muted>
          )}

          {role === 'admin' &&
            loan.status === 'pending' &&
            (loan.user_id === user.id ? (
              <Muted style={{ marginTop: 10 }}>Another admin must approve your own loan.</Muted>
            ) : (
              <View style={s.actions}>
                <Button
                  title="Approve and pay out"
                  onPress={() => approve(loan)}
                  disabled={busy}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Reject"
                  variant="ghost"
                  onPress={() => reject(loan)}
                  disabled={busy}
                  style={{ flex: 1 }}
                />
              </View>
            ))}

          {loan.user_id === user.id && loan.status === 'active' && (
            <View style={{ marginTop: 12 }}>
              {repayId === loan.id ? (
                <>
                  <Input
                    label={`Repayment (you owe ${money(loan.total_due - loan.repaid)})`}
                    value={repayAmount}
                    onChangeText={setRepayAmount}
                    keyboardType="number-pad"
                  />
                  <View style={s.actions}>
                    <Button
                      title="Pay now"
                      onPress={() => repay(loan)}
                      loading={busy}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Cancel"
                      variant="ghost"
                      onPress={() => setRepayId(null)}
                      style={{ flex: 1 }}
                    />
                  </View>
                </>
              ) : (
                <Button title="Repay" variant="ghost" onPress={() => setRepayId(loan.id)} />
              )}
            </View>
          )}
        </Card>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  amount: { fontSize: 20, fontWeight: '800', color: colors.text },
  who: { fontWeight: '600', color: colors.text, marginVertical: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
});
