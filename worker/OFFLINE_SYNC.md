# Armazenamento e sincronização offline

`public/offline-store.js` mantém somente o cofre AES-GCM no IndexedDB. A chave AES derivada do PIN com PBKDF2 fica em memória, assim como o estado desbloqueado; `lock()` apaga as referências. Metadados públicos do cofre se limitam a versão, revisão, data, salt, IV e quantidade de operações pendentes.

API disponível como exports do módulo e em `window.ItineraOfflineStore`:

- `unlock(pin)` retorna `{state, revision, savedAt, pending}` e mantém a chave em memória. Também abre cofres anteriores sem fila.
- `getSnapshot()` devolve uma cópia desse objeto; é síncrona e falha se o cofre estiver bloqueado.
- `status()` retorna `{savedAt, revision, pendingCount, unlocked}` ou `null`.
- `applyChanges([{bucket, key, value}], summary)` captura os valores originais e salva de uma só vez até 12 mudanças. `null` exclui um item. Retorna o snapshot apenas depois de criptografar e confirmar a transação no IndexedDB.
- `saveSnapshot(state, revision, pin)` prepara ou atualiza uma cópia. Recusa substituir uma cópia com pendências, inclusive se os metadados antigos não informarem a fila.
- `remove()` recusa apagar uma cópia com pendências. `lock()` não as apaga.
- `syncPending({author: nome})` e `resolveConflict({strategy: 'keepLocal' | 'useRemote', author, id?})` carregam o módulo de sincronização sob demanda.

As operações locais são serializadas. A gravação compara o criptograma original em uma transação IndexedDB, recusando substituir mudanças de outra janela. Se houver erro de espaço ou armazenamento, o estado em memória permanece igual ao último que foi salvo com sucesso.

O payload criptografado contém `pending: [{id, changes: [{bucket, key, baseValue, value}], summary, createdAt}]`. A fila guarda uma despesa e sua informação de pagamento na mesma operação, preservando a atomicidade usada pela API online.

`public/offline-sync.js` usa a sessão segura do navegador e o mesmo `/api/trip`; nunca guarda o PIN. Retorna `{status, snapshot, pendingCount, syncedCount, conflict?, error?}`. Os status são:

- `synced`: fila enviada e cópia atualizada;
- `authRequired`: a interface deve pedir o PIN, autenticar em `/api/auth` e tentar novamente;
- `offline`: conexão indisponível ou resposta perdida, mantendo a fila;
- `conflict`: o mesmo item mudou em outro aparelho; nenhuma substituição automática;
- `error`: a API recusou ou não confirmou a operação, que continua pendente.

Antes de enviar, a sincronização confere os valores originais com os atuais. Se todos os valores desejados já estiverem no servidor, reconhece uma operação que foi confirmada remotamente mas perdeu a resposta, evitando duplicações. PATCH utiliza `action: batch` e o compare-and-swap da API.

Um conflito inclui `id`, `summary`, `dependentCount` e `changes: [{bucket, key, baseValue, localValue, remoteValue}]`. `keepLocal` refaz a comparação com a versão atual e tenta enviar após a escolha explícita. `useRemote` descarta a operação conflitante e as operações posteriores que dependam dela, sempre como grupos inteiros; por exemplo, nunca mantém o pagamento de uma correção de despesa descartada. O resultado informa `discardedCount`. Operações independentes continuam sendo sincronizadas normalmente.

Teste: `node scripts/verify-offline-sync.mjs`. Cobre cifragem, persistência, bloqueio, erro de espaço, concorrência entre janelas, retomada após resposta perdida, autenticação, resolução explícita e integridade entre despesas e pagamentos. A interface ainda precisa ser conferida em um navegador real, com o modo offline, antes de publicar.
