'use client';

import React, { createContext, useContext, useState } from 'react';
import type { UserRole } from '@/types/simrs';

export interface RoleIdentity {
  role: UserRole;
  actorName: string;
  department: string;
  badgeColor: string;
}

export const ROLE_IDENTITIES: Record<UserRole, RoleIdentity> = {
  'Dokter Pengirim': {
    role: 'Dokter Pengirim',
    actorName: 'dr. Aditya Pratama, Sp.JP',
    department: 'Poli Jantung & IGD',
    badgeColor: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  'Analis Lab / ATLM': {
    role: 'Analis Lab / ATLM',
    actorName: 'Rina Marlina, A.Md.AK',
    department: 'Unit Pre-Analitik & Hematologi',
    badgeColor: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  'Dokter Spesialis Patologi': {
    role: 'Dokter Spesialis Patologi',
    actorName: 'dr. Maya Indriani, Sp.PK',
    department: 'Instalasi Patologi Klinik & Anatomi',
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
};

interface RoleContextValue {
  currentRole: UserRole;
  identity: RoleIdentity;
  setCurrentRole: (role: UserRole) => void;
}

const RoleContext = createContext<RoleContextValue | undefined>(undefined);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [currentRole, setCurrentRole] = useState<UserRole>('Dokter Pengirim');

  return (
    <RoleContext.Provider
      value={{
        currentRole,
        identity: ROLE_IDENTITIES[currentRole],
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
