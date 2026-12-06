import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signOut as firebaseSignOut, sendPasswordResetEmail, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import type { EmpresaPerfilDTO } from "@/features/configuracion/perfil/types";
import {
  clearStoredTwoFactorToken,
  fetchTwoFactorStatus,
  setStoredTwoFactorToken,
  TWO_FACTOR_REQUIRED_EVENT,
  type TwoFactorStatusResponse,
} from "@/lib/two-factor";

const API_URL = import.meta.env.VITE_API_URL;

export type TwoFactorState = "idle" | "checking" | "needs_otp" | "verified";

interface DbRole {
  id: number;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  activo: boolean;
}

interface DbUser {
  id: number;
  firebaseUid: string;
  email: string;
  nombre?: string | null;
  ruc?: string;
  razonSocial?: string;
  rol?: DbRole | null;
  activo?: boolean;
}

interface AuthContextType {
  user: User | null;
  dbUser: DbUser | null;
  setDbUser: (user: DbUser | null) => void;
  empresaPerfil: EmpresaPerfilDTO | null;
  setEmpresaPerfil: (perfil: EmpresaPerfilDTO | null) => void;
  loading: boolean;
  sessionReady: boolean;
  twoFactorState: TwoFactorState;
  twoFactorInfo: TwoFactorStatusResponse | null;
  refreshTwoFactorStatus: () => Promise<TwoFactorState>;
  completeTwoFactor: (token: string) => void;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  saveTempData: (key: string, data: unknown) => void;
  getTempData: (key: string) => unknown;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

class ApiResponseError extends Error {
  constructor(readonly status: number) {
    super(`Solicitud rechazada por el servidor: ${status}`);
  }
}

async function fetchJsonWithToken<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new ApiResponseError(response.status);
  }

  return response.json();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<DbUser | null>(null);
  const [empresaPerfil, setEmpresaPerfil] = useState<EmpresaPerfilDTO | null>(null);
  const [firebaseLoading, setFirebaseLoading] = useState(true);
  const [twoFactorState, setTwoFactorState] = useState<TwoFactorState>("idle");
  const [twoFactorInfo, setTwoFactorInfo] = useState<TwoFactorStatusResponse | null>(null);

  useEffect(() => {
    const appName = empresaPerfil?.nombreComercial?.trim()
      || empresaPerfil?.razonSocial?.trim()
      || "Sabiduría";
    const iconUrl = empresaPerfil?.logoUrl?.trim() || "/images/sabiduria-logo.jpeg";

    document.title = appName;

    const updateIcon = (selector: string, rel: string) => {
      let link = document.querySelector<HTMLLinkElement>(selector);
      if (!link) {
        link = document.createElement("link");
        link.rel = rel;
        document.head.appendChild(link);
      }
      link.href = iconUrl;
      const normalizedIconUrl = iconUrl.toLowerCase();
      link.type = normalizedIconUrl.startsWith("data:image/")
        ? normalizedIconUrl.slice(5, normalizedIconUrl.indexOf(";"))
        : normalizedIconUrl.includes(".svg")
          ? "image/svg+xml"
          : normalizedIconUrl.includes(".jpg") || normalizedIconUrl.includes(".jpeg")
            ? "image/jpeg"
            : "image/png";
    };

    updateIcon("link[rel='icon']", "icon");
    updateIcon("link[rel='apple-touch-icon']", "apple-touch-icon");
  }, [empresaPerfil?.nombreComercial, empresaPerfil?.razonSocial, empresaPerfil?.logoUrl]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setFirebaseLoading(true);
      setUser(currentUser);
      setDbUser(null);
      setEmpresaPerfil(null);
      setTwoFactorState("idle");
      setTwoFactorInfo(null);

      if (!currentUser) {
        clearStoredTwoFactorToken();
        setFirebaseLoading(false);
        return;
      }

      try {
        const token = await currentUser.getIdToken();
        const data = await fetchJsonWithToken<DbUser>(
          `${API_URL}/api/usuarios/firebase/${currentUser.uid}`,
          token
        );

        setDbUser(data);
      } catch (error) {
        setDbUser(null);
        setEmpresaPerfil(null);

        // Firebase account creation happens before its application user row.
        // Keep that Firebase session alive so AuthModal can provision it via
        // /api/auth/tienda/login instead of racing it with an automatic sign-out.
        if (error instanceof ApiResponseError && error.status === 404) {
          return;
        }

        clearStoredTwoFactorToken();
        await firebaseSignOut(auth);
        setUser(null);
      } finally {
        setFirebaseLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const refreshTwoFactorStatus = useCallback(async (): Promise<TwoFactorState> => {
    if (!user || !dbUser) {
      setTwoFactorState("idle");
      setTwoFactorInfo(null);
      return "idle";
    }

    setTwoFactorState("checking");
    try {
      const token = await user.getIdToken();
      const status = await fetchTwoFactorStatus(token);
      setTwoFactorInfo(status);
      const nextState: TwoFactorState = status.verified ? "verified" : "needs_otp";
      setTwoFactorState(nextState);
      return nextState;
    } catch {
      setTwoFactorState("needs_otp");
      return "needs_otp";
    }
  }, [user, dbUser]);

  useEffect(() => {
    if (!user || !dbUser) {
      setTwoFactorState("idle");
      setTwoFactorInfo(null);
      return;
    }
    void refreshTwoFactorStatus();
  }, [user, dbUser, refreshTwoFactorStatus]);

  useEffect(() => {
    const handleTwoFactorRequired = () => {
      if (user && dbUser) void refreshTwoFactorStatus();
    };
    window.addEventListener(TWO_FACTOR_REQUIRED_EVENT, handleTwoFactorRequired);
    return () => window.removeEventListener(TWO_FACTOR_REQUIRED_EVENT, handleTwoFactorRequired);
  }, [user, dbUser, refreshTwoFactorStatus]);

  useEffect(() => {
    let active = true;
    if (!user || !dbUser || twoFactorState !== "verified") {
      setEmpresaPerfil(null);
      return;
    }

    user.getIdToken()
      .then((token) => fetchJsonWithToken<EmpresaPerfilDTO>(
        `${API_URL}/api/empresa-configuracion/usuario/${dbUser.id}`,
        token,
      ))
      .then((perfilData) => { if (active) setEmpresaPerfil(perfilData); })
      .catch(() => { if (active) setEmpresaPerfil(null); });

    return () => { active = false; };
  }, [user, dbUser, twoFactorState]);

  const completeTwoFactor = useCallback((token: string) => {
    if (token) setStoredTwoFactorToken(token);
    setTwoFactorState("verified");
  }, []);

  const signOut = async () => {
    clearStoredTwoFactorToken();
    await firebaseSignOut(auth);
    setUser(null);
    setDbUser(null);
    setEmpresaPerfil(null);
    setTwoFactorState("idle");
    setTwoFactorInfo(null);
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email, {
      url: `${window.location.origin}/reset-password`,
      handleCodeInApp: false,
    });
  };

  const saveTempData = (key: string, data: unknown) => {
    if (!user) {
      localStorage.setItem(`erp_temp_${key}`, JSON.stringify(data));
    }
  };

  const getTempData = (key: string) => {
    const item = localStorage.getItem(`erp_temp_${key}`);
    try {
      return item ? JSON.parse(item) : null;
    } catch {
      return null;
    }
  };

  const loading = firebaseLoading
    || (Boolean(user && dbUser) && (twoFactorState === "idle" || twoFactorState === "checking"));

  const value: AuthContextType = {
    user,
    dbUser,
    setDbUser,
    empresaPerfil,
    setEmpresaPerfil,
    loading,
    sessionReady: Boolean(user && dbUser && twoFactorState === "verified"),
    twoFactorState,
    twoFactorInfo,
    refreshTwoFactorStatus,
    completeTwoFactor,
    signOut,
    resetPassword,
    saveTempData,
    getTempData,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth debe usarse dentro de un AuthProvider");
  }
  return context;
}

