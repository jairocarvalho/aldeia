# Aldeia Trade Bazaar Monitor

Monitor local do [Trade Bazaar](https://aldeiaonline.com/tradebazaar.php) com dashboard, várias regras simultâneas, lista ao vivo de matches e alertas desktop (som opcional no Windows).

## Requisitos

- Node.js 20+
- Windows (notificações + beep testados no Windows; o restante funciona em qualquer OS)

## Instalação

```bash
npm install
cp .env.example .env
```

Defina **`DASHBOARD_PASSWORD`** no `.env` na raiz do projeto (senha única para abrir a dashboard; não vai para o git). O servidor lê esse arquivo na subida. Se a senha mudar, reinicie o processo — todas as sessões abertas precisam fazer login de novo.

Na VPS, configure a mesma variável no unit do systemd (ou equivalente). Com HTTPS, defina também `COOKIE_SECURE=1`.

## Desenvolvimento (recomendado)

Sobe API + worker na porta **3847** e o dashboard Vite em **http://localhost:5173** (proxy `/api` → servidor):

```bash
npm run dev
```

Abra **http://localhost:5173** no navegador e informe a senha da dashboard.

## Produção local (um processo)

```bash
npm run build
npm run start
```

Defina `SERVE_WEB=1` (já incluído no script `start` da raiz) para servir o build do dashboard em `http://127.0.0.1:3847`.

## Comandos úteis

| Comando | Descrição |
|---------|-----------|
| `npm run once` | Um fetch no site, imprime matches no terminal |
| `npm run test -w @aldeia-trader/server` | Teste do parser (com fixture opcional) |

## Dashboard

- **Matches ativos**: listagens que batem com alguma regra no último ciclo (atualização via SSE).
- **Regras**: crie quantas regras quiser (categoria do site, texto no nome, limite total ou unitário).
- **Configurações**: liga/desliga som Windows e notificação desktop; ajusta intervalo de polling e jitter.

## Categorias (`bazaarType`)

`all`, `runes`, `ammo`, `bags`, `weapons`, `armors`, `shields`, `helmets_legs`, `amulets`, `rings`, `boots`, `gold`, `others` — mesmas abas do site.

## Polling e bloqueio

- Padrão: ~75s + jitter; uma requisição por categoria (`type`) usada nas regras ativas.
- Paginação para quando ainda há chance de match (early-exit quando os preços da página passam do limite).
- Backoff automático em HTTP 403/429.
- **Não** use intervalo &lt; 30s sem necessidade.

## Cloudflare

Se aparecer erro de desafio CF, copie o cookie do navegador (ex.: `cf_clearance=...`) e exporte:

```bash
set BAZAAR_COOKIE=cf_clearance=SEU_VALOR; outros=...
npm run dev
```

Ou crie um arquivo `.env` e carregue com sua ferramenta preferida (o servidor lê `process.env.BAZAAR_COOKIE`).

## Biblioteca de imagens

Sprites vêm de `https://aldeiaonline.com/layout/images/bazaar/items/<id>.png`, indexados no SQLite (`item_images`) ao varrer o bazaar.

- Cada poll atualiza entradas dos listings vistos.
- Na primeira subida (ou poucas entradas), o servidor dispara um sync em background.
- Manual: `npm run sync-images` ou **POST** `/api/images/sync` (botão em Configurações na UI).

Na tabela de matches, a coluna **Regra** mostra o ícone do item.

## Dados

SQLite em `data/aldeia-trader.db` (regras, settings, matches, enemy list, **scan/alts**, PZ lock, dedup de alertas, biblioteca de imagens).

O arquivo **não** vai para o git (`data/*.db`). Na VPS o banco fica em `data/` no diretório do app (ou em `ALDEIA_DATA_DIR` se definido). **Nunca apague** `aldeia-trader.db` no deploy.

O SQLite usa modo **WAL** (`-wal` / `-shm`). Não remova esses arquivos manualmente — isso pode apagar dados que ainda não foram mesclados no `.db` principal.

## Deploy na VPS

Use o script (Linux):

```bash
chmod +x scripts/deploy-vps.sh
sudo ./scripts/deploy-vps.sh
```

Fluxo: para o serviço → `PRAGMA wal_checkpoint` → backup consistente (`.backup`) em `data/backups/` → `git pull` → `npm run build` → sobe o serviço → health check. O script compara `altScoresCount` via **`GET /api/scan`** antes/depois; **falha** se o total no banco zerar após um deploy com dados.

Verificação manual:

```bash
curl -s http://127.0.0.1:3847/api/scan | head -c 400
```

Campo `persistence.altScoresCount` = total no SQLite; `filterStats.visibleCount` / `results` = o que a UI lista (filtros de confiança e world).

### Enemy / highscores (ML na aba Damage)

O poll busca Magic Level em `aldeiaonline.com`. Se a VPS receber HTML de desafio Cloudflare, o sync de ML falha em silêncio no log (`[enemyPoll] Falha ao sincronizar ML` ou `nenhum nome encontrado`). Configure **`BAZAAR_COOKIE`** no `.env` do servidor (mesmo cookie de sessão do navegador no site) e reinicie o serviço.

Verificação:

```bash
journalctl -u aldeia-trader -n 100 --no-pager | grep enemyPoll
sqlite3 data/aldeia-trader.db "SELECT COUNT(*) FROM enemy_members WHERE magic_level IS NOT NULL;"
```

### Restaurar backup

Com o serviço parado:

```bash
sudo systemctl stop aldeia-trader
cp data/backups/aldeia-trader.db.<stamp> data/aldeia-trader.db
rm -f data/aldeia-trader.db-wal data/aldeia-trader.db-shm
sudo systemctl start aldeia-trader
```

### systemd (recomendado)

Na unit do serviço: `TimeoutStopSec=30`, `KillSignal=SIGTERM`. O processo Node faz checkpoint WAL ao receber SIGTERM.

Metadados do scan: `GET /api/scan` (`persistence`, `filterStats`) e `GET /api/status` (`scanPersistence`).

## Fixture de teste

Opcional: salve HTML da página em `fixtures/tradebazaar-sample.html` para o teste do parser offline.