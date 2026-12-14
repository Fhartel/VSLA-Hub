import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
  money,
  notify,
  shortDate,
} from '../components/ui';
import { useFocusLoad } from '../hooks';
import { colors } from '../theme';

export default function AccountScreen() {
  const { user, logout } = useAuth();
  const { group, groupId, role, selectGroup } = useGroup();
  const loader = useCallback(async () => {
    const [feedback, members, info] = await Promise.all([
      api.get(`/groups/${groupId}/feedback`),
      api.get(`/groups/${groupId}/members`),
      api.get(`/groups/${groupId}`),
    ]);
    return {
      feedback: feedback.data.feedback,
      members: members.data.members,
      info: info.data.group,
    };
  }, [groupId]);
  const { data, error: loadError, reload, refreshing, onRefresh } = useFocusLoad(loader);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const send = async () => {
    setError('');
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    setLoading(true);
    try {
      const { data: res } = await api.post(`/groups/${groupId}/feedback`, {
        subject: cleanSubject,
        message: cleanMessage,
        rating: rating || null,
      });
      notify('Sent', res.message);
      setSubject('');
      setMessage('');
      setRating(0);
      await reload();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  const makeAdmin = async member => {
    try {
      await api.post(`/groups/${groupId}/members/${member.id}/role`, { role: 'admin' });
      reload();
    } catch (e) {
      notify('Could not change role', errMsg(e));
    }
  };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Card>
        <H2>Your profile</H2>
        <Text style={{ fontWeight: '700', fontSize: 18, color: colors.text }}>{user.name}</Text>
        <Muted>{user.email}</Muted>
        <Muted>Mobile money: {user.phone}</Muted>
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            title="Switch group"
            variant="ghost"
            onPress={() => selectGroup(null)}
            style={{ flex: 1 }}
          />
          <Button title="Log out" variant="ghost" onPress={logout} style={{ flex: 1 }} />
        </View>
      </Card>

      <Card>
        <H2>{group.name}</H2>
        <Muted>
          {(group.members ?? data?.members?.length) || ''} members ·{' '}
          {data
            ? `${(data.info.interestRate * 100).toFixed(1)}% monthly interest · loans up to ${data.info.loanMultiplier}x savings`
            : ''}
        </Muted>
        {data?.info.joinCode ? (
          <View
            style={{ marginTop: 12, padding: 12, backgroundColor: colors.bg, borderRadius: 10 }}
          >
            <Muted>Join code to share with new members</Muted>
            <Text
              selectable
              style={{ fontSize: 26, fontWeight: '800', letterSpacing: 4, color: colors.primary }}
            >
              {data.info.joinCode}
            </Text>
          </View>
        ) : null}
      </Card>

      <ErrorText>{loadError}</ErrorText>

      <Card>
        <H2>Members</H2>
        {(data?.members || []).map(m => (
          <View
            key={m.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 8,
              borderTopWidth: 1,
              borderTopColor: colors.border,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{m.name}</Text>
              <Muted>
                Saved {money(m.savings)}
                {m.loanOutstanding ? ` · owes ${money(m.loanOutstanding)}` : ''}
              </Muted>
            </View>
            {m.role === 'admin' ? (
              <Badge status="active" />
            ) : (
              role === 'admin' && (
                <Button
                  title="Make admin"
                  variant="ghost"
                  onPress={() => makeAdmin(m)}
                  style={{ paddingVertical: 6, paddingHorizontal: 10 }}
                />
              )
            )}
          </View>
        ))}
      </Card>

      <Card>
        <H2>Send feedback</H2>
        <Muted style={{ marginBottom: 12 }}>
          Tell the group admins what is working and what is not.
        </Muted>
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          {[1, 2, 3, 4, 5].map(n => (
            <Pressable key={n} onPress={() => setRating(n)} hitSlop={6}>
              <Ionicons
                name={n <= rating ? 'star' : 'star-outline'}
                size={28}
                color={colors.accent}
              />
            </Pressable>
          ))}
        </View>
        <Input
          label="Subject (required)"
          value={subject}
          onChangeText={value => {
            setSubject(value);
            setError('');
          }}
          maxLength={150}
          autoCapitalize="sentences"
          placeholder="What is your feedback about?"
        />
        <Input
          label="Message (required, at least 5 characters)"
          value={message}
          onChangeText={value => {
            setMessage(value);
            setError('');
          }}
          multiline
          numberOfLines={4}
          autoCapitalize="sentences"
          placeholder="Write your feedback here"
          style={{ minHeight: 90, textAlignVertical: 'top' }}
        />
        <ErrorText>{error}</ErrorText>
        <Button title="Send feedback" onPress={send} loading={loading} />
      </Card>

      <H2>{role === 'admin' ? 'Feedback from members' : 'Your feedback'}</H2>
      {(data?.feedback || []).length === 0 && <Muted>Nothing yet.</Muted>}
      {(data?.feedback || []).map(f => (
        <Card key={f.id}>
          <Text style={{ fontWeight: '700', color: colors.text }}>{f.subject}</Text>
          <Muted>
            {role === 'admin' ? `${f.member_name} · ` : ''}
            {shortDate(f.created_at)}
            {f.rating ? ` · ${f.rating}/5` : ''}
          </Muted>
          <Text style={{ marginTop: 6, color: colors.text }}>{f.message}</Text>
        </Card>
      ))}
    </Screen>
  );
}
