'use strict';

const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { plan } = require('./plan-sentence-proposal.cjs');
const { getSnapshot } = require('./sync-sentence-library.cjs');
const { inspect } = require('../sync-integrity');
const { key } = require('../card-overrides');
const wordQuiz = require('../word-quiz');

const endpoint = 'https://toeic-cloud-sync.tsta32.workers.dev/proposals/publish';

async function main() {
  const [directory, revision, file, runId] = process.argv.slice(2);
  const code = process.env.MEMORY_APP_SYNC_CODE;
  if (process.env.GITHUB_REPOSITORY !== 'tsta32/memory-app-private' ||
      process.env.GITHUB_REF !== 'refs/heads/main' || !directory ||
      !/^[a-f0-9]{40}$/.test(revision || '') ||
      !/^memory-library\/(?:proposals|word-quiz-ranges|word-quiz-grades|japanese-expressions|japanese-corrections|japanese-literals)-[0-9]+(?:-[0-9]+)?\.json$/.test(file || '') ||
      !/^[0-9]+$/.test(runId || '') || !/^[A-Za-z0-9_-]{12,80}$/.test(code || '')) {
    throw Error('Invalid private workflow inputs');
  }
  execFileSync('git', ['merge-base', '--is-ancestor', revision, 'HEAD'], { cwd: directory, stdio: 'ignore' });
  const status = JSON.parse(fs.readFileSync(path.join(directory, 'memory-library/status.json')));
  const raw = fs.readFileSync(path.join(directory, 'memory-library/catalog.json'));
  const checkedAt = Date.parse(status.checkedAt), age = Date.now() - checkedAt;
  if (status.source !== 'worker-get' || status.workflowRunId !== runId || status.version !== 1 ||
      status.snapshotVersion !== 1 || status.hashVersion !== 1 || status.storageKeyCount !== 7 ||
      status.conflictCount !== 0 || !/^[a-f0-9]{64}$/.test(status.snapshotSha256) ||
      !(age >= 0 && age < 15 * 60 * 1000) ||
      createHash('sha256').update(raw).digest('hex') !== status.catalogSha256) {
    throw Error('A matching fresh catalog run is required');
  }
  const catalog = JSON.parse(raw);
  if (catalog.kind !== 'memory-app-sentence-catalog' || catalog.version !== 1 ||
      catalog.cards.length !== status.cardCount) throw Error('Unexpected catalog format');
  let proposal = JSON.parse(execFileSync('git', ['show', revision + ':' + file], { cwd: directory, stdio: ['ignore','pipe','ignore'] }));
  const grades=file.startsWith('memory-library/word-quiz-grades-');
  const japanese=file.startsWith('memory-library/japanese-expressions-');
  const corrections=file.startsWith('memory-library/japanese-corrections-');
  const literals=file.startsWith('memory-library/japanese-literals-');
  if (literals || corrections || japanese || grades || file.startsWith('memory-library/word-quiz-ranges-')) {
    proposal = literals ? wordQuiz.japanese.literalProposal(proposal) : corrections ? await wordQuiz.japanese.correctionProposal(proposal) : japanese ? wordQuiz.japanese.proposal(proposal) : grades ? wordQuiz.gradeProposal(proposal,true) : wordQuiz.rangeProposal(proposal);
    if(literals){
      if(!Array.isArray(catalog.japaneseExpressions))throw Error('Japanese literal export missing');
      const rows=new Map(catalog.japaneseExpressions.map(row=>[row.id,row]));
      for(const entry of proposal.entries){
        const row=rows.get(entry.target);
        if(!row||row.ja!==entry.ja||row.ko!==entry.ko||
           (row.literalId!==entry.previous&&(row.literalId!==entry.id||row.literal!==entry.text)))throw Error('Stale Japanese literal catalog');
      }
    }
    if (!grades&&!japanese&&!corrections&&!literals) {
      const catalogCards = new Map(catalog.cards.map(card => [card.id, card]));
      for (const entry of proposal.entries) {
        if (!await wordQuiz.resolve(catalogCards.get(entry.cardId), entry)) throw Error('Stale catalog range');
      }
    }
    const snapshot = await getSnapshot(code);
    const integrity = inspect(snapshot);
    if (integrity.conflictCount !== 0 ||
        createHash('sha256').update(integrity.canonical).digest('hex') !== status.snapshotSha256) {
      throw Error('Worker snapshot changed after the catalog refresh');
    }
    const cards = new Map(JSON.parse(snapshot.srs_cards_v2).cards.map(card => [key(card), {...card, id:key(card)}]));
    const settings=JSON.parse(snapshot.srs_settings_v1);
    const result=literals?wordQuiz.japanese.applyLiterals(settings,proposal):corrections?await wordQuiz.japanese.applyCorrections(settings,proposal):japanese?wordQuiz.japanese.apply(settings,proposal):grades?await wordQuiz.applyGrades(settings,cards,proposal):await wordQuiz.applyRanges(settings,cards,proposal);
    if (result.blocked) throw Error('Word proposal preflight is blocked');
    if (!result.changed&&!result.added) {
      console.log('All requested word changes are already present in the verified Worker profile.');
      return;
    }
  } else {
    const results = plan(proposal, catalog.cards);
    if (results.some(result => result.status.startsWith('blocked'))) throw Error('Proposal preflight is blocked');
    if (results.every(result => result.status === 'already-applied')) {
      console.log('All entries are already present in the verified Worker catalog.');
      return;
    }
  }
  const body=JSON.stringify({revision,proposal});
  if(Buffer.byteLength(body)>32*1024)throw Error('Proposal too large');
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' },
    body
  });
  if (!response.ok) throw Error('Proposal inbox rejected the request (HTTP ' + response.status + ')');
  const result = await response.json();
  if (!/^[a-f0-9]{64}$/.test(result.id || '')) throw Error('Unexpected mailbox receipt');
  console.log('Queued proposal ' + result.id + '. Confirm application via a fresh catalog refresh.');
}

main().catch(error => {
  // Git and network failures can carry private context in their underlying exception.
  console.error(error.message.startsWith('Proposal inbox rejected') ? error.message :
    'Publishing stopped. Check the private workflow inputs, catalog freshness and preflight.');
  process.exitCode = 1;
});
