import React, { useState } from 'react';
import { api, errMsg } from '../api';
import { AuthLayout, Button, ErrorText, Input, LinkText, notify } from '../components/ui';

const ForgotPasswordScreen = ({ navigation }) => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
      // devCode only exists in development. In production the code arrives by email or SMS.
      notify(
        'Check your inbox',
        data.devCode ? `${data.message}\n\nDev code: ${data.devCode}` : data.message,
      );
      navigation.navigate('Reset', { email: email.trim() });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your email and we will send you a 6-digit code."
    >
      <ErrorText>{error}</ErrorText>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        maxLength={190}
      />
      <Button title="Send reset code" onPress={submit} loading={loading} />
      <LinkText onPress={() => navigation.goBack()}>Back to log in</LinkText>
    </AuthLayout>
  );
};

export default ForgotPasswordScreen;
