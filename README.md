# Plataforma de Convites — Manuel Alexandre Girão & Joelma Marisa Afonso Canga

Plataforma privada de gestão de convites para a **Cerimónia de Pedido** de
**Manuel Alexandre Girão & Joelma Marisa Afonso Canga**, a realizar a
**30 de Janeiro de 2027, às 19h30**, no **Salão do Complexo Escolar São
Francisco de Assis — Negage (Missão)**.

Cada convidado recebe um convite em imagem PNG **4K (2160×3240 px nos modelos
base)** com o seu nome, mesa e um **código QR único**. A entrada é confirmada numa página de validação
móvel, protegida por sessão de administrador, que lê o QR Code pela câmara
ou aceita o código manualmente. Cada convite só pode ser aprovado **uma
única vez**.

---

## Funcionalidades

- **Autenticação de administrador** com sessão em cookie `HttpOnly`,
  protecção CSRF, limitação de tentativas, alteração de palavra-passe,
  código de recuperação e sessões revogáveis.
- **Painel privado** (`/admin`) com Dashboard, Evento, Modelos, Convidados,
  Convites, Relatórios e Configurações (Segurança, Cópias, Registos).
- **Configuração do evento**: nomes dos anfitriões, data, hora, local,
  endereço e mensagem, com pré-visualização em tempo real.
- **Gestão de convidados**: criação/edição/remoção individual, pesquisa,
  importação em massa por **CSV** (pré-visualização + confirmação) e
  exportação CSV.
- **Galeria de modelos** (2 modelos integrados + modelos personalizados por
  upload de imagem) com editor de textos, tipografia, cores e posição do QR.
  O modelo seleccionado aplica-se a todos os convites emitidos a partir
  desse momento.
- **Emissão de convites** individual ou em massa: trabalho assíncrono em
  segundo plano (`job`), imagem PNG 4K personalizada com nome, mesa e QR Code
  único, pré-visualização autenticada, download individual e **ZIP** de
  vários/todos os convites. Os fundos integrados e os fundos personalizados
  são guardados/gerados em 2160×3240 px e o QR Code é desenhado à resolução
  física final.
- **Aplicação desktop offline para Windows** (Tauri): inclui Node.js portátil
  e o servidor Express embutido; os dados ficam em `%APPDATA%` e a interface
  abre em `http://localhost:8791` sem precisar de internet nem de Node
  instalado.
- **Validação na entrada** (`/validar` e `/validar/:token`): leitura de QR
  Code pela câmara ou introdução manual, com resultado
  `Aprovado` / `Já utilizado` / `Cancelado` / `Inválido`. Validação atómica:
  pedidos concorrentes para o mesmo QR resultam num único `Aprovado`.
- **Relatórios** em tempo real (taxas de utilização e presença, distribuição
  por estado e por modelo) com exportação CSV.
- **Persistência em ficheiros JSON** com escrita atómica (ficheiro
  temporário + `fsync` + `rename`), fila de serialização, validação
  estrutural e **cópias de segurança automáticas** (até 20 por armazenamento)
  e manuais, com restauro a partir do painel.
- **Segurança**: cabeçalhos CSP, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy: camera=(self)`, rate limiting,
  validação de origem e de entradas, caminhos de imagem confinados a
  `storage/` e servidos apenas via API autenticada.

---

## Stack técnica

| Camada | Tecnologia |
|---|---|
| Interface | React 18, Vite 5, Tailwind CSS 3, React Router, Lucide Icons, Motion |
| Leitura de QR | `@zxing/browser` (câmara) |
| Servidor | Node.js + Express 5 + TypeScript (`tsx` em desenvolvimento) |
| Geração de imagem | `@napi-rs/canvas` + `qrcode` |
| Exportações | CSV próprio (UTF-8 com BOM, `;`) e ZIP via `jszip` |
| Armazenamento | Ficheiros JSON locais em `storage/` (sem base de dados) |
| Desktop Windows | Tauri 2 + WebView2 + Node.js portátil embutido (instalador NSIS/MSI) |

O servidor TypeScript vive em `server/` e é partilhado com o front-end
através dos tipos em `shared/types.ts`. Em produção, o servidor Express
serve também o SPA compilado em `dist/`.

---

## Pré-requisitos

- **Node.js 20 LTS ou superior** (recomendado) e **npm**.
- Acesso à pasta do projecto com permissão de escrita (para `storage/` e
  `public/templates/`).
- Para a leitura de QR pela câmara num telemóvel é necessário **HTTPS**
  (excepto em `localhost`). Ver secção *HTTPS e câmara*.

---

## Instalação e desenvolvimento

```bash
npm install
npm run dev
```

`npm run dev` arranca em simultâneo:

| Serviço | URL |
|---|---|
| API Express | `http://localhost:8787` |
| Interface Vite | `http://localhost:5173` |

