import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildEmailChangeAlertPayload,
  buildPasswordResetNoticePayload,
} from '../lib/email';
import {
  sendSecurityNoticeViaServer,
  sendWelcomeEmailViaServer,
} from '../lib/emailClient';
import type { AdminRole, StoreSettings, UserProfile } from '../types/store';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  adminRole: AdminRole | null;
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

async function getBrevoStoreOptions() {
  try {
    const snap = await Promise.race([
      getDoc(doc(db, 'settings', 'store')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (!snap || !snap.exists()) return { enabled: true };
    const data = snap.data() as Partial<StoreSettings>;
    return {
      enabled: data.brevoEnabled ?? true,
      senderEmail: data.brevoSenderEmail,
      senderName: data.brevoSenderName,
      siteUrl: typeof window !== 'undefined' ? window.location.origin : 'https://rodrow.com',
      supportPhone: data.supportPhone,
      supportEmail: data.supportEmail,
      supportAddress: data.supportAddress,
    };
  } catch {
    return { enabled: true };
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

function isBootstrapAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase());
}

async function checkAdminRole(
  firebaseUser: User | null,
  loadedProfile?: UserProfile | null,
): Promise<AdminRole | null> {
  if (!firebaseUser || !firebaseUser.emailVerified) return null;
  if (isBootstrapAdminEmail(firebaseUser.email)) return 'super_admin';
  if (loadedProfile?.role === 'admin') return 'admin';

  try {
    const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    if (adminSnap.exists()) {
      const role = (adminSnap.data() as { role?: AdminRole }).role;
      return role || 'admin';
    }
  } catch {
    // ignore fallback lookup failure
  }

  if (!loadedProfile) {
    try {
      const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (userSnap.exists() && (userSnap.data() as { role?: string }).role === 'admin') {
        return 'admin';
      }
    } catch {
      // ignore fallback lookup failure
    }
  }

  return null;
}

async function ensureUserProfile(firebaseUser: User): Promise<UserProfile | null> {
  const isVerifiedCustomer = firebaseUser.emailVerified || Boolean(firebaseUser.phoneNumber);
  if (!isVerifiedCustomer) return null;
  const isBootstrapAdmin = Boolean(firebaseUser.emailVerified && isBootstrapAdminEmail(firebaseUser.email));
  if (isBootstrapAdmin) {
    try {
      const adminRef = doc(db, 'admins', firebaseUser.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: firebaseUser.uid,
          email: (firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL).toLowerCase(),
          role: 'super_admin',
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking sync for Roles & Logs listing
    }
  }

  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      const patch: Record<string, unknown> = {};
      if (firebaseUser.email && existing.email !== firebaseUser.email) {
        patch.email = firebaseUser.email;
      }
      if (isBootstrapAdmin && existing.role !== 'admin') {
        patch.role = 'admin';
      }
      if (Object.keys(patch).length > 0) {
        patch.updatedAt = serverTimestamp();
        try {
          await updateDoc(userRef, patch);
          return {
            ...existing,
            ...(patch.email ? { email: firebaseUser.email! } : {}),
            ...(patch.role ? { role: 'admin' as const } : {}),
          };
        } catch {
          return existing;
        }
      }
      return existing;
    }
    const nowIso = new Date().toISOString();
    const referralCode = `RDR${firebaseUser.uid.slice(0, 5).toUpperCase()}`;
    const resolvedRole: 'admin' | 'customer' = isBootstrapAdmin ? 'admin' : 'customer';
    const newProfilePayload = {
      uid: firebaseUser.uid,
      name: firebaseUser.displayName?.trim() || (isBootstrapAdmin ? 'RODROW Admin' : 'RODROW Shopper'),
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
      role: resolvedRole,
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
    const loadedProfile = await ensureUserProfile(firebaseUser).catch(() => null);
    const detectedRole = await checkAdminRole(firebaseUser, loadedProfile);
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

      // Start Brevo welcome email immediately in parallel with Firebase verification link
      void (async () => {
        const [idToken, brevoOptions] = await Promise.all([
          cred.user.getIdToken().catch(() => ''),
          getBrevoStoreOptions(),
        ]);
        await sendWelcomeEmailViaServer(
          { ...brevoOptions, ...(idToken ? { idToken } : {}) },
          {
            type: 'welcome_notice',
            toEmail: email.trim(),
            toName: name.trim() || 'RODROW Shopper',
          },
        );
      })();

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

    // Branded Brevo security notice via server (non-blocking)
    void (async () => {
      const brevoOptions = await getBrevoStoreOptions();
      await sendSecurityNoticeViaServer(
        brevoOptions,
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

    try {
      if (currentUser.email) {
        if (!currentPassword) {
          throw new Error('Enter your current password to confirm this email change.');
        }
        const cred = EmailAuthProvider.credential(currentUser.email, currentPassword);
        await reauthenticateWithCredential(currentUser, cred);
      }

      await verifyBeforeUpdateEmail(currentUser, cleanNewEmail);
    } catch (err) {
      throw mapFirebaseAuthError(err, 'Unable to start email update.');
    }

    // Branded Brevo security alert to both previous and new email addresses via server (non-blocking)
    const alertTargets = Array.from(
      new Set([previousEmail.trim(), cleanNewEmail.trim()].filter(Boolean)),
    );
    if (alertTargets.length > 0) {
      void (async () => {
        const brevoOptions = await getBrevoStoreOptions();
        await Promise.allSettled(
          alertTargets.map((target) =>
            sendSecurityNoticeViaServer(
              brevoOptions,
              buildEmailChangeAlertPayload({
                toEmail: target,
                toName: currentUser.displayName || undefined,
                previousEmail,
                newEmail: cleanNewEmail,
              }),
            ),
          ),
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
