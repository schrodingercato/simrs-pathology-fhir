'use client';

import React, { createContext, useContext, useSyncExternalStore } from 'react';
import type { UserRole } from '@/types/simrs';

export type WorkspaceMode = 'simulation' | 'practice';

export interface RoleIdentity {
  role: UserRole;
  actorName: string;
  department: string;
}

export const ROLE_IDENTITIES: Record<UserRole, RoleIdentity> = {
  'Admin SIMRS': {
    role: 'Admin SIMRS',
    actorName: 'Aisyah Rahmi, S.Kom',
    department: 'Manajemen SIMRS & Pendaftaran',
  },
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
  'IT RS / Interoperabilitas': {
    role: 'IT RS / Interoperabilitas',
    actorName: 'Anindra Bilqis, S.T',
    department: 'Unit Integrasi HL7 FHIR & SATUSEHAT',
  },
};

interface StoredSession {
  role: UserRole;
  actorName: string;
  mode: WorkspaceMode;
  accountEmail?: string;
}

interface LoginOptions {
  mode?: WorkspaceMode;
  email?: string;
}

interface RoleContextValue {
  hydrated: boolean;
  isAuthenticated: boolean;
  mode: WorkspaceMode;
  accountEmail: string | null;
  workspaceOwner: string;
  currentRole: UserRole;
  identity: RoleIdentity;
  login: (role: UserRole, customName?: string, options?: LoginOptions) => void;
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
      const candidate = JSON.parse(rawSession) as Partial<StoredSession>;
      if (candidate.role && ROLE_IDENTITIES[candidate.role]) {
        parsedSession = {
          role: candidate.role,
          actorName:
            candidate.actorName || ROLE_IDENTITIES[candidate.role].actorName,
          mode: candidate.mode === 'practice' ? 'practice' : 'simulation',
          accountEmail: candidate.accountEmail,
        };
      }
    } catch {
      parsedSession = null;
    }
  }

  const isAuthenticated = Boolean(parsedSession);
  const mode: WorkspaceMode = parsedSession?.mode ?? 'simulation';
  const accountEmail = parsedSession?.accountEmail ?? null;
  const workspaceOwner =
    mode === 'practice' && accountEmail
      ? `practice:${accountEmail}`
      : 'simulation';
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

  const login = (
    role: UserRole,
    customName?: string,
    options?: LoginOptions
  ) => {
    const cleanName = customName?.trim() || ROLE_IDENTITIES[role].actorName;
    const nextMode: WorkspaceMode = options?.mode ?? 'simulation';
    const nextEmail = options?.email?.trim().toLowerCase() || undefined;
    writeSession({
      role,
      actorName: cleanName,
      mode: nextMode,
      accountEmail: nextEmail,
    });
  };

  const logout = () => {
    writeSession(null);
  };

  const setCurrentRole = (role: UserRole) => {
    writeSession({
      role,
      actorName:
        mode === 'practice'
          ? identity.actorName
          : ROLE_IDENTITIES[role].actorName,
      mode,
      accountEmail: accountEmail ?? undefined,
    });
  };

  return (
    <RoleContext.Provider
      value={{
        hydrated,
        isAuthenticated,
        mode,
        accountEmail,
        workspaceOwner,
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