O Vite faz proxy de `/api` e `/templates` para a API. A interface está em
`http://localhost:5173`; a documentação JSON em `/api` não existe — as
rotas estão resumidas abaixo.

Na **primeira execução** é criada a conta de administrador com as
credenciais definidas por `ADMIN_USERNAME` / `ADMIN_PASSWORD` (ou geradas
automaticamente) e gravado o ficheiro:

```
storage/CREDENCIAIS-INICIAIS.txt
```

Guarde as credenciais num local seguro, altere a palavra-passe no painel
(**Configurações → Segurança**) e elimine esse ficheiro do servidor.

### Scripts

| Comando | Descrição |
|---|---|
| `npm run dev` | API + interface em modo desenvolvimento |
| `npm run dev:api` | Apenas a API (`tsx watch server/index.ts`) |
| `npm run dev:web` | Apenas o Vite |
| `npm run build` | Compila o SPA (`dist/`) e o servidor (`dist-server/index.js`) |
| `npm start` | Arranca o servidor de produção (`node dist-server/index.js --prod`) |
| `npm run typecheck` | Verificação de tipos TypeScript |
| `npm run assets` | Regenera fundos 4K/pré-visualizações dos modelos integrados |
| `npm run preview` | Pré-visualização estática do build do Vite (sem API) |
| `npm run desktop:build` | Compila a app desktop Windows (Tauri) e gera instaladores `.exe`/MSI |
| `npm run desktop:dev` | Executa a app desktop em modo desenvolvimento |
| `npm run web:start` | Arranca a versão web em produção a partilhar os dados do Desktop (porta `8787`) |

### Aplicação desktop Windows offline (Tauri)

O instalador desktop inclui o servidor Express já compilado (`dist-server`),
o SPA (`dist`), os modelos públicos, as fontes e um **Node.js portátil**
(`src-tauri/resources/runtime/node.exe`), pelo que não é necessário ter Node.js
nem internet na máquina do utilizador.

Para gerar os instaladores é necessário ter Node.js, Rust/Cargo e o Tauri CLI
(`@tauri-apps/cli`, já nas `devDependencies`):

```powershell
npm install
npm run desktop:build
```

O script prepara `src-tauri/resources` (Node portátil, `dist`, `dist-server`,
`public`, fontes e módulo nativo `@napi-rs/canvas`) e compila os instaladores
em:

```
src-tauri/target/release/bundle/nsis/Convites Manuel e Joelma_2.0.2_x64-setup.exe
src-tauri/target/release/bundle/msi/Convites Manuel e Joelma_2.0.2_x64_en-US.msi
```

(O nome exacto pode variar ligeiramente com a versão do Tauri.)

Ao abrir a aplicação:

- O backend local é iniciado automaticamente na porta `8791` (apenas
  `127.0.0.1`/`localhost`) e a janela aponta para `http://localhost:8791`.
- É uma aplicação de **instância única**: abrir novamente o atalho foca a
  janela já aberta em vez de iniciar outro servidor.
- Os dados persistem em
  `%APPDATA%\com.manueljoelma.convites\storage` (evento, convidados, convites,
  sessões, cópias de segurança e imagens PNG geradas).
- Os modelos públicos graváveis (incluindo fundos personalizados criados no
  painel) ficam em `%APPDATA%\com.manueljoelma.convites\public`.
- As credenciais iniciais são gravadas em
  `%APPDATA%\com.manueljoelma.convites\storage\CREDENCIAIS-INICIAIS.txt` na
  primeira execução.
- A aplicação funciona offline; o Windows necessita apenas do **WebView2
  Runtime** (já incluído no Windows 10/11 actualizado).
- **QR Codes no desktop**: por omissão os QR Codes apontam para
  `http://localhost:8791/validar/<token>`, que só é acessível no próprio PC.
  Para validar com telemóvel na mesma rede ou na internet, publique a versão
  web com um domínio/URL acessível, defina `APP_URL` nesse servidor e emita os
  convites a partir dessa instância (ou recompile o desktop com
  `APP_URL`/`PORT` acessíveis). A validação manual do token continua a
  funcionar offline no PC.

