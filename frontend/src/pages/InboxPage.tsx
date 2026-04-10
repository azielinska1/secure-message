import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import Layout from "../components/Layout";

type InboxItem = {
  message_id: string;
  recipient_id: string;
  sender_id: string;
  sender_username: string;
  created_at: string | null;
  is_read: boolean;
  read_at: string | null;
};

export default function InboxPage() {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInbox = async () => {
    try {
      const res = await api.get("/messages/inbox");
      setItems(res.data.messages || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const markRead = async (id: string) => {
    await api.post(`/messages/${id}/read`);
    await loadInbox();
  };

  const deleteMessage = async (id: string) => {
    if (confirm("Na pewno usunąć tę wiadomość?")) {
      await api.delete(`/messages/${id}`);
      await loadInbox();
    }
  };

  useEffect(() => {
    loadInbox();
  }, []);

  return (
    <Layout>
      <div className="page-header">
        <h1>Skrzynka odbiorcza</h1>
        <Link to="/compose" className="btn-primary" style={{padding: '0.75rem 1.5rem', borderRadius: '4px', textDecoration: 'none'}}>+ Nowa wiadomość</Link>
      </div>
      
      {loading ? (
        <p>Ładowanie...</p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"></div>
          <p>Brak wiadomości</p>
          <p style={{marginTop: '1rem'}}>
            <Link to="/compose">Wyślij pierwszą wiadomość</Link>
          </p>
        </div>
      ) : (
        <ul className="inbox-list">
          {items.map((item) => (
            <li key={item.message_id} className={`inbox-item ${!item.is_read ? 'unread' : ''}`}>
              <div className="inbox-item-info">
                <div className="sender">Od: {item.sender_username}</div>
                <div className="date">{item.created_at ? new Date(item.created_at).toLocaleString('pl-PL') : '-'}</div>
                {!item.is_read && <span style={{color: '#e94560', fontSize: '0.85rem'}}>Nowa</span>}
              </div>
              <div className="inbox-item-actions">
                <Link to={`/messages/${item.message_id}`} className="btn-primary">Otwórz</Link>
                {!item.is_read && (
                  <button onClick={() => markRead(item.message_id)} className="btn-secondary">Oznacz jako odczytane</button>
                )}
                <button onClick={() => deleteMessage(item.message_id)} className="btn-danger">Usuń</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}
