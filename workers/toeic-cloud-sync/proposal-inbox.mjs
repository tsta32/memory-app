import library from '../../sentence-library.js';
import wordQuiz from '../../word-quiz.js';

const digest = /^[0-9a-f]{64}$/;
const revision = /^[0-9a-f]{40}$/;
const maxBytes = 32 * 1024;
const maxOpen = 8;
const maxAgeSeconds = 7 * 86400;
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function proposalInbox(request, env, pathname, reply, readRequest, oversized, configuration) {
  const kv = env.TOEIC_SYNC_KV;
  if (env.SENTENCE_PROPOSALS_ENABLED !== 'true') return reply({ error: 'Proposal inbox unavailable' }, 404);
  const credential = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{12,80})$/)?.[1];
  if (!credential) return reply({ error: 'Authentication required' }, 401);
  const profile = await configuration(credential);
  if (!profile || profile.mode !== 'delta' || profile.paused) return reply({ error: 'Proposal inbox unavailable' }, 404);
  if (request.headers.get('X-Memory-Generation') !== profile.generation && pathname !== '/proposals/publish') {
    return reply({ error: 'Proposal generation unavailable' }, 409);
  }
  const query=new URL(request.url).searchParams;
  const wordGrades=query.get('word-grades')==='1';
  const japanese=query.get('japanese-expressions')==='1';
  const corrections=query.get('japanese-corrections')==='1';
  const literals=query.get('japanese-literals')==='1';
  const prefix = `proposal:${credential}:${profile.generation}:`;
  if (pathname === '/proposals/list') {
    if (!profile.devices.includes(request.headers.get('X-Memory-Device'))) return reply({ error: 'Device required' }, 403);
    const list = await kv.list({ prefix, limit: maxOpen });
    if (!list.list_complete) return reply({ error: 'Proposal inbox needs maintenance' }, 503);
    const wordRanges=query.get('word-ranges')==='1';
    const visible=list.keys.filter(key=>(wordRanges||key.metadata?.kind!==wordQuiz.rangeProposalKind)&&
      (wordGrades||key.metadata?.kind!==wordQuiz.gradeProposalKind)&&
      (japanese||key.metadata?.kind!==wordQuiz.japanese.proposalKind)&&
      (corrections||key.metadata?.kind!==wordQuiz.japanese.correctionKind)&&
      (literals||key.metadata?.kind!==wordQuiz.japanese.literalKind));
    return reply({ batches: visible.map(key => key.name.slice(prefix.length)).filter(key => digest.test(key)) });
  }
  const id = pathname.match(/^\/proposals\/read\/([a-f0-9]{64})$/)?.[1];
  if (id) {
    if (!profile.devices.includes(request.headers.get('X-Memory-Device'))) return reply({ error: 'Device required' }, 403);
    const batch = await kv.get(prefix + id, 'json');
    return batch&&(wordGrades||batch.proposal?.kind!==wordQuiz.gradeProposalKind)&&(japanese||batch.proposal?.kind!==wordQuiz.japanese.proposalKind)&&(corrections||batch.proposal?.kind!==wordQuiz.japanese.correctionKind)&&(literals||batch.proposal?.kind!==wordQuiz.japanese.literalKind) ? reply(batch) : reply({ error: 'Proposal unavailable' }, 404);
  }
  if (pathname !== '/proposals/publish') return reply({ error: 'Unknown proposal route' }, 404);
  if (request.headers.has('Origin')) return reply({ error: 'Publisher required' }, 403);
  let bytes, batch;
  try {
    bytes = await readRequest(request, maxBytes);
    if (bytes === oversized) return reply({ error: 'Proposal too large' }, 413);
    batch = JSON.parse(decoder.decode(bytes));
    if (Object.keys(batch).sort().join(',') !== 'proposal,revision' ||
        !revision.test(batch.revision)) throw Error();
    if(batch.proposal?.kind===wordQuiz.japanese.literalKind){
      batch={revision:batch.revision,proposal:wordQuiz.japanese.literalProposal(batch.proposal)};
    }else if(batch.proposal?.kind===wordQuiz.japanese.correctionKind){
      const proposal=await wordQuiz.japanese.correctionProposal(batch.proposal);
      if(proposal.entries.some(row=>row.after.createdAt>Date.now()+300000))throw Error();
      batch={revision:batch.revision,proposal};
    }else if(batch.proposal?.kind===wordQuiz.japanese.proposalKind){
      batch={revision:batch.revision,proposal:wordQuiz.japanese.proposal(batch.proposal)};
    }else if(batch.proposal?.kind===wordQuiz.rangeProposalKind){
      batch={revision:batch.revision,proposal:wordQuiz.rangeProposal(batch.proposal)};
    }else if(batch.proposal?.kind===wordQuiz.gradeProposalKind){
      const proposal=wordQuiz.gradeProposal(batch.proposal,true);
      if(proposal.at>Date.now()+300000)throw Error();
      batch={revision:batch.revision,proposal};
    }else{
      if(batch.proposal.changes.length > 50||!library.proposalEntries(batch.proposal).length)throw Error();
      // Rebuild the allowlisted payload so unrelated data cannot enter KV.
      batch = { revision: batch.revision, proposal: {
        kind: batch.proposal.kind, version: batch.proposal.version, changes: batch.proposal.changes.map(change => ({
          id: change.id,
          before: change.before === null ? null : Object.fromEntries(Object.keys(change.after).map(field => [field, change.before[field]])),
          after: change.after
        }))
      } };
    }
  } catch { return reply({ error: 'Invalid sentence proposal' }, 400); }
  const text = JSON.stringify(batch);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (await kv.get(prefix + hash)) return reply({ id: hash });
  const list = await kv.list({ prefix, limit: maxOpen });
  if (!list.list_complete || list.keys.length >= maxOpen) return reply({ error: 'Proposal inbox full' }, 409);
  await kv.put(prefix + hash, text, { expirationTtl: maxAgeSeconds, metadata:{kind:batch.proposal.kind} });
  return reply({ id: hash }, 201);
}