### Usar Desktop e Web em conjunto (dados partilhados)

O Desktop e a versão Web podem funcionar ao mesmo tempo sobre os **mesmos
dados** (evento, convidados, convites, modelos, utilizadores, sessões e
relatórios), guardados em `%APPDATA%\com.manueljoelma.convites\storage`. As
escritas usam bloqueio entre processos para evitar conflitos quando ambos
escrevem em simultâneo.

1. **Desktop**: abra a aplicação instalada (janela nativa + servidor local em
   `http://localhost:8791`, também acessível na rede local em
   `http://<IP-DO-PC>:8791`).
2. **Web**: na raiz do projecto execute:

   ```powershell
   npm run web:start
   ```

   Arranca o servidor Web em `http://localhost:8787` (e em
   `http://<IP-DO-PC>:8787` na rede local), a usar exactamente o mesmo
   `storage` e `public` do Desktop, mesmo com a janela Desktop fechada
   (requer Node.js instalado; o Desktop não requer).

3. **Configuração opcional** em
   `%APPDATA%\com.manueljoelma.convites\config.json`:

   ```json
   {
     "appUrl": "http://192.168.8.36:8787",
     "webPort": 8787
   }
   ```

   - `appUrl`: URL pública usada nos QR Codes dos convites (tanto no Desktop
     como na Web), normalmente o IP do PC na rede local ou um domínio público
     (ex.: `https://convites.exemplo.com`).
   - `webPort`: porta da versão Web (por omissão `8787`).
   - O Desktop lê `appUrl` ao arrancar; `npm run web:start` lê `appUrl` e
     `webPort`. Variáveis de ambiente `APP_URL`, `PORT`, `STORAGE_DIR` e
     `PUBLIC_DIR` têm prioridade sobre o ficheiro.
   - Se o IP do PC mudar, actualize `appUrl` e reinicie o Desktop e a Web. Os
     convites já emitidos mantêm o URL antigo no QR, mas o código/token
     continua válido na página de validação (leitura do QR ou introdução
     manual).
   - Para acesso a partir de telemóveis na mesma rede Wi-Fi, permita Node.js
     (ou as portas `8787`/`8791`) na firewall do Windows em redes privadas.
   - Para acesso fora da rede local, use um domínio/hospedagem (ou túnel
     HTTPS) e defina `appUrl`/`APP_URL` para esse endereço público.

A versão web clássica (`npm run build && npm start`, porta `8787`) continua
disponível para instalações independentes, mas usa `storage/` na raiz do
projecto. Para partilhar dados com o Desktop use `npm run web:start`.

### Produção

```bash
npm run build
npm start
```

O servidor de produção escuta na porta `PORT` (por omissão `8787`), serve a
API em `/api`, os modelos em `/templates` e o SPA em qualquer outra rota
(`/`, `/admin/...`, `/validar/...`).

---

## Variáveis de ambiente

Pode definir as variáveis no ambiente ou num ficheiro `.env` na raiz do
projecto (carregado automaticamente pelo servidor).

| Variável | Omissão | Descrição |
|---|---|---|
| `PORT` | `8787` | Porta HTTP da API/servidor |
| `APP_URL` | `http://localhost:5173` (dev) / `http://localhost:PORT` (prod) | URL pública usada nos links dos QR Codes (`APP_URL/validar/<token>`). Em produção deve ser o domínio público, ex.: `https://convite.exemplo.com` |
| `ADMIN_USERNAME` | — | Utilizador administrador inicial (apenas na primeira execução) |
| `ADMIN_PASSWORD` | — | Palavra-passe inicial (apenas na primeira execução; mínimo 8 caracteres) |
| `STORAGE_DIR` | `./storage` | Pasta de dados JSON, imagens geradas e cópias de segurança |
| `EXTRA_ORIGENS` | — | Origens adicionais permitidas para pedidos com efeitos, separadas por vírgula |
| `TRUST_PROXY` | — | `1` para confiar no cabeçalho `X-Forwarded-*` quando atrás de proxy inverso |
| `APP_ROOT` | directório actual | Raiz do projecto (onde estão `public/`, `dist/`, `server/assets/`) |
| `PUBLIC_DIR` | `<APP_ROOT>/public` | Pasta pública gravável (no desktop aponta para `%APPDATA%`; os modelos integrados são copiados de `APP_ROOT/public/templates` na primeira execução) |
| `COOKIE_SECURE` | — | `1` força o atributo `Secure` no cookie de sessão (activado automaticamente se `APP_URL` for `https://`) |
| `NODE_ENV` | — | `production` activa o modo de produção |

