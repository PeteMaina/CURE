import { createContext, useContext } from 'react';

const policyRoles = {
  CustomerWrite: ['Administrator', 'Sales Manager', 'Sales Representative', 'Support Manager'],
  ContactWrite: ['Administrator', 'Sales Manager', 'Sales Representative', 'Support Manager', 'Support Agent'],
  SalesWrite: ['Administrator', 'Sales Manager', 'Sales Representative'],
  ActivityWrite: ['Administrator', 'Sales Manager', 'Sales Representative', 'Support Manager', 'Support Agent'],
  CaseWrite: ['Administrator', 'Support Manager', 'Support Agent'],
};

const defaultSession = {
  name: process.env.NODE_ENV === 'development' ? 'Local administrator' : 'Signed-in user',
  role: process.env.NODE_ENV === 'development' ? 'Administrator' : null,
  initials: process.env.NODE_ENV === 'development' ? 'LA' : 'CU',
  can(policy) {
    if (!policy) return true;
    return process.env.NODE_ENV === 'development' && policyRoles[policy]?.includes('Administrator');
  },
};

export const SessionContext = createContext(defaultSession);

export function createSessionValue(profile) {
  const roleClaim = profile?.role ?? profile?.roles ?? profile?.['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];
  const roles = Array.isArray(roleClaim)
    ? roleClaim
    : roleClaim
      ? [roleClaim]
      : process.env.NODE_ENV === 'development'
        ? ['Administrator']
        : [];
  const name = profile?.name || profile?.preferred_username || defaultSession.name;
  const role = roles[0] || defaultSession.role;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || 'CU';

  return {
    name,
    role,
    initials,
    can(policy) {
      if (!policy) return true;
      return roles.some((candidate) => policyRoles[policy]?.includes(candidate));
    },
  };
}

export function useSession() {
  return useContext(SessionContext);
}
