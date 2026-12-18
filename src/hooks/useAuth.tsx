import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AdminRole, UserProfile } from '../types/store';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  adminRole: AdminRole | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
      return snap.data() as UserProfile;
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
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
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