> Em produção com HTTPS, defina `APP_URL=https://...`, `TRUST_PROXY=1`
> (se houver proxy inverso) e `COOKIE_SECURE=1`. O cookie de sessão é
> sempre `HttpOnly` e `SameSite=Lax`.

---

## Acessos e rotas

### Público

| Rota | Descrição |
|---|---|
| `/` | Página pública do convite (detalhes do evento; sem dados de convidados) |
| `/admin/login` | Início de sessão do administrador (também permite recuperar acesso com o código de recuperação) |
| `/validar` | Página de validação de entrada (requer sessão de administrador) |
| `/validar/:token` | Valida automaticamente o token indicado (requer sessão) |

### Painel (requer sessão)

| Rota | Página |
|---|---|
| `/admin` | Dashboard |
| `/admin/evento` | Configuração do evento e pré-visualização |
| `/admin/modelos` | Galeria e editor de modelos |
| `/admin/convidados` | Gestão de convidados (CSV, geração individual) |
| `/admin/convites` | Lista de convites, pré-visualização, ZIP e cancelamento |
| `/admin/relatorios` | Relatórios e exportação CSV |
| `/admin/configuracoes` | Segurança, Cópias de segurança e Registos |

### API (resumo)

Todas as rotas `/api/*` exigem sessão válida, excepto `GET /api/health`,
`GET /api/public/event` e as de `/api/auth/*` indicadas. Pedidos de
escrita exigem `X-Requested-With: fetch`, `X-CSRF-Token` (obtido no login
ou em `GET /api/auth/me`) e, quando presente, `Origin`/`Referer` numa
origem permitida.

| Método e rota | Descrição |
|---|---|
| `POST /api/auth/login` | Início de sessão (`{username, password}`) → `{user, csrfToken, expiresAt}` + cookie |
| `POST /api/auth/logout` | Termina a sessão |
| `GET /api/auth/me` | Sessão actual e token CSRF |
| `POST /api/auth/recover` | Recuperação com código de recuperação |
| `POST /api/auth/change-password` | Altera palavra-passe e revoga outras sessões |
| `POST /api/auth/recovery-code` | Gera novo código de recuperação |
| `GET/PUT /api/event` | Lê/actualiza o evento |
| `POST /api/event/preview` | Pré-visualização PNG do convite com o evento |
| `GET /api/dashboard` | Métricas do painel |
| `GET /api/templates` | Galeria e modelo seleccionado |
| `POST /api/templates` | Cria modelo personalizado (upload `data:image/...` em `backgroundDataUrl`) |
| `PUT /api/templates/:id` | Edita textos, layout, tipos de letra e dimensões |
| `DELETE /api/templates/:id` | Elimina modelo personalizado (bloqueado se integrado, seleccionado ou em uso) |
| `POST /api/templates/:id/select` | Selecciona modelo para o evento |
| `POST /api/templates/preview` (ou `/api/preview`) | Pré-visualização PNG de um rascunho de modelo |
| `GET/POST /api/guests`, `PUT/DELETE /api/guests/:id` | Gestão de convidados |
| `GET /api/guests/template.csv`, `GET /api/guests/export.csv` | Modelo e exportação CSV |
| `POST /api/guests/import/preview`, `POST /api/guests/import/confirm` | Importação CSV em duas fases |
| `GET /api/invitations` | Lista de convites |
| `POST /api/invitations/generate` | Gera convites para os convidados indicados → job assíncrono |
| `GET /api/invitations/jobs/:id` | Estado do job de geração |
| `GET /api/invitations/:id/image`, `.../download` | Imagem PNG autenticada / download |
| `POST /api/invitations/:id/cancel` | Cancela um convite ainda não utilizado |
| `POST /api/invitations/download-zip` | ZIP de convites (`{ids?}`; sem `ids` = todos) |
| `GET /api/invitations/export.csv` | Exportação CSV dos convites |
| `POST /api/validate` | Valida token (`{token, source}`) → `approved`, `already_used`, `cancelled` ou `invalid` |
| `GET /api/validations/recent` | Últimas validações |
| `GET /api/reports`, `GET /api/reports/export.csv` | Relatório JSON / CSV |
| `GET/POST /api/backups` | Lista / cria cópia de segurança manual |
| `POST /api/backups/restore` | Restaura uma cópia (`{store, file}`) |
| `GET /api/logs` | Registos de actividade (`?limit=&type=`) |

