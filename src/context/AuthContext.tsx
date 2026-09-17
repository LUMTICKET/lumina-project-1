import type { AccountType, AuthUser } from "@/api/auth";
import { useAuth as useApiAuth } from "@/auth/AuthContext";
import AuthModal from "@/components/AuthModal";
import type { BusinessProfile } from "@/components/settings/types";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";

type AuthMode = "login" | "signup";
type OpenAuthTarget = AuthMode | AccountType;
type AppUser = AuthUser & { avatar: string | null };

interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isAuthModalOpen: boolean;
  openAuth: (target?: OpenAuthTarget) => void;
  closeAuth: () => void;
  setUser: (user: AppUser | null) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  businessProfile: BusinessProfile | null;
  refreshBusinessProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toAppUser(user: AuthUser | null): AppUser | null {
  return user
    ? {
        ...user,
        avatar: user.organizer?.avatarUrl ?? null,
      }
    : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const apiAuth = useApiAuth();
  const [userOverride, setUserOverride] = useState<AppUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("signup");
  const [accountType, setAccountType] = useState<AccountType>("customer");
  const authenticatedUser = toAppUser(apiAuth.user);
  const user =
    userOverride?.id === authenticatedUser?.id ? userOverride : authenticatedUser;

  const openAuth = useCallback((target: OpenAuthTarget = "signup") => {
    if (target === "customer" || target === "organizer") {
      setAccountType(target);
      setAuthMode("signup");
    } else {
      setAuthMode(target);
    }
    setAuthModalOpen(true);
  }, []);

  const closeAuth = useCallback(() => setAuthModalOpen(false), []);

  const refreshUser = useCallback(async () => {
    setUserOverride(null);
  }, []);

  const logout = useCallback(async () => {
    setUserOverride(null);
    await apiAuth.logout();
  }, [apiAuth]);

  const refreshBusinessProfile = useCallback(async () => {
    // Business-profile persistence belongs to its backend slice.
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading: apiAuth.loading,
        isAuthModalOpen: authModalOpen,
        openAuth,
        closeAuth,
        setUser: setUserOverride,
        logout,
        refreshUser,
        businessProfile: null,
        refreshBusinessProfile,
      }}
    >
      {children}
      <AuthModal
        key={`${authMode}-${accountType}`}
        visible={authModalOpen}
        onClose={closeAuth}
        initialMode={authMode}
        initialAccountType={accountType}
      />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
