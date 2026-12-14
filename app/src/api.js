import axios from 'axios';
import { Platform } from 'react-native';

import Constants from 'expo-constants';

// Where the API lives (nothing to configure in the normal case):
//  - Web: the same host that served the page, port 4000.
//  - Phone with Expo Go: the computer running Expo. Expo tells the app that computer's address,
//    so the API is assumed to be on the same computer, port 4000.
//  - Android emulator / iOS simulator: 10.0.2.2 / localhost.
// To force an address, set EXPO_PUBLIC_API_URL in app/.env and restart with: npx expo start -c
const expoHost = Constants.expoConfig?.hostUri?.split(':')[0];
const lanHost = /^\d{1,3}(\.\d{1,3}){3}$/.test(expoHost || '') ? expoHost : null;

const nativeFallback = Platform.select({
  android: 'http://10.0.2.2:4000/api',
  default: 'http://localhost:4000/api',
});
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'web'
    ? `http://${window.location.hostname}:4000/api`
    : lanHost
      ? `http://${lanHost}:4000/api`
      : nativeFallback);

export const api = axios.create({ baseURL: API_URL, timeout: 15000 });

export const setAuthToken = token => {
  if (token) api.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete api.defaults.headers.common.Authorization;
};

let onUnauthorized = () => {};
export const setUnauthorizedHandler = fn => {
  onUnauthorized = fn;
};

api.interceptors.response.use(
  res => res,
  err => {
    const isAuthRoute = err.config?.url?.startsWith('/auth/');
    if (err.response?.status === 401 && !isAuthRoute) onUnauthorized();
    return Promise.reject(err);
  },
);

export const errMsg = err =>
  err.response?.data?.error ||
  (err.request
    ? `Cannot reach the server at ${API_URL}. Is the API running? Open ${API_URL}/health in a browser to test.`
    : err.message);