---

## Armazenamento e cópias de segurança

Tudo é guardado em `storage/` (ou em `STORAGE_DIR`):

```
storage/
├── CREDENCIAIS-INICIAIS.txt          Credenciais iniciais (apenas na criação; eliminar após guardar)
├── events/
│   └── evento-principal.json         Configuração do evento
├── guests/
│   └── evento-principal-guests.json  Convidados
├── invitations/
│   └── evento-principal-invitations.json  Convites emitidos (tokens, estados, datas)
├── templates/
│   └── templates.json                Catálogo de modelos
├── settings/
│   ├── settings.json                 Definições internas
│   ├── users.json                    Administrador(es) (hash da palavra-passe, código de recuperação)
│   └── sessions.json                 Sessões activas (hash dos identificadores)
├── logs/
│   └── access-logs.json              Registo de actividade (máx. 3000 entradas)
├── backups/
│   ├── <store>/                      Cópias automáticas (até 20 por armazenamento)
│   └── logs/                         Cópias do registo
└── generated/
    └── evento-principal/convites/    Imagens PNG geradas (servidas só via API autenticada)
```

- Cada escrita usa **ficheiro temporário + `fsync` + `rename`** e é
  serializada por ficheiro, evitando corrupção em pedidos concorrentes.
- Antes de cada escrita é criada uma **cópia automática**; as manuais criadas
  no painel (**Configurações → Cópias**) nunca são removidas automaticamente.
- O restauro valida o conteúdo e reconcilia estados derivados (por exemplo,
  estados de convidados/convites e pré-visualizações de modelos). Faça o
  download/backup da pasta `storage/` antes de operações de manutenção.
- Modelos personalizados ficam em `public/templates/<id>/` (fundo em 4K e
  pré-visualização); no desktop, em `%APPDATA%\com.manueljoelma.convites\public\templates`.
  Os modelos integrados (`modelo-01`, `modelo-02`) são gerados
  programaticamente em 2160×3240 px por `server/services/backgroundService.ts`.

### Matriz de estados

- **Convidado**: `pending` (sem convite) → `invited` (convite activo) →
  `validated` (entrada confirmada); pode ficar `cancelled` se o convite for
  cancelado.
- **Convite**: `active` (não utilizado) → `used` (validado) ou `cancelled`;
  um convidado pode ter um novo convite activo depois de cancelar o anterior.
- **Validação**: um token válido e activo passa a `used` na primeira
  validação; repetições devolvem `already_used`; tokens cancelados devolvem
  `cancelled`; tokens inexistentes ou malformados devolvem `invalid`.

---

## Segurança e operação

- **Sessões**: cookie `convite_sid` `HttpOnly`, `SameSite=Lax`, `Secure`
  quando aplicável; validade de 12 horas; o identificador é guardado
  apenas em hash. Alterar a palavra-passe revoga as restantes sessões.
- **CSRF**: além do cookie `SameSite`, os pedidos de escrita exigem os
  cabeçalhos `X-Requested-With: fetch` e `X-CSRF-Token` válidos e origem
  permitida.
- **Rate limiting**: limites por IP para login, recuperação, validação e
  operações pesadas (geração, uploads, backups, ZIP). A validação responde
  `429` com `Retry-After` quando excedido.
- **Ficheiros**: imagens geradas e uploads são validados por tipo/tamanho;
  caminhos são normalizados e confinados às pastas permitidas. As imagens
  dos convites não estão em `public/` — só são servidas pela API autenticada.
- **Cabeçalhos**: CSP restritiva (`default-src 'self'`), `X-Frame-Options:
  DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=()`.
- **Palavras-passe**: armazenadas com `scrypt` e sal aleatório; política
  mínima de 8 caracteres com letra e dígito.
- **Registos**: acções administrativas relevantes ficam em `logs/` e são
  consultáveis em **Configurações → Registos**.

### HTTPS e câmara

Os navegadores só permitem acesso à câmara em **HTTPS** ou em `localhost`.
Para usar a leitura de QR em telemóveis na portaria, publique a plataforma
atrás de um proxy inverso com TLS (Nginx, Caddy, etc.), defina
`APP_URL=https://o-seu-dominio`, `TRUST_PROXY=1` e `COOKIE_SECURE=1`, e
regenere/emita os convites para que os QR Codes apontem para o domínio
HTTPS. Sem câmara, a página `/validar` permite sempre introduzir o código
manualmente.

