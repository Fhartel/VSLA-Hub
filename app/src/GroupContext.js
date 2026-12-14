import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, errMsg } from './api';
import { useAuth } from './AuthContext';
import { storage } from './storage';

const KEY = 'vsla_active_group';
const GroupContext = createContext(null);
export const useGroup = () => useContext(GroupContext);

// Holds the groups the user belongs to and which one they are working in
export const GroupProvider = ({ children }) => {
  const { user, loginMode } = useAuth();
  const [groups, setGroups] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reloadGroups = useCallback(async () => {
    try {
      const { data } = await api.get('/groups');
      setGroups(data.groups);
      setError('');
      return data.groups;
    } catch (e) {
      setError(errMsg(e));
      throw e;
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setGroups([]);
      setActiveId(null);
      setError('');
      setLoading(false);
      return;
    }
    (async () => {
      setLoading(true);
      try {
        const list = await reloadGroups();
        const matchingGroups = loginMode ? list.filter(g => g.role === loginMode) : [];
        const saved = Number(await storage.get(KEY));
        setActiveId(
          matchingGroups.some(g => g.id === saved)
            ? saved
            : matchingGroups.length === 1
              ? matchingGroups[0].id
              : null,
        );
      } catch {
        setActiveId(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [user, loginMode, reloadGroups]);

  const selectGroup = async (id, availableGroups = groups) => {
    if (id) {
      const selectedGroup = availableGroups.find(g => g.id === id);
      if (!selectedGroup || (loginMode && selectedGroup.role !== loginMode)) {
        throw new Error('This group does not match the selected login type.');
      }
    }
    setActiveId(id);
    if (id) await storage.set(KEY, String(id));
    else await storage.remove(KEY);
  };

  const group = groups.find(g => g.id === activeId) || null;

  return (
    <GroupContext.Provider
      value={{
        groups,
        group,
        groupId: activeId,
        role: group?.role,
        loading,
        error,
        selectGroup,
        reloadGroups,
      }}
    >
      {children}
    </GroupContext.Provider>
  );
};
