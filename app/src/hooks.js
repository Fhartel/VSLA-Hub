import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { errMsg } from './api';

// Loads data every time the screen comes into focus. `loader` must be a stable function.
export const useFocusLoad = loader => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await loader());
      setError('');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loader]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  return { data, error, loading, refreshing, reload: load, onRefresh };
};