### Recomendações de produção

- Use um processo persistente (não serverless): o estado vive no sistema de
  ficheiros e os trabalhos de geração correm em memória no processo.
- Mantenha `storage/` num volume persistente com permissões restritas e
  cópias de segurança regulares.
- Sirva sempre por HTTPS, defina as variáveis de ambiente acima e altere a
  palavra-passe inicial.
- A conta de administrador é única; guarde o código de recuperação em local
  seguro e gere um novo em **Configurações → Segurança** se necessário.

---

## Estrutura do projecto

```
convite-main/
├── server/
│   ├── index.ts                 Arranque HTTP, seed inicial, encerramento
│   ├── app.ts                   Middlewares, rotas, estáticos em produção
│   ├── config.ts / loadEnv.ts   Configuração e carregamento de .env
│   ├── assets/fonts/            Tipos de letra para renderização no canvas
│   ├── lib/                     jsonStore, crypto, csv, http, validators, errors
│   ├── middleware/              auth/CSRF, rate limit, segurança, erros
│   ├── routes/                  auth, event, templates, guests, invitations, validation, misc
│   ├── services/                auth, event, guest, invitation, template, render,
│   │                            validation, report, backup, log, background, stores
│   ├── templates/defaultTemplates.ts  Definição dos modelos integrados
│   └── scripts/build-assets.ts  Geração dos fundos/pré-visualizações integrados
├── shared/types.ts              Tipos partilhados entre servidor e cliente
├── src/
│   ├── main.tsx / App.tsx       Entrada e rotas React
│   ├── context/AuthContext.tsx  Sessão do administrador
│   ├── lib/                     Cliente da API e formatação
│   ├── components/              Layout, editor de modelos, UI, toasts
│   └── pages/                   Público, login, validação e painel (/admin)
├── public/
│   ├── favicon.svg
│   └── templates/               Fundos/pré-visualizações dos modelos
├── scripts/build-server.mjs     Bundle do servidor para dist-server/index.js
├── scripts/prepare-tauri.mjs    Prepara recursos desktop (Node portátil, dist, fontes, canvas)
├── src-tauri/                   Aplicação Tauri (Rust, configuração, ícones e instaladores)
├── storage/                     Dados privados (não versionado)
├── index.html
├── tailwind.config.js / postcss.config.js / vite.config.js / tsconfig.json
└── package.json
```

---

## Resolução de problemas

- **`dist/index.html não encontrado`** ao usar `npm start`: execute primeiro
  `npm run build`.
- **Câmara não abre na validação**: confirme que está em HTTPS (ou
  `localhost`), que concedeu permissão de câmara e que não há outra
  aplicação a usá-la. Use a introdução manual do código como alternativa.
- **QR Code aponta para o endereço errado**: defina `APP_URL` com o domínio
  público correcto e emita novamente os convites (os tokens existentes são
  preservados na validação, mas o link impresso no PNG é o de `APP_URL`).
- **Convidado sem convite**: abra **Convidados**, use **Gerar convites** ou,
  em massa, seleccione os convidados em falta em **Convites → Gerar
  convites**.
- **Modelo não pode ser eliminado**: modelos integrados, o modelo
  seleccionado para o evento e modelos já usados em convites emitidos são
  protegidos (erro `409`).
- **`npm run dev` não arranca**: verifique se as portas `8787` e `5173`
  estão livres.
- **App desktop não abre ou fica em branco**: confirme que a porta `8791`
  está livre e que o WebView2 Runtime está instalado. Os dados e as
  credenciais iniciais estão em `%APPDATA%\com.manueljoelma.convites`.
- **Build desktop falha por falta de `node.exe`**: coloque o Node.js portátil
  x64 em `src-tauri/resources/runtime/node.exe` antes de executar
  `npm run desktop:build` (o ficheiro não é versionado no Git).
- **Acentos corrompidos em CSV**: os ficheiros são exportados em UTF-8 com
  BOM e separador `;`; abra-os no Excel/LibreOffice directamente ou
  importe como UTF-8.
- **Esqueceu-se da palavra-passe**: use **Recuperar acesso** no login com o
  código de recuperação guardado (formato `XXXX-XXXX-XXXX-XXXX`). Se também
  perdeu o código, resta restaurar `storage/settings/users.json` a partir de
  uma cópia de segurança ou recriar o armazenamento (perde os dados).
