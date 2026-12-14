import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, errMsg } from '../api';
import { useAuth } from '../AuthContext';
import { useGroup } from '../GroupContext';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  H2,
  Input,
  Muted,
  Screen,
  Segmented,
  notify,
} from '../components/ui';
import { colors } from '../theme';

export default function GroupsScreen() {
  const { loginMode, setLoginMode, logout } = useAuth();
  const { groups, error: groupsError, selectGroup, reloadGroups } = useGroup();
  const [code, setCode] = useState('');
  const [form, setForm] = useState({ name: '', interest: '5', multiplier: '3' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const visibleGroups = loginMode ? groups.filter(group => group.role === loginMode) : [];

  const chooseMode = async mode => {
    setError('');
    try {
      await setLoginMode(mode);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const retryGroups = async () => {
    setError('');
    setBusy('retry');
    try {
      await reloadGroups();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const join = async () => {
    setError('');
    setBusy('join');
    try {
      const { data } = await api.post('/groups/join', { code });
      const updatedGroups = await reloadGroups();
      await selectGroup(data.group.id, updatedGroups);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const create = async () => {
    setError('');
    setBusy('create');
    try {
      const { data } = await api.post('/groups', {
        name: form.name,
        interestPercent: Number(form.interest),
        loanMultiplier: Number(form.multiplier),
      });
      const updatedGroups = await reloadGroups();
      notify('Group created', `Share this code so members can join: ${data.group.joinCode}`);
      await selectGroup(data.group.id, updatedGroups);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <Screen>
      <Text style={{ fontSize: 26, fontWeight: '800', color: colors.text, marginBottom: 4 }}>
        {loginMode === 'admin'
          ? 'Admin groups'
          : loginMode === 'member'
            ? 'Member groups'
            : 'Choose login type'}
      </Text>
      <Muted style={{ marginBottom: 14 }}>
        {loginMode === 'admin'
          ? 'Choose an admin group or start a new one.'
          : loginMode === 'member'
            ? 'Choose a member group or join one with a code.'
            : 'Select admin or member access to continue.'}
      </Muted>
      <ErrorText>{groupsError || error}</ErrorText>
      {groupsError ? (
        <Button
          title="Retry loading groups"
          variant="ghost"
          onPress={retryGroups}
          loading={busy === 'retry'}
        />
      ) : null}

      {!loginMode ? (
        <Card>
          <H2>Sign in as</H2>
          <Segmented
            value={loginMode}
            onChange={chooseMode}
            options={[
              { value: 'member', label: 'Member' },
              { value: 'admin', label: 'Admin' },
            ]}
          />
        </Card>
      ) : null}

      {visibleGroups.length === 0 && loginMode && !groupsError ? (
        <Muted style={{ marginBottom: 12 }}>
          No {loginMode} groups yet.{' '}
          {loginMode === 'admin' ? 'Start a group.' : 'Join one with a code.'}
        </Muted>
      ) : null}

      {visibleGroups.map(g => (
        <Pressable key={g.id} onPress={() => selectGroup(g.id)}>
          <Card
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{g.name}</Text>
              <Muted>
                {g.members} members · cycle {g.cycle}
              </Muted>
            </View>
            <Badge status={g.role === 'admin' ? 'active' : 'settled'} />
            <Text style={{ marginLeft: 8, color: colors.muted }}>{g.role}</Text>
          </Card>
        </Pressable>
      ))}

      {loginMode === 'member' && (
        <Card>
          <H2>Join a group</H2>
          <Input
            label="Join code from your group admin"
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            placeholder="e.g. K7M2QX"
          />
          <Button title="Join" onPress={join} loading={busy === 'join'} />
        </Card>
      )}

      {loginMode === 'admin' && (
        <Card>
          <H2>Start a new group</H2>
          <Input
            label="Group name"
            value={form.name}
            onChangeText={v => setForm(f => ({ ...f, name: v }))}
            maxLength={60}
            autoCapitalize="words"
            placeholder="e.g. Pader Women Farmers"
          />
          <Input
            label="Interest per month (0–20%)"
            value={form.interest}
            onChangeText={v => setForm(f => ({ ...f, interest: v }))}
            keyboardType="decimal-pad"
            maxLength={5}
          />
          <Input
            label="Loan limit (1–10 times a member's savings)"
            value={form.multiplier}
            onChangeText={v => setForm(f => ({ ...f, multiplier: v }))}
            keyboardType="decimal-pad"
            maxLength={5}
          />
          <Muted style={{ marginBottom: 12 }}>
            You become the group admin. These rules apply to everyone in the group.
          </Muted>
          <Button title="Create group" onPress={create} loading={busy === 'create'} />
        </Card>
      )}

      <Button title="Log out" variant="ghost" onPress={logout} />
    </Screen>
  );
}
