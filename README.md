# MyDNS

Alternative locale à Pi-hole / AdGuard Home — serveur DNS filtrant self-hosted pour homelab.

## Stack

- **Backend** : Rust + axum + moteur DNS intégré (UDP/TCP port 53)
- **Frontend** : React + Vite + Tailwind v4 + shadcn/ui
- **Base de données** : SQLite intégré, ou PostgreSQL / MongoDB externes
- **Déploiement** : Docker Compose

## Démarrage rapide (développement)

### Prérequis

- [Node.js](https://nodejs.org) ≥ 20 (22 LTS recommandé)
- [pnpm](https://pnpm.io/installation) 12
- MongoDB (local ou Docker), pour le backend Node seulement

pnpm installe aussi la toolchain Rust et les crates : `rustup` n'est pas nécessaire.

### Commandes

```bash
pnpm install
pnpm build          # shared, frontend et backend Node
pnpm typecheck
pnpm dev:all        # backend Node (port 3000) + frontend (port 5173)
```

Le backend Rust (`apps/backend-rs`) remplace le backend Node avec la même API et la même interface. Voir [docs/architecture.md](docs/architecture.md).

```bash
pnpm rust:check
pnpm rust:test
pnpm rust:test:db    # tests de stockage sur SQLite, PostgreSQL et MongoDB (Docker)
pnpm rust:lint
pnpm rust:build
pnpm rust:parity     # compare les réponses des backends Node et Rust (Docker)
pnpm test:e2e        # les 9 pages dans un navigateur, sur le backend Rust
DATA_DIR=./data DNS_PORT=5353 pnpm rust:dev   # interface sur le port 3000 après pnpm build
```

## Production

```bash
cd deploy
docker compose up -d --build
```

Interface : http://localhost:3000  
Identifiants par défaut : `admin` / `changeme`

Installation sur un Raspberry Pi, avec Docker ou systemd : [docs/raspberry-pi.md](docs/raspberry-pi.md).

## Architecture

- Moteur DNS en mémoire (blocklists, cache, filtrage)
- API REST + WebSocket temps réel
- Logs DNS écrits par lots, sans ralentir les réponses
- SPA React servie par le même processus

Détails et différences avec le backend Node : [docs/architecture.md](docs/architecture.md). Comparaison des performances : [docs/benchmarks.md](docs/benchmarks.md).

## Configuration

| Variable | Défaut | Description |
|----------|--------|-------------|
| `ADMIN_USERNAME` | `admin` | Identifiant admin |
| `ADMIN_PASSWORD` | `changeme` | Mot de passe admin |
| `JWT_SECRET` | `dev-secret-change-me` | Secret sessions, à changer |
| `DNS_PORT` | `53` (Node : `5353`) | Port DNS |
| `DNS_BIND` | `0.0.0.0` | Adresse d'écoute DNS |
| `HTTP_PORT` | `3000` | Port interface web |
| `DATA_DIR` | `/data` (Node : `./data`) | Dossier des données |
| `MONGODB_URI` | `mongodb://localhost:27017/mydns` | Connexion MongoDB |

Backend Rust uniquement (Node n'utilise que MongoDB) :

| Variable | Défaut | Description |
|----------|--------|-------------|
| `DB_BACKEND` | `sqlite` | `sqlite`, `postgres` ou `mongodb` |
| `DATABASE_URL` | — | Connexion PostgreSQL, obligatoire avec `postgres` |
| `FRONTEND_DIR` | `apps/frontend/dist` | Dossier de l'interface compilée |
| `RUST_LOG` | `info` | Niveau de logs |
