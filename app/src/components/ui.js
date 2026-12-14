import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius } from '../theme';

// Alert.alert does nothing on web, so use the browser dialogs there
export const notify = (title, message) =>
  Platform.OS === 'web' ? window.alert(`${title}\n\n${message}`) : Alert.alert(title, message);

export const confirmAction = (title, message) =>
  Platform.OS === 'web'
    ? Promise.resolve(window.confirm(`${title}\n\n${message}`))
    : new Promise(resolve =>
        Alert.alert(title, message, [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Confirm', onPress: () => resolve(true) },
        ]),
      );

export const money = n => `UGX ${Number(n || 0).toLocaleString('en-US')}`;
export const shortDate = iso =>
  new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export const Screen = ({ children, onRefresh, refreshing = false }) => (
  <ScrollView
    style={{ flex: 1, backgroundColor: colors.bg }}
    contentContainerStyle={s.screenContent}
    keyboardShouldPersistTaps="handled"
    refreshControl={
      onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined
    }
  >
    <View style={s.container}>{children}</View>
  </ScrollView>
);

export const AuthLayout = ({ title, subtitle, children }) => (
  <ScrollView
    style={{ flex: 1, backgroundColor: colors.primary }}
    contentContainerStyle={s.authContent}
    keyboardShouldPersistTaps="handled"
  >
    <View style={s.authBox}>
      <Text style={s.brand}>VSLA Hub</Text>
      <Text style={s.brandSub}>Village savings and loans, in the open</Text>
      <View style={s.authCard}>
        <Text style={s.h1}>{title}</Text>
        {subtitle ? <Text style={[s.muted, { marginBottom: 12 }]}>{subtitle}</Text> : null}
        {children}
      </View>
    </View>
  </ScrollView>
);

export const Card = ({ children, style }) => <View style={[s.card, style]}>{children}</View>;

export const H2 = ({ children }) => <Text style={s.h2}>{children}</Text>;
export const Muted = ({ children, style }) => <Text style={[s.muted, style]}>{children}</Text>;

export const Button = ({ title, onPress, loading, disabled, variant = 'primary', style }) => {
  const bg =
    variant === 'primary' ? colors.primary : variant === 'danger' ? colors.danger : 'transparent';
  const color = variant === 'ghost' ? colors.primary : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        {
          backgroundColor: bg,
          borderWidth: variant === 'ghost' ? 1 : 0,
          borderColor: colors.primary,
          opacity: disabled || pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[s.btnText, { color }]}>{title}</Text>
      )}
    </Pressable>
  );
};

export const Input = ({ label, error, ...props }) => (
  <View style={{ marginBottom: 12 }}>
    {label ? <Text style={s.label}>{label}</Text> : null}
    <TextInput
      placeholderTextColor="#9AA79E"
      style={[s.input, error ? { borderColor: colors.danger } : null]}
      autoCapitalize="none"
      {...props}
    />
    {error ? <Text style={s.error}>{error}</Text> : null}
  </View>
);

export const TextLink = ({ children, onPress }) => (
  <Pressable onPress={onPress} style={{ paddingVertical: 8 }}>
    <Text style={{ color: colors.primary, fontWeight: '600', textAlign: 'center' }}>
      {children}
    </Text>
  </Pressable>
);

export const ErrorText = ({ children }) =>
  children ? <Text style={[s.error, { marginBottom: 10, fontSize: 14 }]}>{children}</Text> : null;

const badgeColors = {
  pending: colors.warning,
  disbursing: colors.warning,
  active: colors.primary,
  repaid: colors.success,
  successful: colors.success,
  rejected: colors.danger,
  settled: colors.muted,
  closing: colors.warning,
  open: colors.success,
  paid: colors.success,
  failed: colors.danger,
  skipped: colors.muted,
};
export const Badge = ({ status }) => (
  <Text style={[s.badge, { color: badgeColors[status], borderColor: badgeColors[status] }]}>
    {status}
  </Text>
);

export const Loading = () => (
  <View style={{ flex: 1, justifyContent: 'center', padding: 40, backgroundColor: colors.bg }}>
    <ActivityIndicator size="large" color={colors.primary} />
  </View>
);

export const Segmented = ({ options, value, onChange }) => (
  <View style={s.segment}>
    {options.map(o => (
      <Pressable
        key={o.value}
        onPress={() => onChange(o.value)}
        style={[s.segmentItem, value === o.value && { backgroundColor: colors.primary }]}
      >
        <Text style={{ color: value === o.value ? '#fff' : colors.text, fontWeight: '600' }}>
          {o.label}
        </Text>
      </Pressable>
    ))}
  </View>
);

const s = StyleSheet.create({
  screenContent: { padding: 16, alignItems: 'center' },
  container: { width: '100%', maxWidth: 760 },
  authContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  authBox: { width: '100%', maxWidth: 440 },
  brand: { color: '#fff', fontSize: 32, fontWeight: '800', textAlign: 'center' },
  brandSub: { color: '#CFE3D5', textAlign: 'center', marginBottom: 20, marginTop: 4 },
  authCard: { backgroundColor: '#fff', borderRadius: radius, padding: 20 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  h1: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: 4 },
  h2: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 10 },
  muted: { color: colors.muted, fontSize: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: colors.text,
    backgroundColor: '#FAFCF9',
  },
  error: { color: colors.danger, fontSize: 12, marginTop: 4 },
  btn: { borderRadius: 10, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 16, fontWeight: '700' },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#DDE6DB',
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
  },
  segmentItem: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
});

export const LinkText = ({ children, onPress }) => (
  <Pressable onPress={onPress} style={{ paddingVertical: 8 }}>
    <Text style={{ color: colors.primary, fontWeight: '600', textAlign: 'center' }}>
      {children}
    </Text>
  </Pressable>
);
