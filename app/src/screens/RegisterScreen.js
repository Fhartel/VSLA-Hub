import React, { useState } from 'react';
import { errMsg } from '../api';
import { useAuth } from '../AuthContext';
import { AuthLayout, Button, ErrorText, Input, LinkText } from '../components/ui';

const RegisterScreen = ({ navigation, route }) => {
  const { register } = useAuth();
  const mode = route.params?.mode === 'admin' ? 'admin' : 'member';
  const [form, setForm] = useState({ name: '', phone: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = key => value => setForm(f => ({ ...f, [key]: value }));

  const submit = async () => {
    setError('');
    if (form.password !== form.confirm) return setError('Passwords do not match');
    setLoading(true);
    try {
      await register(
        {
          name: form.name,
          phone: form.phone,
          email: form.email.trim(),
          password: form.password,
        },
        mode,
      );
    } catch (e) {
      setError(errMsg(e));
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle={
        mode === 'admin'
          ? 'After signing up, start a new group as its admin.'
          : 'After signing up, join a group with a code from its admin.'
      }
    >
      <ErrorText>{error}</ErrorText>
      <Input
        label="Full name"
        value={form.name}
        onChangeText={set('name')}
        maxLength={150}
        autoCapitalize="words"
      />
      <Input
        label="Mobile money number"
        value={form.phone}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
        placeholder="0771234567"
      />
      <Input
        label="Email"
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        maxLength={190}
      />
      <Input
        label="Password (8+ characters)"
        value={form.password}
        onChangeText={set('password')}
        secureTextEntry
      />
      <Input
        label="Confirm password"
        value={form.confirm}
        onChangeText={set('confirm')}
        secureTextEntry
      />
      <Button title="Create account" onPress={submit} loading={loading} />
      <LinkText onPress={() => navigation.goBack()}>I already have an account</LinkText>
    </AuthLayout>
  );
};

export default RegisterScreen;
