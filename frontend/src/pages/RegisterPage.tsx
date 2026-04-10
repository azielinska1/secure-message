import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

type PasswordStrength = { score: number; label: string; color: string };

function getPasswordStrength(pwd: string): PasswordStrength {
  let score = 0;
  if (pwd.length >= 8) score++;
  if (pwd.length >= 12) score++;
  if (pwd.length >= 16) score++;
  if (/[A-Z]/.test(pwd)) score++;
  if (/[a-z]/.test(pwd)) score++;
  if (/[0-9]/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;
  
  if (score <= 2) return { score: 1, label: "Bardzo słabe", color: "#ff4444" };
  if (score <= 4) return { score: 2, label: "Słabe", color: "#ff8800" };
  if (score <= 5) return { score: 3, label: "Średnie", color: "#ffcc00" };
  if (score === 6) return { score: 4, label: "Silne", color: "#88cc00" };
  return { score: 5, label: "Bardzo silne", color: "#00cc44" };
}

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const passwordStrength = getPasswordStrength(password);

  const validatePassword = (pwd: string): string | null => {
    const hasMinLength = pwd.length >= 12;
    const hasUppercase = /[A-Z]/.test(pwd);
    const hasLowercase = /[a-z]/.test(pwd);
    const hasDigit = /[0-9]/.test(pwd);
    const hasSpecial = /[^A-Za-z0-9]/.test(pwd);
    
    if (!hasMinLength || !hasUppercase || !hasLowercase || !hasDigit || !hasSpecial) {
      return "Hasło nie spełnia wszystkich wymagań";
    }
    return null;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);

    if (!/^[a-zA-Z0-9_]+$/.test(username) || username.length < 3) {
      setError("Login musi mieć 3-32 znaki (litery, cyfry, _)");
      return;
    }

    if (password !== confirmPassword) {
      setError("Hasła nie są identyczne");
      return;
    }

    const pwdError = validatePassword(password);
    if (pwdError) {
      setError(pwdError);
      return;
    }

    setLoading(true);
    try {
      const result = await register(username, password);
      if (result.success) {
        setMessage("Konto utworzone! Teraz skonfiguruj uwierzytelnianie dwuetapowe (2FA)...");
        // Zapisz dane do konfiguracji 2FA
        sessionStorage.setItem("pending_2fa_username", username);
        sessionStorage.setItem("pending_2fa_password", password);
        setTimeout(() => navigate("/2fa-setup"), 2000);
      } else {
        setError(result.error || "Błąd rejestracji");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-box">
        <h1>Rejestracja</h1>
        <form onSubmit={submit}>
          <label>
            Login
            <input 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
              placeholder="np. jan_kowalski"
              autoComplete="username"
            />
          </label>
          <label>
            Hasło
            <input 
              type="password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              placeholder="Wprowadź hasło"
              autoComplete="new-password"
            />
            <div className="password-requirements">
              <span className={password.length >= 12 ? "met" : ""}>min. 12 znaków</span>
              <span className={/[A-Z]/.test(password) ? "met" : ""}>wielka litera</span>
              <span className={/[a-z]/.test(password) ? "met" : ""}>mała litera</span>
              <span className={/[0-9]/.test(password) ? "met" : ""}>cyfra</span>
              <span className={/[^A-Za-z0-9]/.test(password) ? "met" : ""}>znak specjalny</span>
            </div>
            {password && (
              <div className="password-strength">
                <div className="strength-bar">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <div 
                      key={level}
                      className="strength-segment"
                      style={{
                        backgroundColor: level <= passwordStrength.score 
                          ? passwordStrength.color 
                          : "#333"
                      }}
                    />
                  ))}
                </div>
                <span className="strength-label" style={{ color: passwordStrength.color }}>
                  {passwordStrength.label}
                </span>
              </div>
            )}
          </label>
          <label>
            Potwierdź hasło
            <input 
              type="password" 
              value={confirmPassword} 
              onChange={(e) => setConfirmPassword(e.target.value)} 
              placeholder="Powtórz hasło"
              autoComplete="new-password"
            />
          </label>
          <button type="submit" disabled={loading}>
            {loading ? "Tworzenie konta..." : "Utwórz konto"}
          </button>
          {error && <p className="error-msg">{error}</p>}
          {message && <p className="success-msg">{message}</p>}
        </form>
        <div className="auth-links">
          <p>Masz już konto? <Link to="/">Zaloguj się</Link></p>
        </div>
      </div>
    </div>
  );
}
