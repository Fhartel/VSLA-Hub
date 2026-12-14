import React, { useState } from 'react';
import { api, errMsg } from '../api';
import { AuthLayout, Button, ErrorText, Input, LinkText, notify } from '../components/ui';

const ResetPasswordScreen = ({ navigation, route }) => {
  const [email, setEmail] = useState(route.params?.email || '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', {
        email: email.trim(),
        code,
        newPassword,
      });
      notify('Password updated', data.message);
      navigation.navigate('Login');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Enter the code we sent you. It expires in 15 minutes."
    >
      <ErrorText>{error}</ErrorText>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        maxLength={190}
      />
      <Input
        label="6-digit code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
      />
      <Input
        label="New password (8+ characters)"
        value={newPassword}
        onChangeText={setNewPassword}
        secureTextEntry
      />
      <Button title="Save new password" onPress={submit} loading={loading} />
      <LinkText onPress={() => navigation.navigate('Login')}>Back to log in</LinkText>
    </AuthLayout>
  );
};

export default ResetPasswordScreen;
