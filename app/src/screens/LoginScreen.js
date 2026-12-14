import React, { useState } from 'react';
import { errMsg } from '../api';
import { useAuth } from '../AuthContext';
import { AuthLayout, Button, ErrorText, Input, LinkText, Segmented } from '../components/ui';

const LoginScreen = ({ navigation }) => {
  const { login, loginMode } = useAuth();
  const [selectedMode, setSelectedMode] = useState(loginMode || 'member');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password, selectedMode);
    } catch (e) {
      setError(errMsg(e));
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={selectedMode === 'admin' ? 'Admin log in' : 'Member log in'}
      subtitle={
        selectedMode === 'admin'
          ? 'Sign in to your admin groups.'
          : 'Sign in to your member groups.'
      }
    >
      <Segmented
        value={selectedMode}
        onChange={setSelectedMode}
        options={[
          { value: 'member', label: 'Member login' },
          { value: 'admin', label: 'Admin login' },
        ]}
      />
      <ErrorText>{error}</ErrorText>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        placeholder="you@example.com"
      />
      <Input
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="Your password"
        onSubmitEditing={submit}
      />
      <Button title="Log in" onPress={submit} loading={loading} />
      <LinkText onPress={() => navigation.navigate('Forgot')}>Forgot your password?</LinkText>
      <LinkText onPress={() => navigation.navigate('Register', { mode: selectedMode })}>
        Create an account
      </LinkText>
    </AuthLayout>
  );
};

export default LoginScreen;
