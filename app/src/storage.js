import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// SecureStore on phones, localStorage in the browser
const web = Platform.OS === 'web';

export const storage = {
  get: async key => (web ? window.localStorage.getItem(key) : SecureStore.getItemAsync(key)),
  set: async (key, value) =>
    web ? window.localStorage.setItem(key, value) : SecureStore.setItemAsync(key, value),
  remove: async key =>
    web ? window.localStorage.removeItem(key) : SecureStore.deleteItemAsync(key),
};
