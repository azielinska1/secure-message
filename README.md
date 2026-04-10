# SecureMailLite

Minimalna aplikacja webowa do wymiany zaszyfrowanych wiadomości z podpisem cyfrowym oraz integralnymi załącznikami.

## Uruchomienie (Docker)

1) Skopiuj pliki env:
- `infra/env/backend.env.example` → `infra/env/backend.env`
- `infra/env/db.env.example` → `infra/env/db.env`

2) Uzupełnij co najmniej:
- `DATABASE_URL`
- `FLASK_SECRET_KEY`
- `SERVER_MASTER_KEY`

3) Certyfikaty TLS (dev):

Wygeneruj self-signed certy i umieść w `infra/nginx/certs/` jako `fullchain.pem` i `privkey.pem`.

4) Start:

- `docker compose up --build`

Aplikacja będzie dostępna pod `https://localhost:8443`.

## E2EE (WebCrypto + libsodium-wrappers)
Warstwa kryptograficzna korzysta z libsodium-wrappers (X25519, Ed25519, AEAD) zgodnie z instrukcją. Prywatne klucze są szyfrowane lokalnie hasłem (Argon2id) i zapisywane w IndexedDB.

### Minimalny flow
1) Rejestracja i logowanie.
2) Wejście w `/keys`, wygenerowanie kluczy i publikacja.
3) Wejście w `/compose` i wysłanie wiadomości.
4) Odbiór w `/inbox` i odszyfrowanie w widoku wiadomości.
