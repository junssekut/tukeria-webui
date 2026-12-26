import { deobfuscateData, obfuscateData } from '@/utils/encryption';
import type { LoginCredentials } from '@/types';

const TAB_SESSION_KEY = 'tukeria-tab-session';
type TabSession = Pick<LoginCredentials, 'apiBase' | 'managementKey'>;

export function getTabSession(): TabSession | null {
  try {
    const saved = sessionStorage.getItem(TAB_SESSION_KEY);
    if (!saved) return null;
    const value = JSON.parse(deobfuscateData(saved)) as Partial<TabSession> | null;
    if (
      typeof value?.apiBase === 'string' &&
      value.apiBase.trim() &&
      typeof value.managementKey === 'string' &&
      value.managementKey.trim()
    ) {
      return { apiBase: value.apiBase, managementKey: value.managementKey };
    }
  } catch {
    return null;
  }
  return null;
}

export function setTabSession(session: TabSession | null): void {
  try {
    if (session) {
      sessionStorage.setItem(TAB_SESSION_KEY, obfuscateData(JSON.stringify(session)));
    } else {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    }
  } catch {
    return;
  }
}
