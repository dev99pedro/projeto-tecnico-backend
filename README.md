# Busca de CEPs por Raio - Desafio Backend

API em Node.js + NestJS para buscar CEPs em um raio (KM) a partir de um CEP de origem, com leitura de base CEP Aberto (CSV), processamento assincrono e telemetria estruturada em JSON.

## Requisitos atendidos

- Endpoint HTTP para consulta por CEP e raio.
- Retorno JSON com lista de CEPs dentro do raio.
- Validacao de parametros e tratamento de erros.
- Fonte de dados via CEP Aberto em CSV.
- Escrita assincrona de telemetria em arquivo.
- Suporte a consultas simultaneas sem bloquear event loop:
  - filtragem de distancia executada em Worker Thread por requisicao.
- Pagina HTML para entrada de CEP e raio e exibicao da lista.

## Stack

- Node.js
- NestJS
- TypeScript

## Estrutura principal

- `src/main.ts`: bootstrap da aplicacao.
- `src/app.module.ts`: modulo principal + static files + interceptor global.
- `src/ceps/ceps.controller.ts`: endpoint HTTP.
- `src/ceps/ceps.service.ts`: regra de negocio e busca por raio (worker thread).
- `src/ceps/cep-data.service.ts`: carga assincrona do CSV em memoria.
- `src/common/interceptors/telemetry.interceptor.ts`: coleta de telemetria por requisicao.
- `src/common/services/telemetry-log.service.ts`: escrita assincrona de log JSON.
- `data/cep-aberto.csv`: base principal da aplicacao (formato canônico).
- `scripts/import-cepaberto.mjs`: conversor para importar dump CSV do CEP Aberto.
- `public/index.html`: pagina para consulta.

## Instalacao

```bash
npm install
```

## Executar em desenvolvimento

```bash
npm run start:dev
```

Aplicacao disponivel em:

- HTML: `http://localhost:3000/`
- API: `http://localhost:3000/api`

## Build e execucao de producao

```bash
npm run build
npm run start
```

## Endpoint

### Buscar CEPs por raio

`GET /api/ceps/raio?cep={cep}&raioKm={raio}`

Exemplo:

```bash
curl "http://localhost:3000/api/ceps/raio?cep=01001-000&raioKm=5"
```

Resposta de sucesso (exemplo):

```json
{
  "origemCep": "01001000",
  "raioKm": 5,
  "total": 4,
  "ceps": [
    {
      "cep": "01001000",
      "city": "Sao Paulo",
      "state": "SP",
      "distanceKm": 0
    }
  ]
}
```

## Tratamento de erros

- `400 Bad Request`
  - CEP em formato invalido
  - raioKm invalido
  - parametros faltando
- `404 Not Found`
  - CEP inexistente na base CSV
- `503 Service Unavailable`
  - base CSV ainda nao carregada

## Telemetria

A cada requisicao, e gravada uma linha JSON em:

- `logs/requests.log`

Campos registrados:

- `timestamp`
- `method`
- `path`
- `query`
- `statusCode`
- `durationMs`
- `memory` (`rss`, `heapTotal`, `heapUsed`, `external`)
- `cpu` (`userMicros`, `systemMicros`)
- `error` (quando houver)

## Base CSV

Arquivo principal utilizado na inicializacao:

- `data/cep-aberto.csv`

Formato esperado:

```csv
cep,latitude,longitude,city,state
01001000,-23.55052,-46.633308,Sao Paulo,SP
```

Ordem de resolucao de arquivo na inicializacao:

1. caminho definido em `CEP_CSV_PATH`
2. `data/cep-aberto.csv`
3. `data/ceps.csv` (fallback)

### Importar dump do CEP Aberto

Se voce baixar um CSV bruto do CEP Aberto (colunas podem variar como `cidade`/`uf` ou `city`/`state`), converta para o formato canônico com:

```bash
npm run import:cepaberto -- data/arquivo-bruto.csv
```

Isso gera/atualiza `data/cep-aberto.csv`, removendo CEPs duplicados e descartando linhas sem coordenadas validas.
