import axios from "axios";
import { getCookie } from "../utils/csrf";

export const api = axios.create({
  baseURL: "/api/v1",
  withCredentials: true
});

export function setCsrfToken(token: string) {
  api.defaults.headers.common["X-CSRF-Token"] = token;
}

const existing = getCookie("csrf_token");
if (existing) {
  setCsrfToken(existing);
}
