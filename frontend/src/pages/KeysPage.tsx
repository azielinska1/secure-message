import { useState } from "react";
import { api } from "../api/client";
import { generateAndStoreKeyPairs, loadPublicKeys } from "../crypto/keyring";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/Layout";

export default function KeysPage() {
  const { keys, keysPublished, username, refreshKeys } = useAuth();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showRegenerate, setShowRegenerate] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  const regenerateKeys = async () => {
    if (!username || !newPassword) {
      setError("Podaj nowe hasło do ochrony kluczy");
      return;
    }
    setStatus(null);
    setError(null);
    setLoading(true);
    try {
      const newKeys = await generateAndStoreKeyPairs(username, newPassword);
      
      await api.post("/keys/publish", {
        public_key_x25519: newKeys.publicKeyX25519,
        public_key_ed25519: newKeys.publicKeyEd25519
      });
      
      // Odśwież klucze w kontekście (użytkownik musi się przelogować)
      setStatus("Nowe klucze zostały wygenerowane i opublikowane! Zaloguj się ponownie, aby je użyć.");
      setShowRegenerate(false);
      setNewPassword("");
    } catch (err: any) {
      setError("Błąd podczas generowania kluczy: " + (err.message || err.response?.data?.error));
    } finally {
      setLoading(false);
    }
  };

  const publishExistingKeys = async () => {
    if (!username) return;
    setStatus(null);
    setError(null);
    setLoading(true);
    try {
      const pubKeys = await loadPublicKeys(username);
      if (!pubKeys) {
        setError("Brak kluczy w przeglądarce.");
        return;
      }
      await api.post("/keys/publish", {
        public_key_x25519: pubKeys.publicKeyX25519,
        public_key_ed25519: pubKeys.publicKeyEd25519
      });
      setStatus("Klucze publiczne zostały opublikowane na serwerze!");
      refreshKeys(); // Odśwież status w kontekście
    } catch (err: any) {
      setError(err.response?.data?.error || "Błąd podczas publikowania kluczy");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="page-header">
        <h1>Zarządzanie kluczami E2EE</h1>
      </div>
      
      <div className="card" style={{marginBottom: '1.5rem'}}>
        <h2 style={{marginBottom: '1rem', color: '#0af'}}>ℹ️ Jak to działa?</h2>
        <p style={{color: '#aaa', lineHeight: '1.6'}}>
          Szyfrowanie End-to-End (E2EE) zapewnia, że tylko Ty i odbiorca możecie odczytać wiadomości. 
          Klucze prywatne są przechowywane lokalnie w Twojej przeglądarce i nigdy nie opuszczają urządzenia.
        </p>
        <p style={{color: '#aaa', marginTop: '1rem', lineHeight: '1.6'}}>
          <strong>Uwaga:</strong> Klucze są automatycznie generowane przy rejestracji i odblokowywane przy logowaniu.
          Używane jest to samo hasło co do konta.
        </p>
      </div>

      {/* Status kluczy */}
      <div className="card" style={{marginBottom: '1.5rem'}}>
        <h2 style={{marginBottom: '1rem'}}>📊 Status kluczy</h2>
        
        <div style={{display: 'flex', gap: '2rem', flexWrap: 'wrap'}}>
          <div style={{flex: 1, minWidth: '200px'}}>
            <p style={{color: '#888', marginBottom: '0.5rem'}}>Klucze lokalne:</p>
            <span style={{
              padding: '0.5rem 1rem',
              borderRadius: '20px',
              background: keys ? '#0a3d0a' : '#4d0000',
              color: keys ? '#0f0' : '#f00'
            }}>
              {keys ? "Odblokowane" : "Brak lub zablokowane"}
            </span>
          </div>
          
          <div style={{flex: 1, minWidth: '200px'}}>
            <p style={{color: '#888', marginBottom: '0.5rem'}}>Klucze na serwerze:</p>
            <span style={{
              padding: '0.5rem 1rem',
              borderRadius: '20px',
              background: keysPublished ? '#0a3d0a' : '#4d4d00',
              color: keysPublished ? '#0f0' : '#ff0'
            }}>
              {keysPublished ? "Opublikowane" : "Nie opublikowane"}
            </span>
          </div>
        </div>

        {keys && (
          <div style={{marginTop: '1.5rem', padding: '1rem', background: '#1a1a2e', borderRadius: '8px'}}>
            <p style={{color: '#888', fontSize: '0.9rem', marginBottom: '0.5rem'}}>Twój klucz publiczny X25519:</p>
            <code style={{color: '#0f0', wordBreak: 'break-all', fontSize: '0.8rem'}}>{keys.publicKeyX25519}</code>
          </div>
        )}

        {!keysPublished && keys && (
          <button 
            onClick={publishExistingKeys} 
            className="btn-primary" 
            disabled={loading}
            style={{marginTop: '1rem'}}
          >
            {loading ? "Publikowanie..." : "📤 Opublikuj klucze na serwerze"}
          </button>
        )}
      </div>

      {/* Regeneracja kluczy */}
      <div className="card">
        <h2 style={{marginBottom: '1rem'}}>🔄 Regeneracja kluczy</h2>
        <p style={{color: '#f88', marginBottom: '1rem'}}>
          ⚠️ <strong>Uwaga:</strong> Regeneracja kluczy sprawi, że nie będziesz mógł odczytać starych wiadomości 
          zaszyfrowanych poprzednimi kluczami!
        </p>
        
        {!showRegenerate ? (
          <button 
            onClick={() => setShowRegenerate(true)} 
            className="btn-secondary"
          >
            🔧 Chcę wygenerować nowe klucze
          </button>
        ) : (
          <div>
            <div className="form-group">
              <label>Nowe hasło do ochrony kluczy</label>
              <input 
                type="password" 
                value={newPassword} 
                onChange={(e) => setNewPassword(e.target.value)} 
                placeholder="Nowe silne hasło"
              />
            </div>
            <div style={{display: 'flex', gap: '1rem'}}>
              <button 
                onClick={regenerateKeys} 
                className="btn-primary" 
                disabled={loading || !newPassword}
              >
                {loading ? "Generowanie..." : "🔧 Generuj nowe klucze"}
              </button>
              <button 
                onClick={() => {setShowRegenerate(false); setNewPassword("");}} 
                className="btn-secondary"
              >
                Anuluj
              </button>
            </div>
          </div>
        )}
        
        {error && <p className="error-msg" style={{marginTop: '1rem'}}>{error}</p>}
        {status && <p className="success-msg" style={{marginTop: '1rem'}}>{status}</p>}
      </div>
    </Layout>
  );
}
