import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, type TokenResponse, type UserRole } from "../lib/api";

interface AuthState {
  token: string | null;
  role: UserRole | null;
  name: string | null;
  profileId: number | null;
  login: (email: string, password: string) => Promise<TokenResponse>;
  register: (payload: Record<string, unknown>) => Promise<TokenResponse>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

const STORAGE_KEY = "clickdoc_auth";

function loadStored(): Partial<TokenResponse> | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const stored = loadStored();
  const [token, setToken] = useState<string | null>(stored?.access_token ?? null);
  const [role, setRole] = useState<UserRole | null>(stored?.role ?? null);
  const [name, setName] = useState<string | null>(stored?.name ?? null);
  const [profileId, setProfileId] = useState<number | null>(stored?.profile_id ?? null);

  useEffect(() => {
    if (token) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          access_token: token,
          role,
          name,
          profile_id: profileId,
        })
      );
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [token, role, name, profileId]);

  const applyToken = (data: TokenResponse) => {
    setToken(data.access_token);
    setRole(data.role);
    setName(data.name);
    setProfileId(data.profile_id);
  };

  const value = useMemo<AuthState>(
    () => ({
      token,
      role,
      name,
      profileId,
      login: async (email, password) => {
        const data = await api.login(email, password);
        applyToken(data);
        return data;
      },
      register: async (payload) => {
        const data = await api.register(payload);
        applyToken(data);
        return data;
      },
      logout: () => {
        setToken(null);
        setRole(null);
        setName(null);
        setProfileId(null);
      },
    }),
    [token, role, name, profileId]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
