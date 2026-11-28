# Mapas salvos

Os arquivos em `public/street-maps` são recortes de dados vetoriais do OpenStreetMap, com a atribuição e licença ODbL preservadas. O catálogo registra o tamanho, SHA-256, área, data dos dados e quantidade de vias de cada recorte. `downloadMap` confere tamanho e hash antes de salvar um arquivo no cache próprio do aparelho. Os mapas só são baixados por uma ação de vocês; preparar o aplicativo não baixa os sete automaticamente.

`node --import tsx scripts/verify-street-maps.mjs` confere os arquivos reais e o roteamento em cada cidade do exemplo: do hotel a um ponto próximo, Jerónimos → Torre de Belém e Ribeira → Bolhão. Também confere que um ponto fora do recorte (o aeroporto de Lisboa) nunca recebe uma caminhada inventada.

Os recortes cobrem as áreas do roteiro, não todo o país. As regiões ficam em `data/street-map-regions.json` e são geradas por `scripts/prepare-street-maps.mjs`.


- Rotas offline são apenas estimativas a pé nas ruas conectadas do recorte. Não contêm trânsito, horários, disponibilidade de transporte, obras atualizadas ou validação de acesso a áreas internas. Pontos fora do recorte continuam disponíveis como endereços no roteiro.

A rede utiliza IDs dos nós OSM. Ruas que se cruzam no desenho sem compartilhar um nó — por exemplo, ponte e túnel — não ganham uma conexão artificial. Vias expressas, caminhos proibidos a pé e acessos privados sem permissão explícita para pedestres são excluídos. O acesso ao início e ao fim deve ficar a até 350 m de uma rua conhecida; a linha não inventa o trecho entre o ponto e essa rua.

Para manter o celular leve, as vias visíveis são agrupadas em até seis camadas de canvas. Um recorte com dezenas de milhares de vias não cria um objeto Leaflet por via. Ao aproximar, são desenhadas apenas as vias que cruzam a janela visível. Os nomes das ruas permanecem acessíveis por toque ou clique. A memória conserva somente o último recorte e a última rede de caminhada carregados; os demais continuam salvos no cache do aparelho.

A navegação libera o mapa e seu observador de tamanho. Esse encerramento também busca a instância atual após uma atualização do mapa, evitando manter uma nova instância viva por causa de uma função de limpeza antiga. Respostas de localização e cálculo que chegam depois de sair da tela são ignoradas.
