import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { api, errMsg } from '../api';
import { useAuth } from '../AuthContext';
import { useGroup } from '../GroupContext';
import { paymentOutcome, waitForPayment } from '../payments';
import {
  Button,
  Card,
  ErrorText,
  H2,
  Input,
  Muted,
  Screen,
  Segmented,
  confirmAction,
  money,
  notify,
} from '../components/ui';
import { colors } from '../theme';

export default function MoneyScreen({ navigation }) {
  const { user } = useAuth();
  const { groupId } = useGroup();
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState(user.phone.replace(/^256/, '0'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState('');

  const depositProviders = providers.filter(p => p.supportsDeposit);

  useEffect(() => {
    let active = true;
    api
      .get(`/groups/${groupId}/money/providers`)
      .then(({ data }) => {
        if (!active) return;
        setProviders(data.providers);
        setProvider(current =>
          data.providers.some(p => p.id === current) ? current : data.providers[0]?.id || '',
        );
      })
      .catch(e => {
        if (active) setError(errMsg(e));
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  useEffect(() => {
    if (!depositProviders.some(p => p.id === provider)) {
      setProvider(depositProviders[0]?.id || '');
    }
  }, [provider, depositProviders]);

  const submit = async () => {
    setError('');
    if (!provider || !depositProviders.some(p => p.id === provider)) {
      setError('No deposit provider is configured. Ask the group admin to configure mobile money.');
      return;
    }
    const value = Number(amount.replace(/,/g, ''));
    if (!value) return setError('Enter an amount');
    const selectedProvider = providers.find(p => p.id === provider);
    const ok = await confirmAction(
      'Confirm deposit',
      `Collect ${money(value)} from ${phone} into the shared ${selectedProvider?.name || 'mobile money'} merchant account?`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/groups/${groupId}/money/deposit`, {
        amount: value,
        phone,
        provider,
      });
      const payment = await waitForPayment(groupId, data.payment, {
        onWaiting: () => setWaiting(true),
      });
      const { title, message } = paymentOutcome(
        payment,
        `${money(value)} was added to your savings.`,
      );
      notify(title, message);
      if (payment.status === 'successful') setAmount('');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  };

  return (
    <Screen>
      {depositProviders.length > 1 ? (
        <Segmented
          value={provider}
          onChange={setProvider}
          options={depositProviders.map(p => ({ value: p.id, label: p.name }))}
        />
      ) : depositProviders.length === 1 ? (
        <Muted style={{ marginBottom: 12 }}>Provider: {depositProviders[0].name}</Muted>
      ) : null}
      <Card>
        <H2>Add to your savings</H2>
        <Muted style={{ marginBottom: 14 }}>
          Money is collected into the provider's shared merchant account. Once confirmed, it is
          recorded as your savings in this group.
        </Muted>
        <ErrorText>{error}</ErrorText>
        <Input
          label="Amount (UGX, 500–10,000,000)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          placeholder="e.g. 20000"
          editable={!busy}
        />
        <Input
          label="Mobile money number"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          editable={!busy}
        />
        {waiting && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <ActivityIndicator color={colors.primary} />
            <Muted style={{ flex: 1 }}>Check your phone and approve the payment…</Muted>
          </View>
        )}
        <Button title="Deposit" onPress={submit} loading={busy} />
      </Card>
      <Card>
        <H2>Need money from the group?</H2>
        <Muted style={{ marginBottom: 12 }}>
          Direct savings withdrawals are disabled. Request a loan and a group admin must approve and
          disburse it.
        </Muted>
        <Button
          title="Request a loan"
          variant="ghost"
          onPress={() => navigation.navigate('Loans')}
        />
      </Card>
    </Screen>
  );
}
