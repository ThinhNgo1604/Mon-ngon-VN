import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

const CACHE_KEY = 'monngon_cache_v1';

export interface LocalDataCache<TStore, TCategory, TArea> {
  stores: TStore[];
  categories: TCategory[];
  areas: TArea[];
  updatedAt: number;
}

export function readLocalCache<TStore, TCategory, TArea>(): LocalDataCache<TStore, TCategory, TArea> | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.stores) &&
      Array.isArray(parsed.categories) &&
      Array.isArray(parsed.areas)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeLocalCache<TStore, TCategory, TArea>(
  stores: TStore[],
  categories: TCategory[],
  areas: TArea[]
): void {
  try {
    const payload: LocalDataCache<TStore, TCategory, TArea> = {
      stores,
      categories,
      areas,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private mode errors
  }
}
