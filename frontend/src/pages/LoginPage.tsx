import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { setCsrfToken } from "../api/client";
import { getCookie } from "../utils/csrf";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [twofaRequired, setTwofaRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { login, verify2fa } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (twofaRequired) {
        const result = await verify2fa(code);
        if (result.success) {
          const csrf = getCookie("csrf_token");
          if (csrf) setCsrfToken(csrf);
          navigate("/inbox");
        } else {
          setError(result.error || "Błąd weryfikacji 2FA");
        }
      } else {
        const result = await login(username, password);
        if (result.success) {
          const csrf = getCookie("csrf_token");
          if (csrf) setCsrfToken(csrf);
          navigate("/inbox");
        } else if (result.needs2fa) {
          setTwofaRequired(true);
        } else if (result.needs2faSetup) {
          // Użytkownik musi skonfigurować 2FA
          const csrf = getCookie("csrf_token");
          if (csrf) setCsrfToken(csrf);
          sessionStorage.setItem("pending_2fa_username", username);
          sessionStorage.setItem("pending_2fa_password", password);
          navigate("/2fa-setup");
        } else {
          setError(result.error || "Błąd logowania");
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-box">
        <h1>SecureMessenger</h1>
        <form onSubmit={submit}>
          <label>
            Login
            <input 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
              placeholder="Twój login"
              autoComplete="username"
              disabled={twofaRequired}
            />
          </label>
          <label>
            Hasło
            <input 
              type="password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              placeholder="Twoje hasło"
              autoComplete="current-password"
              disabled={twofaRequired}
            />
          </label>
          {twofaRequired && (
            <label>
              Kod 2FA
              <input 
                value={code} 
                onChange={(e) => setCode(e.target.value)} 
                placeholder="Kod z aplikacji"
                autoComplete="one-time-code"
              />
            </label>
          )}
          <button type="submit" disabled={loading}>
            {loading ? "Logowanie..." : "Zaloguj się"}
          </button>
          {twofaRequired && (
            <button 
              type="button" 
              onClick={() => {
                setTwofaRequired(false);
                setCode("");
                setError(null);
              }}
              style={{ marginTop: "0.5rem", background: "#666" }}
            >
              Wróć
            </button>
          )}
          {error && <p className="error-msg">{error}</p>}
        </form>
        <div className="auth-links">
          <p>Nie masz konta? <Link to="/register">Zarejestruj się</Link></p>
        </div>
      </div>
    </div>
  );
}
