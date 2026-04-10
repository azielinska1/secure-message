import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useState } from "react";

type LayoutProps = {
  children: React.ReactNode;
  showNav?: boolean;
};

export default function Layout({ children, showNav = true }: LayoutProps) {
  const navigate = useNavigate();
  const { logout, username, isLoggedIn, keys, keysLost, regenerateKeys } = useAuth();
  const [showRegenerateDialog, setShowRegenerateDialog] = useState(false);
  const [regeneratePassword, setRegeneratePassword] = useState("");
  const [regenerateError, setRegenerateError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const handleRegenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegenerateError(null);
    setRegenerating(true);
    
    const result = await regenerateKeys(regeneratePassword);
    
    if (result.success) {
      setShowRegenerateDialog(false);
      setRegeneratePassword("");
    } else {
      setRegenerateError(result.error || "Błąd regeneracji kluczy");
    }
    setRegenerating(false);
  };

  return (
    <div className="app-container">
      {showNav && (
        <nav className="main-nav">
          <div className="nav-brand">SecureMessenger</div>
          <div className="nav-links">
            <Link to="/inbox">Skrzynka</Link>
            <Link to="/sent">Wysłane</Link>
            <Link to="/compose">Nowa wiadomość</Link>
            {isLoggedIn && (
              <span style={{color: '#888', fontSize: '0.9rem', marginLeft: '1rem'}}>
                {username}
              </span>
            )}
            <button onClick={handleLogout} className="logout-btn">Wyloguj</button>
          </div>
        </nav>
      )}
      <main className="main-content">
        {keysLost && (
          <div className="card" style={{background: '#f8d7da', border: '1px solid #f5c6cb', marginBottom: '1rem'}}>
            <p style={{margin: 0, color: '#721c24', marginBottom: '0.5rem'}}>
              <strong>⚠️ Klucze szyfrowania utracone!</strong>
            </p>
            <p style={{margin: 0, color: '#721c24', fontSize: '0.9rem'}}>
              Lokalne klucze szyfrowania nie zostały znalezione. Nie będziesz mógł odszyfrować starych wiadomości.
              Możesz wygenerować nowe klucze, ale utracisz dostęp do wcześniej otrzymanych wiadomości.
            </p>
            <button 
              className="btn-primary" 
              style={{marginTop: '1rem'}}
              onClick={() => setShowRegenerateDialog(true)}
            >
              Wygeneruj nowe klucze
            </button>
          </div>
        )}
        
        {showRegenerateDialog && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}>
            <div className="card" style={{maxWidth: '400px', margin: '0 auto'}}>
              <h3>Regeneracja kluczy</h3>
              <p style={{color: '#856404', background: '#fff3cd', padding: '0.75rem', borderRadius: '4px'}}>
                ⚠️ <strong>Uwaga!</strong> Regeneracja kluczy spowoduje utratę dostępu do wszystkich wcześniej otrzymanych wiadomości.
              </p>
              <form onSubmit={handleRegenerate}>
                <label>
                  Podaj swoje hasło:
                  <input
                    type="password"
                    value={regeneratePassword}
                    onChange={(e) => setRegeneratePassword(e.target.value)}
                    required
                    autoFocus
                  />
                </label>
                {regenerateError && <p className="error-msg">{regenerateError}</p>}
                <div style={{display: 'flex', gap: '0.5rem', marginTop: '1rem'}}>
                  <button type="submit" className="btn-primary" disabled={regenerating}>
                    {regenerating ? "Generowanie..." : "Wygeneruj nowe klucze"}
                  </button>
                  <button 
                    type="button" 
                    className="btn-secondary"
                    onClick={() => {
                      setShowRegenerateDialog(false);
                      setRegeneratePassword("");
                      setRegenerateError(null);
                    }}
                  >
                    Anuluj
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        
        {children}
      </main>
    </div>
  );
}
