import React from 'react';
import { Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/AuthContext';
import { GroupProvider, useGroup } from './src/GroupContext';
import { Loading } from './src/components/ui';
import { colors } from './src/theme';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import ResetPasswordScreen from './src/screens/ResetPasswordScreen';
import GroupsScreen from './src/screens/GroupsScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import MoneyScreen from './src/screens/MoneyScreen';
import LoansScreen from './src/screens/LoansScreen';
import LedgerScreen from './src/screens/LedgerScreen';
import AccountScreen from './src/screens/AccountScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const icons = {
  Dashboard: 'speedometer-outline',
  Money: 'cash-outline',
  Loans: 'people-outline',
  Ledger: 'receipt-outline',
  Account: 'person-circle-outline',
};

const AuthStack = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="Register" component={RegisterScreen} />
    <Stack.Screen name="Forgot" component={ForgotPasswordScreen} />
    <Stack.Screen name="Reset" component={ResetPasswordScreen} />
  </Stack.Navigator>
);

const AppTabs = () => {
  const { group } = useGroup();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#fff',
        headerRight: () => (
          <Text style={{ color: '#CFE3D5', marginRight: 14, fontWeight: '600' }}>{group.name}</Text>
        ),
        tabBarActiveTintColor: colors.primary,
        tabBarIcon: ({ color, size }) => (
          <Ionicons name={icons[route.name]} size={size} color={color} />
        ),
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="Money" component={MoneyScreen} options={{ title: 'Save money' }} />
      <Tab.Screen name="Loans" component={LoansScreen} />
      <Tab.Screen name="Ledger" component={LedgerScreen} />
      <Tab.Screen name="Account" component={AccountScreen} />
    </Tab.Navigator>
  );
};

const Root = () => {
  const { user, booting } = useAuth();
  const { group, loading } = useGroup();

  if (booting || (user && loading)) return <Loading />;
  // Logged in but no group chosen yet: pick, join or create one
  if (user && !group) return <GroupsScreen />;
  return <NavigationContainer>{user ? <AppTabs /> : <AuthStack />}</NavigationContainer>;
};

const App = () => (
  <SafeAreaProvider>
    <AuthProvider>
      <GroupProvider>
        <StatusBar style="light" />
        <Root />
      </GroupProvider>
    </AuthProvider>
  </SafeAreaProvider>
);

export default App;
