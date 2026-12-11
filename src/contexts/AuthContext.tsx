import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  ensureUserProfile,
  formatFirestoreQuotaOrError,
} from '../services/firestoreAnalyses';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain';

  switch (code) {
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before finishing sign-in. Click "Sign in with Google" to try again.';
    case 'auth/cancelled-popup-request':
      return 'A previous sign-in window was cancelled. Please click "Sign in with Google" once and complete sign-in.';
    case 'auth/unauthorized-domain':
      return `Google Sign-In is not enabled for "${hostname}". Add "${hostname}" to Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in Firebase Authentication for this project.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google Sign-In. Check your internet connection and retry.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage or cookies are blocked in this context, preventing Google Sign-In.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in provider.';
    default: {
      if (err instanceof Error && err.message) {
        return formatFirestoreQuotaOrError(err);
      }
      return 'Google Sign-In failed. Please try again.';
    }
  }
}

export function FirebaseAuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUserProfileSafely = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) return;
    try {
      await ensureUserProfile(firebaseUser);
    } catch (err) {
      setAuthError(formatFirestoreQuotaOrError(err));
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        setUser(firebaseUser);
        setAuthReady(true);

        if (firebaseUser) {
          void syncUserProfileSafely(firebaseUser);
        }
      },
      (err) => {
        setAuthReady(true);
        setAuthError(formatFirebaseAuthError(err));
      },
    );

    return unsubscribe;
  }, [syncUserProfileSafely]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        setUser(cred.user);
        void syncUserProfileSafely(cred.user);
      }
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, [syncUserProfileSafely]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useFirebaseAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}
