import { Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import InboxPage from "./pages/InboxPage";
import SentPage from "./pages/SentPage";
import KeysPage from "./pages/KeysPage";
import ComposePage from "./pages/ComposePage";
import MessagePage from "./pages/MessagePage";
import TwoFaSetupPage from "./pages/TwoFaSetupPage";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/sent" element={<SentPage />} />
        <Route path="/keys" element={<KeysPage />} />
        <Route path="/compose" element={<ComposePage />} />
        <Route path="/messages/:id" element={<MessagePage />} />
        <Route path="/messages/sent/:id" element={<MessagePage />} />
        <Route path="/2fa-setup" element={<TwoFaSetupPage />} />
      </Routes>
    </AuthProvider>
  );
}
