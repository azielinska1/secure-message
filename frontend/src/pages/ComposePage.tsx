import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { encryptMessage } from "../crypto/e2ee";
import { loadPublicKeys } from "../crypto/keyring";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/Layout";

type RecipientLookup = {
  user_id: string;
  public_key_x25519: string;
  public_key_ed25519: string;
};

type UserSuggestion = {
  username: string;
  has_keys: boolean;
};

export default function ComposePage() {
  const { keys, username } = useAuth();
  const [recipientUsername, setRecipientUsername] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Search for users as they type
  useEffect(() => {
    const searchUsers = async () => {
      if (recipientUsername.length < 2) {
        setSuggestions([]);
        return;
      }
      try {
        const res = await api.get<{ users: UserSuggestion[] }>(`/keys/search/${recipientUsername}`);
        setSuggestions(res.data.users);
      } catch {
        setSuggestions([]);
      }
    };

    const debounce = setTimeout(searchUsers, 200);
    return () => clearTimeout(debounce);
  }, [recipientUsername]);

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectSuggestion = (user: UserSuggestion) => {
    setRecipientUsername(user.username);
    setShowSuggestions(false);
    setSuggestions([]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setError(null);
    setSending(true);

    try {
      if (!keys || !username) {
        setError("Klucze E2EE nie są odblokowane. Zaloguj się ponownie.");
        setSending(false);
        return;
      }

      // Auto-publish keys if not yet published
      const pubKeys = await loadPublicKeys(username);
      if (pubKeys) {
        try {
          await api.post("/keys/publish", {
            public_key_x25519: pubKeys.publicKeyX25519,
            public_key_ed25519: pubKeys.publicKeyEd25519,
          });
        } catch {
          // Ignore if already published
        }
      }

      let recipient: RecipientLookup;
      try {
        const recipientRes = await api.get<RecipientLookup>(`/keys/${recipientUsername}`);
        recipient = recipientRes.data;
      } catch (err: any) {
        if (err.response?.status === 404) {
          setError(`Użytkownik "${recipientUsername}" nie istnieje.`);
        } else {
          setError("Nie można znaleźć odbiorcy. Sprawdź poprawność loginu.");
        }
        setSending(false);
        return;
      }
      
      if (!recipient.public_key_x25519) {
        setError(`Użytkownik "${recipientUsername}" nie ma jeszcze skonfigurowanego szyfrowania. Poproś go, aby się zalogował.`);
        setSending(false);
        return;
      }

      const pkg = await encryptMessage(
        message,
        files,
        keys,
        [{ recipientId: recipient.user_id, publicKeyX25519B64: recipient.public_key_x25519 }]
      );

      await api.post("/messages/send", {
        ciphertext: pkg.ciphertextB64,
        nonce: pkg.nonceB64,
        signature: pkg.signatureB64,
        recipients: pkg.recipients.map((r) => ({ recipient_id: r.recipientId, envelope: r.envelopeB64 })),
        attachments: pkg.attachments.map((att) => ({
          filename_enc: att.filenameEncB64,
          ciphertext: att.ciphertextB64,
          nonce: att.nonceB64,
          hash: att.hashHex,
          size_bytes: att.sizeBytes
        }))
      });

      setStatus("Wiadomość wysłana! Przekierowuję...");
      setTimeout(() => navigate("/inbox"), 2000);
    } catch (err: any) {
      setError(err.response?.data?.error || "Błąd wysyłania wiadomości");
    } finally {
      setSending(false);
    }
  };

  return (
    <Layout>
      <div className="page-header">
        <h1>Nowa wiadomość</h1>
      </div>
      
      <div className="card">
        <form onSubmit={submit}>
          <div className="form-group recipient-field" ref={suggestionsRef}>
            <label>Login odbiorcy</label>
            <input 
              value={recipientUsername} 
              onChange={(e) => {
                setRecipientUsername(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              placeholder="Zacznij pisać nazwę użytkownika..."
              required
              autoComplete="off"
            />
            {showSuggestions && suggestions.length > 0 && (
              <div className="suggestions-dropdown">
                {suggestions.map((user) => (
                  <div 
                    key={user.username}
                    className={`suggestion-item ${!user.has_keys ? 'no-keys' : ''}`}
                    onClick={() => selectSuggestion(user)}
                  >
                    <span className="suggestion-username">{user.username}</span>
                    {!user.has_keys && <span className="suggestion-warning">⚠️ brak kluczy</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="form-group">
            <label>Treść wiadomości</label>
            <textarea 
              value={message} 
              onChange={(e) => setMessage(e.target.value)} 
              placeholder="Napisz zaszyfrowaną wiadomość..."
              required
            />
          </div>
          <div className="form-group">
            <label>Załączniki (opcjonalnie)</label>
            <input 
              type="file" 
              multiple 
              onChange={(e) => setFiles(Array.from(e.target.files || []))} 
            />
            {files.length > 0 && (
              <p style={{marginTop: '0.5rem', color: '#888'}}>
                Wybrano: {files.map(f => f.name).join(", ")}
              </p>
            )}
          </div>
          <button 
            type="submit" 
            className="btn-primary" 
            disabled={sending} 
            style={{width: '100%', padding: '1rem', fontSize: '1rem'}}
          >
            {sending ? "Wysyłanie..." : "Wyślij wiadomość"}
          </button>
          {error && <p className="error-msg" style={{marginTop: '1rem'}}>{error}</p>}
          {status && <p className="success-msg" style={{marginTop: '1rem'}}>{status}</p>}
        </form>
      </div>
    </Layout>
  );
}
