import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api, setCsrfToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { getCookie } from "../utils/csrf";
import { hashPasswordForServer } from "../crypto/passwordHash";
import { loadPublicKeys } from "../crypto/keyring";
import QRCode from "qrcode";

type SetupResponse = {
  secret: string;
  method: string;
  provisioning_uri: string;
};

export default function TwoFaSetupPage() {
  const navigate = useNavigate();
  const { isLoggedIn } = useAuth();
  const [setupData, setSetupData] = useState<SetupResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRegistrationFlow, setIsRegistrationFlow] = useState(false);
  const qrGenerated = useRef(false);
  const setupStarted = useRef(false);

  useEffect(() => {
    if (setupStarted.current) return;
    setupStarted.current = true;
    
    const pendingUsername = sessionStorage.getItem("pending_2fa_username");
    const pendingPassword = sessionStorage.getItem("pending_2fa_password");
    
    if (pendingUsername && pendingPassword) {
      setIsRegistrationFlow(true);
      // Sprawdź czy już zalogowany (np. z logowania gdzie backend zwrócił 2fa_setup_required)
      // Jeśli nie, to zaloguj
      checkAndSetup(pendingUsername, pendingPassword);
    } else if (!isLoggedIn) {
      navigate("/");
    } else {
      setLoading(false);
      startSetup();
    }
  }, []);

  useEffect(() => {
    if (setupData?.provisioning_uri && !qrGenerated.current) {
      qrGenerated.current = true;
      QRCode.toDataURL(setupData.provisioning_uri, {
        width: 200,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" }
      })
        .then(url => setQrDataUrl(url))
        .catch(() => setError("Nie udało się wygenerować kodu QR"));
    }
  }, [setupData]);

  const checkAndSetup = async (username: string, password: string) => {
    try {
      // Zaloguj się najpierw (po rejestracji nie mamy sesji)
      const hashedPassword = await hashPasswordForServer(password, username);
      await api.post("/auth/login", { username, password: hashedPassword });
      const csrf = getCookie("csrf_token");
      if (csrf) setCsrfToken(csrf);
      setLoading(false);
      await startSetup();
    } catch {
      setError("Nie udało się zalogować. Spróbuj ponownie.");
      sessionStorage.removeItem("pending_2fa_username");
      sessionStorage.removeItem("pending_2fa_password");
      setTimeout(() => navigate("/"), 2000);
    }
  };

  const startSetup = async () => {
    setError(null);
    try {
      const res = await api.post<SetupResponse>("/auth/2fa/setup", { method: "totp" });
      setSetupData(res.data);
    } catch {
      setError("Nie udało się rozpocząć konfiguracji 2FA");
    }
  };

  const confirmSetup = async () => {
    if (!code || code.length !== 6) {
      setError("Kod musi mieć 6 cyfr");
      return;
    }
    setError(null);
    try {
      await api.post("/auth/2fa/enable", { code });
      
      // Publikuj klucze przed wylogowaniem
      const pendingUsername = sessionStorage.getItem("pending_2fa_username");
      if (pendingUsername) {
        try {
          const pubKeys = await loadPublicKeys(pendingUsername);
          if (pubKeys) {
            await api.post("/keys/publish", {
              public_key_x25519: pubKeys.publicKeyX25519,
              public_key_ed25519: pubKeys.publicKeyEd25519,
            });
          }
        } catch {
          // Ignoruj błąd publikacji - klucze zostaną opublikowane przy następnym logowaniu
        }
      }
      
      setSuccess("2FA zostało włączone! Przekierowuję do logowania...");
      
      sessionStorage.removeItem("pending_2fa_username");
      sessionStorage.removeItem("pending_2fa_password");
      
      try {
        await api.post("/auth/logout");
      } catch {
        // Ignoruj błąd wylogowania
      }
      
      setTimeout(() => navigate("/"), 2000);
    } catch (err: any) {
      if (err.response?.data?.error === "invalid_code") {
        setError("Nieprawidłowy kod. Spróbuj ponownie.");
      } else {
        setError("Nie udało się włączyć 2FA");
      }
    }
  };

  if (loading) {
    return (
      <div className="auth-container">
        <div className="auth-box">
          <h1>Konfiguracja 2FA</h1>
          <p>Ładowanie...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-box" style={{ maxWidth: "500px" }}>
        <h1>Konfiguracja 2FA</h1>
        
        {isRegistrationFlow && (
          <p style={{ color: "#888", marginBottom: "1.5rem", textAlign: "center" }}>
            Aby korzystać z aplikacji, musisz skonfigurować uwierzytelnianie dwuetapowe.
          </p>
        )}

        {setupData && (
          <div>
            <h3 style={{ marginBottom: "0.5rem" }}>Krok 1: Zeskanuj kod QR</h3>
            <p style={{ color: "#888", marginBottom: "1rem", fontSize: "0.9rem" }}>
              Użyj aplikacji (Google Authenticator, Authy, Microsoft Authenticator):
            </p>
            <div style={{ textAlign: "center", marginBottom: "1rem" }}>
              <div
                style={{
                  background: "#fff",
                  padding: "1rem",
                  borderRadius: "8px",
                  display: "inline-block",
                }}
              >
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="QR Code" style={{ display: "block" }} />
                ) : (
                  <p>Generowanie kodu QR...</p>
                )}
              </div>
            </div>
            <p style={{ color: "#666", fontSize: "0.8rem", marginBottom: "1.5rem", wordBreak: "break-all" }}>
              Lub wprowadź ręcznie: <code style={{ color: "#0f0" }}>{setupData.secret}</code>
            </p>

            <h3 style={{ marginBottom: "0.5rem" }}>Krok 2: Wprowadź kod</h3>
            <p style={{ color: "#888", marginBottom: "1rem", fontSize: "0.9rem" }}>
              Wpisz 6-cyfrowy kod z aplikacji:
            </p>
            <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                style={{
                  flex: 1,
                  textAlign: "center",
                  fontSize: "1.5rem",
                  letterSpacing: "0.5rem",
                  padding: "0.75rem",
                }}
              />
            </div>
            <button className="btn-primary" onClick={confirmSetup} style={{ width: "100%" }}>
              Aktywuj 2FA
            </button>
          </div>
        )}

        {!setupData && !loading && (
          <div>
            <p>Ładowanie konfiguracji 2FA...</p>
            <button className="btn-primary" onClick={startSetup} style={{ width: "100%", marginTop: "1rem" }}>
              Spróbuj ponownie
            </button>
          </div>
        )}

        {error && <p className="error-msg" style={{ marginTop: "1rem" }}>{error}</p>}
        {success && <p className="success-msg" style={{ marginTop: "1rem" }}>{success}</p>}
      </div>
    </div>
  );
}
