# Itinera

Planejador de viagem para usar principalmente no celular: roteiro dia a dia, mapa com trajetos a pé e de transporte público, gastos divididos entre duas pessoas, malas, chegada, reservas e uma cópia que funciona sem internet.

Roda de graça na Cloudflare (Workers Free + banco D1) e é protegido por um PIN de 4 dígitos. O repositório vem com uma viagem de exemplo: **Ana e Bruno, 7 dias entre Lisboa e Porto**. Os nomes, hotéis e valores são inventados; os pontos turísticos e as coordenadas são públicos.

## O que tem

- **Roteiro**: dias por cidade, paradas com horário, notas, plano B e organização das paradas.
- **Mapa**: paradas numeradas e trajeto real a pé entre elas, com as ruas principais de cada trecho. Nos trechos longos ou de ônibus, metrô e trem, o botão **Ver linhas** busca as linhas, os horários e as baldeações no [Transitous](https://transitous.org) e desenha cada linha no mapa com uma cor.
- **Gastos**: orçamento por cidade e categoria, divisão entre as duas pessoas, quem adiantou o quê, acertos, saldo disponível, meta ideal e teto.
- **Malas**: medidas de cada mala comparadas com as regras de cada companhia aérea.
- **Chegada**: voos anotados por cidade de chegada e o caminho até a hospedagem, com a hora estimada de chegada.
- **Sem internet**: cópia criptografada no aparelho, com edições guardadas e sincronizadas depois, e mapas de ruas para baixar.
- **Instalável** como app pelo navegador (PWA), no Android, no iPhone e no computador.

## Começar

Precisa de Node.js 22 ou mais novo.

```bash
npm ci
echo 'TRIP_ACCESS_PIN=1357' > .dev.vars   # PIN de teste, só no seu computador
npx wrangler d1 migrations apply DB --local
npm run dev                          # http://localhost:5174
```

Testes que não usam rede nem servidor:

```bash
npm run check
for f in scripts/verify-*.mjs; do case $f in *-api*|*pin-access*|*security-polish*) continue;; esac; node --import tsx "$f" || break; done
```

Os testes `*-api*`, `verify-pin-access` e `verify-security-polish` precisam do app rodando (use `ITINERA_URL` para apontar o endereço).

## A sua viagem

Tudo vem de `data/seed.json`, que é usado quando o banco ainda está vazio. Depois disso, edite pelo próprio app. Campos úteis em `settings`:

| Chave | Exemplo | Para que serve |
| --- | --- | --- |
| `tripName` | `"Portugal de trem"` | Nome no topo do app |
| `travelers` | `"{\"p1\":\"Ana\",\"p2\":\"Bruno\"}"` | Nomes das duas pessoas que dividem os gastos |
| `timeZone` | `"Europe/Lisbon"` | Fuso usado para "hoje" e para os horários |
| `foodPerDay` | `30` | Comida por pessoa por dia (€) |
| `foodPerDay_<cidade>` | `25` | Valor diferente para uma cidade |
| `budgetIdealEur` / `budgetCeilingEur` | `1500` / `1800` | Meta ideal e teto da pessoa 1 |
| `exchangeRate` | `6.0` | Reais por euro, para mostrar os valores em R$ |
| `luggageProfile`, `arrivalHubs` | JSON | Malas e chegada (veja o exemplo) |

Cada cidade pode ter `color` (e `colorDark`) em hexadecimal. Sem isso, as cores seguem a ordem da viagem.

Mapas de ruas para usar sem internet: liste as regiões em `data/street-map-regions.json` e rode `node scripts/prepare-street-maps.mjs`. O script baixa os dados do OpenStreetMap pelo Overpass, uma vez, e grava em `public/street-maps/`.

## Publicar na sua conta Cloudflare

```bash
npx wrangler login
npx wrangler d1 create itinera                # copie o database_id para wrangler.jsonc
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put TRIP_ACCESS_PIN       # 4 dígitos
npm run deploy
```

A configuração usa só o plano gratuito. Antes de publicar, troque `public/sw.js` (versão do cache) sempre que mudar arquivos do app.

## Serviços externos e créditos

- **Transporte público**: [Transitous](https://transitous.org), serviço comunitário e gratuito baseado no MOTIS. A busca acontece só quando a pessoa toca em **Ver linhas**. O resultado fica guardado no aparelho, há no máximo uma busca por segundo e 40 por dia em cada aparelho, e a tela mostra o link para as [fontes de dados](https://transitous.org/sources/). Se você publicar o seu próprio Itinera, siga a [política de uso](https://transitous.org/api/): projeto de código aberto, uso não comercial e identificação do app.
- **Trajetos a pé**: também pelo Transitous, com um pedido só a pé (sem busca de linhas), feito para o dia aberto no mapa e guardado no aparelho. O limite é de 150 caminhadas por dia em cada aparelho, na mesma fila de uma busca por segundo. Em **Usar sem internet** dá para salvar as caminhadas da viagem toda de uma vez.
- **Sem internet**: as caminhadas e linhas já salvas continuam no mapa. Trechos ainda não salvos são calculados no próprio aparelho com as ruas do mapa baixado da cidade (`public/offline-routing.js`).
- **Mapas**: © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright), licença ODbL.
- **Fontes**: Red Hat Display e Red Hat Text, licença SIL OFL (veja `public/fonts`).

Sugestões e problemas: abra uma issue em https://github.com/kaioleite8/itinera.

## Licença

MIT. Veja `LICENSE`.
