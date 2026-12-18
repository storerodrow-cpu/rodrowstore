import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildEmailChangeAlertPayload,
  buildPasswordResetNoticePayload,
  sendTransactionalEmail,
} from '../lib/email';
import type { AdminRole, StoreSettings, UserProfile } from '../types/store';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<{ verificationSent: boolean }>;
  resendVerificationEmail: () => Promise<void>;
  reloadUser: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  changeUserEmail: (newEmail: string, currentPassword?: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function getConfiguredBrevoWorkerUrl(): Promise<string | undefined> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'store'));
    if (!snap.exists()) return undefined;
    const data = snap.data() as Partial<StoreSettings>;
    return data.brevoEmailWorkerUrl;
  } catch {
    return undefined;
  }
}

function mapFirebaseAuthError(err: unknown, fallback: string): Error {
  const code = (err as { code?: string })?.code || '';
  const message = err instanceof Error ? err.message : fallback;
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return new Error('Incorrect email or password. Please verify your credentials.');
  }
  if (code === 'auth/user-not-found') {
    return new Error('No customer account found with this email address.');
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('This email address is already linked to another account.');
  }
  if (code === 'auth/invalid-email') {
    return new Error('Please enter a valid email address.');
  }
  if (code === 'auth/weak-password') {
    return new Error('Password must be at least 6 characters.');
  }
  if (code === 'auth/requires-recent-login') {
    return new Error('For security, please verify your current credentials again before changing your email.');
  }
  if (code === 'auth/too-many-requests') {
    return new Error('Too many attempts. Please wait a minute and try again.');
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Email/Password or email update is not yet enabled in Firebase Console. Enable it under Authentication -> Sign-in method.',
    );
  }
  return new Error(message);
}

async function checkAdminRole(firebaseUser: User | null): Promise<AdminRole | null> {
  if (!firebaseUser || !firebaseUser.emailVerified) return null;
  if (firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL) return 'super_admin';
  try {
    const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    if (!adminSnap.exists()) return null;
    const role = (adminSnap.data() as { role?: AdminRole }).role;
    return role || 'admin';
  } catch {
    return null;
  }
}

async function ensureUserProfile(firebaseUser: User): Promise<UserProfile | null> {
  const isVerifiedCustomer = firebaseUser.emailVerified || Boolean(firebaseUser.phoneNumber);
  if (!isVerifiedCustomer) return null;
  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (firebaseUser.email && existing.email !== firebaseUser.email) {
        try {
          await updateDoc(userRef, {
            email: firebaseUser.email,
            updatedAt: serverTimestamp(),
          });
          return { ...existing, email: firebaseUser.email };
        } catch {
          return existing;
        }
      }
      return existing;
    }
    const nowIso = new Date().toISOString();
    const referralCode = `RDR${firebaseUser.uid.slice(0, 5).toUpperCase()}`;
    const newProfilePayload = {
      uid: firebaseUser.uid,
      name: firebaseUser.displayName?.trim() || 'RODROW Shopper',
      email:
        firebaseUser.email ||
        (firebaseUser.phoneNumber ? `${firebaseUser.phoneNumber.replace(/\+/g, '')}@phone.rodrow.com` : 'shopper@rodrow.com'),
      phone: firebaseUser.phoneNumber ? firebaseUser.phoneNumber.replace(/^\+88/, '') : '',
      address: '',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Dhanmondi',
      wishlist: [] as string[],
      savedAddresses: [],
      referralCode,
      walletPoints: 50,
      blocked: false,
      role: 'customer' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfilePayload);
    return {
      ...newProfilePayload,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const syncUserState = async (firebaseUser: User | null) => {
    setUser(firebaseUser);
    if (!firebaseUser) {
      setProfile(null);
      setAdminRole(null);
      setAuthReady(true);
      return;
    }
    const [detectedRole, loadedProfile] = await Promise.all([
      checkAdminRole(firebaseUser),
      ensureUserProfile(firebaseUser).catch(() => null),
    ]);
    setAdminRole(detectedRole);
    setProfile(loadedProfile);
    setAuthReady(true);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      void syncUserState(firebaseUser);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Google sign-in failed.');
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Sign-in failed.');
    }
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim() });
      }
      let verificationSent = false;
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }
      return { verificationSent };
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Registration failed.');
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) throw new Error('You must be signed in.');
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Could not send verification email.');
    }
  };

  const reloadUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    await syncUserState(auth.currentUser);
    return Boolean(auth.currentUser.emailVerified || auth.currentUser.phoneNumber);
  };

  const resetPassword = async (email: string) => {
    const targetEmail = email.trim();
    if (!targetEmail) throw new Error('Enter your account email address.');
    try {
      await sendPasswordResetEmail(auth, targetEmail);
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Could not send password reset email.');
    }

    // Optional branded Brevo notification (non-blocking)
    void (async () => {
      const workerUrl = await getConfiguredBrevoWorkerUrl();
      await sendTransactionalEmail(
        workerUrl,
        buildPasswordResetNoticePayload({
          toEmail: targetEmail,
          toName: auth.currentUser?.displayName || undefined,
        }),
      );
    })();
  };

  const changeUserEmail = async (newEmail: string, currentPassword?: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('You must be signed in to update your email.');

    const cleanNewEmail = newEmail.trim();
    const previousEmail = currentUser.email || '';
    if (!cleanNewEmail || cleanNewEmail.toLowerCase() === previousEmail.toLowerCase()) {
      throw new Error('Enter a different valid email address.');
    }

    const usesPassword = currentUser.providerData.some((p) => p.providerId === 'password');
    const usesGoogle = currentUser.providerData.some((p) => p.providerId === 'google.com');

    try {
      if (usesPassword && currentUser.email) {
        if (!currentPassword) {
          throw new Error('Enter your current password to confirm this email change.');
        }
        const cred = EmailAuthProvider.credential(currentUser.email, currentPassword);
        await reauthenticateWithCredential(currentUser, cred);
      } else if (usesGoogle) {
        await reauthenticateWithPopup(currentUser, googleProvider);
      }

      await verifyBeforeUpdateEmail(currentUser, cleanNewEmail);
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Unable to start email update.');
    }

    // Optional Brevo security alert to existing email (non-blocking)
    if (previousEmail) {
      void (async () => {
        const workerUrl = await getConfiguredBrevoWorkerUrl();
        await sendTransactionalEmail(
          workerUrl,
          buildEmailChangeAlertPayload({
            toEmail: previousEmail,
            toName: currentUser.displayName || undefined,
            previousEmail,
            newEmail: cleanNewEmail,
          }),
        );
      })();
    }
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return;
    const snap = await getDoc(doc(db, 'users', auth.currentUser.uid));
    if (snap.exists()) {
      setProfile(snap.data() as UserProfile);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin: Boolean(adminRole),
        adminRole,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        reloadUser,
        resetPassword,
        changeUserEmail,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
