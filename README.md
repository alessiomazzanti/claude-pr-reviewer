# 🤖 Claude GitHub App — Code Review

Una GitHub App che ti permette di richiedere una code review AI scrivendo `/claude review` in qualsiasi commento di una PR.

---

## Come funziona

1. Apri (o vai su) una Pull Request
2. Scrivi `/claude review` in un commento
3. Claude analizza il diff e risponde con una review dettagliata

---

## Setup completo

### 1. Crea la GitHub App

1. Vai su **GitHub → Settings → Developer Settings → GitHub Apps → New GitHub App**
2. Compila:
   - **Name**: `Claude Code Review` (o qualsiasi nome)
   - **Homepage URL**: `https://github.com` (placeholder va bene)
   - **Webhook URL**: `https://TUO-DOMINIO/webhook` (vedi step 3)
   - **Webhook Secret**: genera una stringa random (es. `openssl rand -hex 20`)
3. **Permissions**:
   - `Pull requests`: Read & Write
   - `Issues`: Read & Write (per i commenti)
   - `Contents`: Read
4. **Subscribe to events**:
   - ✅ `Issue comment`
5. Clicca **Create GitHub App**
6. Nella pagina dell'app appena creata:
   - Copia l'**App ID**
   - Clicca **Generate a private key** e scarica il file `.pem`

### 2. Installa la App sul tuo repo

- Dalla pagina della GitHub App → **Install App** → seleziona il repo

### 3. Deploy su Railway

1. Crea un account su [railway.app](https://railway.app)
2. Crea un nuovo progetto → **Deploy from GitHub repo**
3. Collega questo repository
4. Vai su **Variables** e aggiungi:

```
ANTHROPIC_API_KEY        = sk-ant-...
GITHUB_APP_ID            = 123456
GITHUB_WEBHOOK_SECRET    = il_secret_che_hai_scelto
GITHUB_PRIVATE_KEY       = (contenuto del file .pem, con \n al posto degli a capo)
PORT                     = 3000
```

> **Tip per la private key**: apri il `.pem` e sostituisci ogni newline con `\n` letterale.
> Su Mac/Linux: `awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' chiave.pem`

5. Railway ti darà un URL tipo `https://xxx.railway.app` — usalo come **Webhook URL** nella GitHub App (step 1)

### 4. Aggiorna il Webhook URL

- Torna su GitHub → la tua GitHub App → **Edit** → aggiorna il **Webhook URL** con quello di Railway

---

## Sviluppo locale (con ngrok)

```bash
npm install
cp .env.example .env
# compila .env con le tue credenziali

npm run dev

# in un altro terminale
ngrok http 3000
# usa l'URL https di ngrok come Webhook URL nella GitHub App
```

---

## Struttura del progetto

```
claude-github-app/
├── src/
│   └── index.js        # Server principale
├── .env.example        # Template variabili d'ambiente
├── .gitignore
├── package.json
└── README.md
```

---

## Variabili d'ambiente

| Variabile | Descrizione |
|---|---|
| `ANTHROPIC_API_KEY` | API key di Anthropic |
| `GITHUB_APP_ID` | ID della tua GitHub App |
| `GITHUB_WEBHOOK_SECRET` | Secret scelto durante la creazione |
| `GITHUB_PRIVATE_KEY` | Contenuto del file `.pem` con `\n` escaped |
| `PORT` | Porta del server (default: 3000) |
