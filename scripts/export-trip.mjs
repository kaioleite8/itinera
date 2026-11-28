import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { testSession } from './http-test-session.mjs';

const source = process.env.ITINERA_URL || 'http://localhost:5174';
const backupDirectory = new URL('../private-backups/', import.meta.url);
const requiredBuckets = ['places', 'days', 'cities', 'budget', 'settings', 'checklist', 'cityNotes'];
const sqlText = value => "'" + String(value).replaceAll("'", "''") + "'";
const sha256 = value => createHash('sha256').update(value).digest('hex');

function validateSnapshot(snapshot) {
  assert.ok(snapshot && Number.isSafeInteger(snapshot.revision) && snapshot.revision >= 0, 'A revisão recebida é inválida.');
  assert.ok(snapshot.state && typeof snapshot.state === 'object' && !Array.isArray(snapshot.state), 'O roteiro recebido é inválido.');
  for (const bucket of requiredBuckets) {
    assert.ok(snapshot.state[bucket] && typeof snapshot.state[bucket] === 'object' && !Array.isArray(snapshot.state[bucket]), 'O roteiro está incompleto.');
  }
}

function createImportSQL(snapshot, exportedAt) {
  const stateJSON = JSON.stringify(snapshot.state);
  const updatedAt = typeof snapshot.updatedAt === 'string' ? snapshot.updatedAt : exportedAt;
  const chunks = [];
  let chunk = '';
  // Iterate by Unicode character so an emoji is never split into two invalid SQL literals.
  for (const character of stateJSON) {
    if (chunk.length + character.length > 20000) { chunks.push(chunk); chunk = ''; }
    chunk += character;
  }
  if (chunk) chunks.push(chunk);
  // INSERT is intentional: an existing target document must cause an error, never an overwrite.
  // D1's file importer owns the transaction; SQL transaction statements must not be included here.
  const statements = [
    'INSERT INTO trip_documents (id, revision, data, updated_at, write_token) VALUES (' +
      [1, snapshot.revision, sqlText(''), sqlText(updatedAt), sqlText('')].join(', ') + ');',
    ...chunks.map(value => 'UPDATE trip_documents SET data = data || ' + sqlText(value) + ' WHERE id = 1;'),
    'UPDATE trip_documents SET data = json(data) WHERE id = 1;',
    'INSERT INTO trip_history (revision, data, created_at, author, summary) SELECT revision, data, ' +
      [sqlText(exportedAt), sqlText('Migração Itinera'), sqlText('Importou um backup do estado atual da viagem.')].join(', ') +
      ' FROM trip_documents WHERE id = 1;',
  ];
  const largestStatementBytes = Math.max(...statements.map(value => Buffer.byteLength(value, 'utf8')));
  assert.ok(chunks.every(value => value.length <= 20000), 'Um bloco excedeu o limite de caracteres.');
  assert.ok(largestStatementBytes < 100000, 'Uma instrução excedeu o limite de bytes do D1.');
  return {
    sql: [
      '-- Itinera: estado atual da viagem. Aplicar as migrações de schema antes deste arquivo.',
      '-- Este backup inclui somente o estado e a revisão atuais.',
      '-- Nenhuma sessão, tentativa de login ou credencial é incluída.',
      ...statements, '',
    ].join('\n'),
    statementCount: statements.length,
    chunkCount: chunks.length,
    largestStatementBytes,
  };
}

function verifyImportLocally(sql, snapshot) {
  const database = new DatabaseSync(':memory:');
  try {
    for (const migration of ['0000_silky_abomination.sql', '0001_chemical_ulik.sql']) {
      database.exec(readFileSync(new URL('../drizzle/' + migration, import.meta.url), 'utf8'));
    }
    database.exec('BEGIN;');
    database.exec(sql);
    database.exec('COMMIT;');
    const document = database.prepare('SELECT revision, data FROM trip_documents WHERE id=1').get();
    assert.equal(document.revision, snapshot.revision);
    assert.deepEqual(JSON.parse(document.data), snapshot.state, 'A importação local não preservou o roteiro.');
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM trip_documents').get().count, 1);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM trip_history').get().count, 1);
    assert.deepEqual(JSON.parse(database.prepare('SELECT data FROM trip_history WHERE revision=?').get(snapshot.revision).data), snapshot.state);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM trip_sessions').get().count, 0);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM trip_login_attempts').get().count, 0);
    database.exec('BEGIN;');
    assert.throws(() => database.exec(sql), /UNIQUE constraint failed/, 'Uma segunda importação deve recusar sobrescrever o banco.');
    database.exec('ROLLBACK;');
    assert.deepEqual(JSON.parse(database.prepare('SELECT data FROM trip_documents WHERE id=1').get().data), snapshot.state, 'A importação recusada alterou o documento existente.');
  } finally {
    database.close();
  }
}

async function main() {
  const session = await testSession(source);
  let snapshot;
  try {
    const response = await fetch(source + '/api/trip', {
      headers: { Cookie: session.cookie }, cache: 'no-store', signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, 200, 'Não foi possível ler o roteiro na origem.');
    snapshot = await response.json();
    validateSnapshot(snapshot);
  } finally {
    await session.revoke();
  }

  const exportedAt = new Date().toISOString();
  const imported = createImportSQL(snapshot, exportedAt), { sql } = imported;
  verifyImportLocally(sql, snapshot);
  const fixture = structuredClone(snapshot);
  fixture.state.cityNotes.sql_export_verification = ("O'Connor 🐙🐨; UPDATE trip_documents SET data = 'teste';\n").repeat(1200);
  verifyImportLocally(createImportSQL(fixture, exportedAt).sql, fixture);
  const snapshotText = JSON.stringify(snapshot, null, 2) + '\n';
  mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
  chmodSync(backupDirectory, 0o700);
  const stem = exportedAt.replaceAll(':', '-') + '-revision-' + snapshot.revision;
  const snapshotFile = new URL(stem + '.json', backupDirectory);
  const sqlFile = new URL(stem + '.sql', backupDirectory);
  writeFileSync(snapshotFile, snapshotText, { flag: 'wx', mode: 0o600 });
  writeFileSync(sqlFile, sql, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({
    snapshot: fileURLToPath(snapshotFile),
    sql: fileURLToPath(sqlFile),
    revision: snapshot.revision,
    dayRecords: Object.keys(snapshot.state.days).length,
    dates: new Set(Object.values(snapshot.state.days).map(day => day.date)).size,
    stops: Object.values(snapshot.state.days).reduce((count, day) => count + day.stops.length, 0),
    budgetItems: Object.keys(snapshot.state.budget).length,
    snapshotSha256: sha256(snapshotText),
    stateSha256: sha256(JSON.stringify(snapshot.state)),
    sqlSha256: sha256(sql),
    statementCount: imported.statementCount,
    chunkCount: imported.chunkCount,
    largestStatementBytes: imported.largestStatementBytes,
    localSqliteRoundTrip: true,
    unicodeAndQuotesRoundTrip: true,
    transactionStatementsIncluded: false,
    existingTargetOverwriteBlocked: true,
    historyRowsExported: 1,
    previousHistoryExported: false,
    sessionsExported: false,
  }));
}

main().catch(() => {
  // Error details from assertions or SQLite can contain private data; never print the payload or a diff.
  console.error('Não foi possível exportar e verificar a viagem. Nenhuma importação remota foi executada. Confiram o acesso à origem e tentem novamente.');
  process.exitCode = 1;
});
