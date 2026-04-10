import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import Layout from "../components/Layout";

type SentItem = {
  message_id: string;
  sender_id: string;
  recipients: string[];
  created_at: string | null;
};

export default function SentPage() {
  const [items, setItems] = useState<SentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSent = async () => {
    try {
      const res = await api.get("/messages/sent");
      setItems(res.data.messages || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSent();
  }, []);

  return (
    <Layout>
      <div className="page-header">
        <h1>Wysłane</h1>
        <Link to="/compose" className="btn-primary" style={{padding: '0.75rem 1.5rem', borderRadius: '4px', textDecoration: 'none'}}>+ Nowa wiadomość</Link>
      </div>
      
      {loading ? (
        <p>Ładowanie...</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"></div>
          <p>Brak wysłanych wiadomości</p>
          <p style={{marginTop: '1rem'}}>
            <Link to="/compose">Wyślij pierwszą wiadomość</Link>
          </p>
        </div>
      ) : (
        <ul className="inbox-list">
          {items.map((item) => (
            <li key={item.message_id} className="inbox-item">
              <div className="inbox-item-info">
                <div className="sender">Do: {item.recipients.join(", ")}</div>
                <div className="date">{item.created_at ? new Date(item.created_at).toLocaleString('pl-PL') : '-'}</div>
              </div>
              <div className="inbox-item-actions">
                <Link to={`/messages/sent/${item.message_id}`} className="btn-primary">Podgląd</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}
