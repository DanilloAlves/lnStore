# LNStore — E-commerce Dropshipping integrado à CJ Dropshipping

Projeto de loja virtual moderna construída em **Next.js (App Router) + TypeScript + Tailwind CSS**, evoluída a partir do esboço original (preservado em [`esboco-original/`](./esboco-original/)) e pronta para hospedagem na **Vercel**.

## Funcionalidades incluídas

- **Integração oficial com CJ Dropshipping Open API v2.0** (`src/lib/cj-client.ts`):
  - Autenticação automática via `CJ_API_KEY` (`POST /api2.0/v1/authentication/getAccessToken`) com cache em memória ou token direto via `CJ_ACCESS_TOKEN`.
  - Listagem e busca de produtos (`GET /api2.0/v1/product/listV2`) ou exibição de PIDs curados (`CJ_CURATED_PIDS`), com fallback automático para o catálogo local da LNStore.
  - Detalhes do produto, variantes e estoque em tempo real (`GET /api2.0/v1/product/query` e `GET /api2.0/v1/product/stock/queryByVid`).
  - Cálculo de frete internacional para o Brasil (`POST /api2.0/v1/logistic/freightCalculate`).
  - Criação de pedidos na CJ com envio de **CPF (`taxId` e `consigneeID`)** obrigatório para o Brasil (`POST /api2.0/v1/shopping/order/createOrderV2`).
  - Consulta de rastreamento (`GET /api2.0/v1/logistic/trackInfo`).
- **Calculadora de Precificação Brasil (`src/lib/pricing.ts`)**:
  - Converte custo USD + frete médio estimado para BRL, calcula estimativa de tributos (Remessa Conforme: Imposto de Importação + ICMS por dentro), aplica sua margem de lucro e arredondamento psicológico (`.90`).
- **Carrinho Completo + Checkout Pix + WhatsApp**:
  - Carrinho persistente com barra de progresso para Frete Grátis.
  - Formulário validado com **validação real de CPF** e preenchimento automático de endereço via **ViaCEP**.
  - Gerador oficial de **Pix Copia e Cola (BR Code EMVCo + CRC16-CCITT)** e **QR Code** dinâmico com valor exato e identificador do pedido.
  - Botão de confirmação no WhatsApp com mensagem completa do pedido, endereço e CPF.
- **Pagamentos (Pix + Cartão de Crédito parcelado via Mercado Pago)**:
  - **Pix Direto**: QR Code EMVCo + Copia e Cola com opção de desconto configurável no `/admin` e confirmação pelo WhatsApp.
  - **Cartão de Crédito (Mercado Pago Checkout Pro)**: parcelamento em até 12x (`MERCADO_PAGO_ACCESS_TOKEN`), redirecionamento criptografado, página de retorno (`/checkout/retorno`) e webhook oficial (`/api/webhooks/mercadopago`).
- **Multi-Fornecedor (CJ Dropshipping + Banggood + 1688.com)**:
  - Conector nativo da **CJ Dropshipping API v2.0** + filtro permanente anti-conteúdo adulto/sexshop + priorização por categorias.
  - **Sourcing 1688.com via CJ Dropshipping** (`/api/admin/sourcing-1688`): envie links da 1688.com direto do `/admin` para a CJ comprar na China e enviar ao Brasil.
  - **Conector Banggood API** (`BANGGOOD_APP_ID` / `BANGGOOD_APP_SECRET` ou `BANGGOOD_API_KEY`) + cadastro direto de produtos **Banggood (USD)** e **1688.com (CNY Yuan ¥)** no `/admin` com câmbio automático `USD-BRL` e `CNY-BRL`.
- **Painel do Gestor (`/admin`) com Dólar e Yuan Automáticos**:
  - Protegido por senha (`ADMIN_PASSWORD`, padrão inicial `lnstore123`).
  - Busca automática da cotação USD → BRL da internet (AwesomeAPI + fallback Open ER-API) com spread cambial configurável.
  - Edição em tempo real de margem de lucro, frete médio USD, ICMS, frete grátis, modo de envio de pedidos para a CJ (`3` pré-pedido seguro ou `2` débito automático), PIDs curados e títulos/categorias em português.
  - Buscador integrado na CJ Dropshipping com simulador de lucro em Reais e adição à vitrine com 1 clique.
  - Persistência automática em nuvem via **Upstash Redis / Vercel Storage** (`KV_REST_API_URL` + `KV_REST_API_TOKEN`) ou arquivo local em desenvolvimento.
- **Página de Rastreamento (`/rastreio`)**:
  - Consulta pedidos criados na loja, rastreios reais da CJ e possui código de demonstração (`LN-DEMO-2026`).

## Como rodar localmente

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Copie o arquivo de variáveis de ambiente e preencha seus dados:
   ```bash
   copy .env.example .env.local
   ```
3. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
4. Acesse `http://localhost:3000`.

## Como conectar sua conta da CJ Dropshipping

1. Acesse o painel da CJ Dropshipping: **My CJ → Authorization → API → API Key**.
2. Copie sua chave e cole em `CJ_API_KEY` no arquivo `.env.local` (ou nas *Environment Variables* da Vercel).
3. Opcionalmente, defina `CJ_CURATED_PIDS=pid1,pid2,pid3` para exibir apenas produtos escolhidos por você na vitrine inicial, ou `CJ_DEFAULT_KEYWORD` para buscar por nicho.
4. Configure sua chave Pix real (`NEXT_PUBLIC_PIX_KEY`), nome do recebedor (`NEXT_PUBLIC_PIX_RECEIVER_NAME`) e WhatsApp (`NEXT_PUBLIC_WHATSAPP_NUMBER`).

## Rotas de API disponíveis

| Rota | Método | Descrição |
| --- | --- | --- |
| `/api/produtos` | `GET` | Lista/busca catálogo CJ (`?q=`, `?categoria=`, `?sort=`) com fallback demo |
| `/api/produtos/[id]` | `GET` | Detalhes do produto, variantes e estoque em tempo real |
| `/api/frete` | `POST` | Calcula opções de frete internacional para o Brasil por CEP |
| `/api/pedidos` | `POST` | Valida CPF/endereço, gera QR Code Pix e sincroniza pedido com a CJ |
| `/api/rastreio` | `GET` | Consulta status de rastreio CJ ou pedidos locais (`?codigo=...`) |
