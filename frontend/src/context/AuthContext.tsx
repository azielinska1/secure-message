import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { UnlockedKeys, unlockKeyPairs, generateAndStoreKeyPairs, loadPublicKeys } from "../crypto/keyring";
import { api } from "../api/client";
import { hashPasswordForServer } from "../crypto/passwordHash";

type AuthState = {
  isLoggedIn: boolean;
  username: string | null;
  userId: string | null;
  keys: UnlockedKeys | null;
  keysPublished: boolean;
  keysLost: boolean; // Dodane - czy użytkownik stracił dostęp do kluczy
};

type AuthContextType = AuthState & {
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string; needs2fa?: boolean; needs2faSetup?: boolean }>;
  verify2fa: (code: string) => Promise<{ success: boolean; error?: string }>;
  register: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshKeys: () => Promise<void>;
  regenerateKeys: (password: string) => Promise<{ success: boolean; error?: string }>;
};

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    isLoggedIn: false,
    username: null,
    userId: null,
    keys: null,
    keysPublished: false,
    keysLost: false,
  });
  const [pendingPassword, setPendingPassword] = useState<string | null>(null);
  const [pendingUsername, setPendingUsername] = useState<string | null>(null);

  // Check session on mount
  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await api.get<{ user_id: string; username: string }>("/auth/me");
        setState(prev => ({
          ...prev,
          isLoggedIn: true,
          username: res.data.username,
          userId: res.data.user_id,
        }));
      } catch {
        // Not logged in
      }
    };
    checkSession();
  }, []);

  const login = async (username: string, password: string): Promise<{ success: boolean; error?: string; needs2fa?: boolean; needs2faSetup?: boolean }> => {
    try {
      // Hash password client-side before sending (server never sees plaintext)
      const hashedPassword = await hashPasswordForServer(password, username);
      const res = await api.post<{ status: string; user_id?: string }>("/auth/login", { username, password: hashedPassword });
      
      if (res.data.status === "2fa_required") {
        setPendingPassword(password);
        setPendingUsername(username);
        return { success: false, needs2fa: true };
      }

      if (res.data.status === "2fa_setup_required") {
        // Użytkownik musi skonfigurować 2FA
        return { success: false, needs2faSetup: true };
      }

      // Sprawdź czy serwer ma już opublikowane klucze
      let serverHasKeys = false;
      try {
        const serverKeysRes = await api.get<{ public_key_x25519: string | null }>(`/keys/${username}`);
        serverHasKeys = !!serverKeysRes.data.public_key_x25519;
      } catch {
        serverHasKeys = false;
      }

      // Próbuj odblokować lokalne klucze
      let keys = await unlockKeyPairs(username, password);
      let pubKeys = await loadPublicKeys(username);
      let keysLost = false;
      
      if (!keys) {
        // Brak lokalnych kluczy
        if (serverHasKeys) {
          // Serwer ma klucze, ale my ich nie mamy - utraciliśmy dostęp
          keysLost = true;
        } else {
          // Serwer nie ma kluczy - możemy wygenerować nowe
          pubKeys = await generateAndStoreKeyPairs(username, password);
          keys = await unlockKeyPairs(username, password);
          
          // Publikuj nowe klucze
          if (pubKeys) {
            try {
              await api.post("/keys/publish", {
                public_key_x25519: pubKeys.publicKeyX25519,
                public_key_ed25519: pubKeys.publicKeyEd25519,
              });
            } catch {
              // Ignore publish errors
            }
          }
        }
      } else {
        // Mamy lokalne klucze - sprawdź czy są zsynchronizowane z serwerem
        if (!serverHasKeys && pubKeys) {
          // Lokalne klucze są, ale nie na serwerze - opublikuj je
          try {
            await api.post("/keys/publish", {
              public_key_x25519: pubKeys.publicKeyX25519,
              public_key_ed25519: pubKeys.publicKeyEd25519,
            });
          } catch {
            // Ignore if already published
          }
        }
      }
      
      setState({
        isLoggedIn: true,
        username,
        userId: res.data.user_id || null,
        keys,
        keysPublished: serverHasKeys || !!pubKeys,
        keysLost,
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.response?.data?.error || "Błąd logowania" };
    }
  };

  const verify2fa = async (code: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await api.post<{ status: string; user_id: string }>("/auth/verify-2fa", { code });
      
      if (!pendingUsername || !pendingPassword) {
        return { success: false, error: "Brak danych sesji" };
      }

      // Sprawdź czy serwer ma już opublikowane klucze
      let serverHasKeys = false;
      try {
        const serverKeysRes = await api.get<{ public_key_x25519: string | null }>(`/keys/${pendingUsername}`);
        serverHasKeys = !!serverKeysRes.data.public_key_x25519;
      } catch {
        serverHasKeys = false;
      }

      // Próbuj odblokować lokalne klucze
      let keys = await unlockKeyPairs(pendingUsername, pendingPassword);
      let pubKeys = await loadPublicKeys(pendingUsername);
      let keysLost = false;
      
      if (!keys) {
        // Brak lokalnych kluczy
        if (serverHasKeys) {
          // Serwer ma klucze, ale my ich nie mamy - utraciliśmy dostęp
          keysLost = true;
        } else {
          // Serwer nie ma kluczy - możemy wygenerować nowe
          pubKeys = await generateAndStoreKeyPairs(pendingUsername, pendingPassword);
          keys = await unlockKeyPairs(pendingUsername, pendingPassword);
          
          // Publikuj nowe klucze
          if (pubKeys) {
            try {
              await api.post("/keys/publish", {
                public_key_x25519: pubKeys.publicKeyX25519,
                public_key_ed25519: pubKeys.publicKeyEd25519,
              });
            } catch {
              // Ignore publish errors
            }
          }
        }
      } else {
        // Mamy lokalne klucze - sprawdź czy są zsynchronizowane z serwerem
        if (!serverHasKeys && pubKeys) {
          // Lokalne klucze są, ale nie na serwerze - opublikuj je
          try {
            await api.post("/keys/publish", {
              public_key_x25519: pubKeys.publicKeyX25519,
              public_key_ed25519: pubKeys.publicKeyEd25519,
            });
          } catch {
            // Ignore if already published
          }
        }
      }

      setState({
        isLoggedIn: true,
        username: pendingUsername,
        userId: res.data.user_id,
        keys,
        keysPublished: serverHasKeys || !!pubKeys,
        keysLost,
      });

      setPendingPassword(null);
      setPendingUsername(null);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.response?.data?.error || "Błąd weryfikacji 2FA" };
    }
  };

  const register = async (username: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      // Hash password client-side before sending (server never sees plaintext)
      const hashedPassword = await hashPasswordForServer(password, username);
      await api.post("/auth/register", { username, password: hashedPassword });
      
      // Generate keys automatically using ORIGINAL password (not hash)
      // Keys are encrypted locally with the user's real password
      await generateAndStoreKeyPairs(username, password);

      return { success: true };
    } catch (err: any) {
      const errorCode = err.response?.data?.error;
      const errorMessages: Record<string, string> = {
        username_taken: "Nazwa użytkownika jest już zajęta",
        invalid_request: "Nieprawidłowe dane rejestracji",
      };
      return { success: false, error: errorMessages[errorCode] || "Błąd rejestracji" };
    }
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout", {});
    } catch {
      // Ignore errors
    }
    setState({
      isLoggedIn: false,
      username: null,
      userId: null,
      keys: null,
      keysPublished: false,
      keysLost: false,
    });
  };

  const refreshKeys = async (): Promise<void> => {
    if (!state.username) return;
    
    const pubKeys = await loadPublicKeys(state.username);
    setState(prev => ({ ...prev, keysPublished: !!pubKeys }));
  };

  const regenerateKeys = async (password: string): Promise<{ success: boolean; error?: string }> => {
    if (!state.username) {
      return { success: false, error: "Nie jesteś zalogowany" };
    }
    
    try {
      // Wygeneruj nowe klucze
      const pubKeys = await generateAndStoreKeyPairs(state.username, password);
      const keys = await unlockKeyPairs(state.username, password);
      
      if (!pubKeys || !keys) {
        return { success: false, error: "Nie udało się wygenerować kluczy" };
      }
      
      // Opublikuj nowe klucze z flagą force
      await api.post("/keys/publish?force=true", {
        public_key_x25519: pubKeys.publicKeyX25519,
        public_key_ed25519: pubKeys.publicKeyEd25519,
      });
      
      setState(prev => ({
        ...prev,
        keys,
        keysPublished: true,
        keysLost: false,
      }));
      
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.response?.data?.error || "Błąd regeneracji kluczy" };
    }
  };

  return (
    <AuthContext.Provider value={{ ...state, login, verify2fa, register, logout, refreshKeys, regenerateKeys }}>
      {children}
    </AuthContext.Provider>
  );
}
