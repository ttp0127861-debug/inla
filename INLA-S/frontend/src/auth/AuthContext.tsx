import { createContext, useContext } from "react";
import { useNavigate } from "react-router-dom";
import { type AuthUser } from "./cognito";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

type PasswordSignInResult = { step: "done"; groups: string[] } | { step: "new-password" } | { step: "reset-password" };

export type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  signInWithPassword: (email: string, password: string) => Promise<PasswordSignInResult>;
  completeNewPassword: (password: string) => Promise<string[]>;
  signOutUser: () => Promise<void>;
  clearSession: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}

export function useSignOutAction(): () => void {
  const { signOutUser } = useAuth();
  const navigate = useNavigate();
  return () => {
    void signOutUser().finally(() => navigate("/", { replace: true }));
  };
}