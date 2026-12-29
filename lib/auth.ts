import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  User,
  UserCredential,
  updateProfile,
  fetchSignInMethodsForEmail,
  getIdToken,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  ActionCodeSettings
} from "firebase/auth";
import { auth } from "./firebase";
import { createUserProfile } from "./database";

export interface SignUpData {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}

export interface SignInData {
  email: string;
  password: string;
}

// Check if email already exists
export const checkEmailExists = async (email: string): Promise<boolean> => {
  try {
    const signInMethods = await fetchSignInMethodsForEmail(auth, email);
    return signInMethods.length > 0;
  } catch (error: any) {
    // Silently fail - error will be handled by the caller
    return false;
  }
};

// Sign up with email and password
export const signUp = async (data: SignUpData): Promise<UserCredential> => {
  try {
    // Check if email already exists
    const emailExists = await checkEmailExists(data.email);
    if (emailExists) {
      throw new Error("An account with this email already exists. Please sign in instead.");
    }

    const userCredential = await createUserWithEmailAndPassword(
      auth,
      data.email,
      data.password
    );
    
    // Update user profile with display name if provided
    if (data.firstName || data.lastName) {
      const displayName = `${data.firstName || ''} ${data.lastName || ''}`.trim();
      await updateProfile(userCredential.user, {
        displayName: displayName
      });
    }
    
    // Create user profile in Firestore with default 'user' role
    console.log("Creating Firestore user profile for:", userCredential.user.uid);
    await createUserProfile(userCredential.user.uid, {
      email: data.email,
      firstName: data.firstName || '',
      lastName: data.lastName || '',
      displayName: userCredential.user.displayName || `${data.firstName || ''} ${data.lastName || ''}`.trim(),
      role: 'user',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    console.log("Firestore user profile created successfully");
    
    return userCredential;
  } catch (error: any) {
    // Re-throw error to be handled by the UI with user-friendly messages
    throw error;
  }
};

// Sign in with email and password
export const signIn = async (data: SignInData): Promise<UserCredential> => {
  try {
    const userCredential = await signInWithEmailAndPassword(
      auth,
      data.email,
      data.password
    );
    
    // Check if user profile exists in Firestore, create if missing
    try {
      const { doc, getDoc, setDoc } = await import('firebase/firestore');
      const { db } = await import('./firebase');
      
      const userDocRef = doc(db, 'users', userCredential.user.uid);
      const userDoc = await getDoc(userDocRef);
      
      if (!userDoc.exists()) {
        console.log("User profile missing in Firestore, creating one...");
        await setDoc(userDocRef, {
          email: data.email,
          firstName: '',
          lastName: '',
          displayName: userCredential.user.displayName || '',
          role: 'user',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
        console.log("User profile created on sign-in");
      }
    } catch (profileError) {
      console.error("Error checking/creating profile on sign-in:", profileError);
    }
    
    return userCredential;
  } catch (error: any) {
    // Re-throw error to be handled by the UI with user-friendly messages
    throw error;
  }
};

// Sign out
export const logOut = async (): Promise<void> => {
  try {
    await signOut(auth);
  } catch (error: any) {
    // Re-throw error to be handled by the UI
    throw error;
  }
};

// Get current user's ID token (refreshes if needed)
export const getCurrentUserToken = async (): Promise<string | null> => {
  try {
    const user = auth.currentUser;
    if (!user) {
      return null;
    }
    
    // This will automatically refresh the token if it's expired
    const token = await getIdToken(user, true);
    return token;
  } catch (error: any) {
    // Silently fail and return null
    return null;
  }
};

// Check if current user is authenticated and token is valid
export const isUserAuthenticated = async (): Promise<boolean> => {
  try {
    const token = await getCurrentUserToken();
    return !!token;
  } catch (error: any) {
    // Silently fail and return false
    return false;
  }
};

// Get current user
export const getCurrentUser = (): User | null => {
  return auth.currentUser;
};

const getPasswordResetActionSettings = (): ActionCodeSettings => {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://nickstimelineapp.com";
  return {
    url: `${origin}/`,
    handleCodeInApp: false,
  };
};

const sendFirebasePasswordResetEmail = async (email: string): Promise<void> => {
  await sendPasswordResetEmail(auth, email, getPasswordResetActionSettings());
};

// Send password reset email
export const resetPassword = async (email: string): Promise<void> => {
  try {
    const response = await fetch("/api/send-password-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    if (response.ok) {
      return;
    }

    const payload = await response.json().catch(() => ({}));
    if (response.status === 503 && payload?.fallback) {
      await sendFirebasePasswordResetEmail(email);
      return;
    }

    throw new Error(payload?.message || "Unable to send reset email. Please try again.");
  } catch (error: any) {
    if (error?.message === "Failed to fetch") {
      await sendFirebasePasswordResetEmail(email);
      return;
    }
    throw error;
  }
};

export const verifyResetCode = async (oobCode: string): Promise<string> => {
  return verifyPasswordResetCode(auth, oobCode);
};

export const confirmReset = async (oobCode: string, newPassword: string): Promise<void> => {
  await confirmPasswordReset(auth, oobCode, newPassword);
};
