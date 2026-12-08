'use client';

import React, { createContext, useContext, useSyncExternalStore } from 'react';
import type { UserRole } from '@/types/simrs';

export interface RoleIdentity {
  role: UserRole;
  actorName: string;
  department: string;
}

export const ROLE_IDENTITIES: Record<UserRole, RoleIdentity> = {
  'Dokter Pengirim': {
    role: 'Dokter Pengirim',
    actorName: 'dr. Aditya Pratama, Sp.JP',
    department: 'Poli Jantung & IGD',
  },
  'Analis Lab / ATLM': {
    role: 'Analis Lab / ATLM',
    actorName: 'Rina Marlina, A.Md.AK',
    department: 'Unit Pre-Analitik & Hematologi',
  },
  'Dokter Spesialis Patologi': {
    role: 'Dokter Spesialis Patologi',
    actorName: 'dr. Maya Indriani, Sp.PK',
    department: 'Instalasi Patologi',
  },
};

interface StoredSession {
  role: UserRole;
  actorName: string;
}

interface RoleContextValue {
  hydrated: boolean;
  isAuthenticated: boolean;
  currentRole: UserRole;
  identity: RoleIdentity;
  login: (role: UserRole, customName?: string) => void;
  logout: () => void;
  setCurrentRole: (role: UserRole) => void;
}

const STORAGE_KEY = 'simrs_patologi_session_v1';
const SESSION_EVENT = 'simrs-session-change';

function subscribeHydration() {
  return () => {};
}

function subscribeSession(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(SESSION_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(SESSION_EVENT, callback);
  };
}

function getSessionSnapshot(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

const RoleContext = createContext<RoleContextValue | undefined>(undefined);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false
  );
  const rawSession = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    () => null
  );

  let parsedSession: StoredSession | null = null;
  if (rawSession) {
    try {
      const candidate = JSON.parse(rawSession) as StoredSession;
      if (candidate.role && ROLE_IDENTITIES[candidate.role]) {
        parsedSession = candidate;
      }
    } catch {
      parsedSession = null;
    }
  }

  const isAuthenticated = Boolean(parsedSession);
  const currentRole: UserRole = parsedSession?.role ?? 'Dokter Pengirim';
  const baseIdentity = ROLE_IDENTITIES[currentRole];
  const identity: RoleIdentity = {
    ...baseIdentity,
    actorName: parsedSession?.actorName?.trim() || baseIdentity.actorName,
  };

  const writeSession = (session: StoredSession | null) => {
    try {
      if (session) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
      window.dispatchEvent(new Event(SESSION_EVENT));
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  };

  const login = (role: UserRole, customName?: string) => {
    const cleanName = customName?.trim() || ROLE_IDENTITIES[role].actorName;
    writeSession({ role, actorName: cleanName });
  };

  const logout = () => {
    writeSession(null);
  };

  const setCurrentRole = (role: UserRole) => {
    writeSession({ role, actorName: ROLE_IDENTITIES[role].actorName });
  };

  return (
    <RoleContext.Provider
      value={{
        hydrated,
        isAuthenticated,
        currentRole,
        identity,
        login,
        logout,
        setCurrentRole,
      }}
    >
      {children}
    </RoleContext.Provider>
  );
}

export function useUserRole(): RoleContextValue {
  const context = useContext(RoleContext);
  if (!context) {
    throw new Error('useUserRole must be used within RoleProvider');
  }
  return context;
}
