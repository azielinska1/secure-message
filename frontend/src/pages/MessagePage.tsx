import { useEffect, useState } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import { api } from "../api/client";
import { decryptMessage, decryptAttachment } from "../crypto/e2ee";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/Layout";

type MessagePayload = {
  message_id: string;
  sender_id: string;
  sender_username: string;
  recipient_id?: string;
  is_sender?: boolean;
  recipients?: { recipient_id: string; username: string }[];
  ciphertext: string;
  nonce: string;
  signature: string;
  envelope?: string;
  attachments: { id: string; filename_enc: string; nonce: string; hash: string; size_bytes: number }[];
};

type SenderKeys = {
  public_key_x25519: string;
  public_key_ed25519: string;
};

export default function MessagePage() {
  const { id } = useParams();
  const { keys } = useAuth();
  const location = useLocation();
  const isSentView = location.pathname.includes('/sent/');
  const [message, setMessage] = useState<MessagePayload | null>(null);
  const [plaintext, setPlaintext] = useState<string | null>(null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [messageKey, setMessageKey] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.get<MessagePayload>(`/messages/${id}`)
      .then((res) => setMessage(res.data))
      .catch((err) => setLoadError(err.response?.data?.error || "Nie można załadować wiadomości"));
  }, [id]);

  // Automatycznie deszyfruj gdy mamy wiadomość, klucze i envelope (odbiorca)
  useEffect(() => {
    if (message && keys && message.envelope && !plaintext && !decrypting && !error) {
      decryptMessageContent();
    }
  }, [message, keys]);

  const decryptMessageContent = async () => {
    if (!message || !keys || !message.envelope || !message.recipient_id) return;
    setError(null);
    setDecrypting(true);
    try {
      const senderKeysRes = await api.get<SenderKeys>(`/keys/${message.sender_id}`);
      const senderKeys = senderKeysRes.data;

      const result = await decryptMessage(
        message.ciphertext,
        message.nonce,
        message.envelope,
        message.attachments,
        message.signature,
        senderKeys.public_key_ed25519,
        senderKeys.public_key_x25519,
        keys,
        message.recipient_id
      );

      setPlaintext(result.plaintext);
      setVerified(result.verified);
      setMessageKey(result.messageKey);
    } catch (err: any) {
      setError("Błąd deszyfrowania: " + (err.message || "Nieznany błąd"));
    } finally {
      setDecrypting(false);
    }
  };

  const downloadAttachment = async (index: number) => {
    if (!message || !messageKey) return;
    const att = message.attachments[index];
    try {
      const res = await api.get(`/attachments/${att.id}/download`);
      const { filename, data } = await decryptAttachment(
        res.data.ciphertext,
        res.data.nonce,
        att.filename_enc,
        messageKey,
        index
      );

      const blob = new Blob([data]);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError("Błąd podczas pobierania załącznika");
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  if (loadError) {
    return (
      <Layout>
        <div className="card" style={{textAlign: 'center'}}>
          <p className="error-msg">{loadError}</p>
          <Link to="/inbox" className="btn-secondary" style={{marginTop: '1rem', display: 'inline-block'}}>← Wróć do skrzynki</Link>
        </div>
      </Layout>
    );
  }

  if (!message) {
    return (
      <Layout>
        <div className="card" style={{textAlign: 'center'}}>
          <p>⏳ Ładowanie wiadomości...</p>
        </div>
      </Layout>
    );
  }

  if (!keys) {
    return (
      <Layout>
        <div className="page-header">
          <h1>📨 Wiadomość</h1>
          <Link to="/inbox" className="btn-secondary">← Wróć do skrzynki</Link>
        </div>
        <div className="card" style={{background: '#fff3cd', border: '1px solid #ffc107'}}>
          <p style={{margin: 0, color: '#856404'}}>
            ⚠️ Klucze E2EE nie są odblokowane. Zaloguj się ponownie, aby odszyfrować wiadomość.
          </p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="page-header">
        <h1>{message.is_sender ? "📤 Wysłana wiadomość" : "📨 Wiadomość"}</h1>
        <Link to={message.is_sender ? "/sent" : "/inbox"} className="btn-secondary">
          ← Wróć do {message.is_sender ? "wysłanych" : "skrzynki"}
        </Link>
      </div>

      {/* Wysłana wiadomość - brak możliwości odszyfrowania */}
      {message.is_sender && !message.envelope && (
        <div className="card">
          <h2 style={{marginBottom: '1rem'}}>📄 Informacje o wiadomości</h2>
          <div style={{background: '#1a1a2e', padding: '1.5rem', borderRadius: '8px'}}>
            <p style={{color: '#888', marginBottom: '0.5rem'}}>
              <strong>Do:</strong> {message.recipients?.map(r => r.username).join(", ")}
            </p>
            <p style={{color: '#888', marginBottom: '0.5rem'}}>
              <strong>Załączniki:</strong> {message.attachments.length}
            </p>
            <p style={{color: '#666', fontSize: '0.85rem', marginTop: '1rem', fontStyle: 'italic'}}>
              Treść wiadomości jest zaszyfrowana end-to-end i może być odczytana tylko przez odbiorców.
            </p>
          </div>
        </div>
      )}

      {/* Deszyfrowanie tylko dla odbiorców */}
      {message.envelope && decrypting && (
        <div className="card" style={{textAlign: 'center'}}>
          <p>🔓 Deszyfrowanie wiadomości...</p>
        </div>
      )}

      {message.envelope && error && (
        <div className="card">
          <p className="error-msg">{error}</p>
          <button 
            onClick={decryptMessageContent} 
            className="btn-primary" 
            style={{marginTop: '1rem'}}
          >
            🔄 Spróbuj ponownie
          </button>
        </div>
      )}

      {plaintext && (
        <>
          <div className="card">
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem'}}>
              <h2>📄 Treść wiadomości</h2>
              <span style={{
                padding: '0.25rem 0.75rem',
                borderRadius: '20px',
                fontSize: '0.8rem',
                background: verified ? '#0a3d0a' : '#4d0000',
                color: verified ? '#0f0' : '#f00'
              }}>
                {verified ? "Podpis zweryfikowany" : "Podpis niepoprawny"}
              </span>
            </div>
            <div style={{background: '#1a1a2e', padding: '1.5rem', borderRadius: '8px', whiteSpace: 'pre-wrap'}}>
              {plaintext}
            </div>
            <p style={{color: '#666', fontSize: '0.85rem', marginTop: '1rem'}}>
              Od: <strong>{message.sender_username}</strong>
            </p>
          </div>

          {message.attachments.length > 0 && (
            <div className="card" style={{marginTop: '1.5rem'}}>
              <h2 style={{marginBottom: '1rem'}}>Załączniki ({message.attachments.length})</h2>
              <ul style={{listStyle: 'none', padding: 0}}>
                {message.attachments.map((att, index) => (
                  <li key={att.id} style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem',
                    background: '#1a1a2e',
                    borderRadius: '8px',
                    marginBottom: '0.5rem'
                  }}>
                    <span style={{color: '#888'}}>
                      📄 Załącznik #{index + 1} ({formatBytes(att.size_bytes)})
                    </span>
                    <button 
                      onClick={() => downloadAttachment(index)} 
                      className="btn-secondary"
                      style={{padding: '0.5rem 1rem'}}
                    >
                      ⬇️ Pobierz
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Layout>
  );
}
