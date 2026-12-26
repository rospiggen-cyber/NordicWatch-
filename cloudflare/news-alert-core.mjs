// Staging-only, server-side decision policy and dry-run reservation.
// No network calls, real subscriptions, provider dispatch or production activation.
export const POLICY_VERSION = 'breaking-news-dry-run-v1';
const MINUTE = 60_000;
export const REGIONS = Object.freeze(['SWE','FIN','NOR','DNK','ISL','EST','LVA','LTU','BALTIC','HIGH_NORTH','KALININGRAD']);
export const CATEGORIES = Object.freeze(['DRONE_INCIDENT','AIRSPACE_INCIDENT','MISSILE_INCIDENT','MARITIME_SECURITY','GNSS_DISRUPTION','INFRASTRUCTURE_DISRUPTION','BORDER_INCIDENT','CIVIL_PREPAREDNESS','OFFICIAL_WARNING']);
const LEVEL = Object.freeze({LOW:1,MEDIUM:2,HIGH:3,CRITICAL:4});
const VERIFICATION = ['REPORTED','CORROBORATED','OFFICIALLY_CONFIRMED','DISPUTED','RETRACTED'];
const CHANGES = ['NEW','CONFIRMATION','MATERIAL_FACTS','OFFICIAL_GUIDANCE','CORRECTION','RETRACTION'];
const CORRECTIONS = ['CORRECTION','RETRACTION'];
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const validId = x => typeof x === 'string' && ID.test(x);
const at = x => {
  if (typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)) return NaN;
  const parsed=Date.parse(x);
  return Number.isFinite(parsed)&&new Date(parsed).toISOString()===x.replace(/(\d{2}:\d{2}:\d{2})Z$/,'$1.000Z')?parsed:NaN;
};
const allow = (list,value,universe) => Array.isArray(list) && list.length > 0 && list.every(x=>universe.includes(x)) && list.includes(value);
const own = (o,k) => Object.hasOwn(o,k);
const synthetic = e => e?.origin === 'SYNTHETIC' || ['synthetic','test','mock','fixture','demo','traceTest'].some(k=>Boolean(e?.[k]));

function safeSource(ref, registry, testOnly, revisionAt) {
  if (!ref || !validId(ref.sourceId) || !Array.isArray(registry)) return null;
  const candidates = registry.filter(x=>x?.id===ref.sourceId);
  if (candidates.length!==1) return null;
  const src=candidates[0];
  // Source registry is operator-controlled server configuration. Approval must
  // cover this use (not just display or collection). No default approvals.
  if (src.pushUseApproved!==true || src.testOnly!==testOnly || !['OFFICIAL','RELIABLE_MEDIA'].includes(src.kind) || !validId(src.independenceGroup)) return null;
  let url, origin;
  try { url=new URL(ref.url); origin=new URL(src.origin); } catch { return null; }
  if (origin.protocol!=='https:' || origin.href!==origin.origin+'/' || url.origin!==origin.origin || url.username || url.password || url.pathname==='/' || url.hash) return null;
  const published=at(ref.publishedAt);
  if (!Number.isFinite(published) || published>revisionAt || ref.health!=='HEALTHY' || !['SUPPORTS','CONFIRMS','CORRECTS','RETRACTS'].includes(ref.relation)) return null;
  // citesAuthorityVerified is supplied by the canonical-event reviewer, never
  // inferred from a title, publisher, or string match.
  return {kind:src.kind,group:src.independenceGroup,relation:ref.relation,published,citesAuthority:ref.citesAuthorityVerified===true};
}

function decide(reason, event, now, extra={}) {
  return {policyVersion:POLICY_VERSION,mode:'DRY_RUN',delivery:'NONE',eligible:false,reason,
    eventId:validId(event?.eventId)?event.eventId:null,
    revision:Number.isSafeInteger(event?.revision)&&event.revision>0?event.revision:null,
    evaluatedAt:new Date(now).toISOString(),...extra};
}

/**
 * Evaluate a canonical server-reviewed event, not an article or client input.
 * prior reflects earlier dry-run reservations for this same recipient/event.
 * This function has no capability to send a notification.
 */
export function evaluateNewsAlert(event, subscriber, policy={}, prior=null, now=Date.now()) {
  const deny=reason=>decide(reason,event,now);
  if (policy.environment!=='STAGING' || policy.mode!=='DRY_RUN' || policy.enabled!==true || policy.killSwitch!==false) return deny('DISABLED');
  if (!event || !validId(event.eventId) || !Number.isSafeInteger(event.revision) || event.revision<1) return deny('INVALID_EVENT');
  if (!subscriber || !validId(subscriber.key) || subscriber.environment!=='STAGING' || subscriber.optedIn!==true || subscriber.testOptIn!==true) return deny('NO_STAGING_OPT_IN');
  const testOnly=synthetic(event);
  if (testOnly ? event.origin!=='SYNTHETIC' || policy.allowSynthetic!==true : event.origin!=='PUBLIC_CANONICAL') return deny('ORIGIN_NOT_ALLOWED');
  if (event.replay || event.replayed || event.backfill || event.cachedTest || event.historicalImport || event.isRepublished) return deny('REPLAY_OR_BACKFILL');
  if (event.reviewStatus!=='APPROVED' || event.sourceHealth!=='ADEQUATE') return deny('REVIEW_OR_COVERAGE_REQUIRED');
  if (!REGIONS.includes(event.region) || !CATEGORIES.includes(event.category) || !own(LEVEL,event.priority) || !VERIFICATION.includes(event.verification)) return deny('INVALID_CLASSIFICATION');
  if (!CHANGES.includes(event.change) || (event.change==='NEW')!==(event.revision===1) || event.change==='CONFIRMATION'&&!['CORROBORATED','OFFICIALLY_CONFIRMED'].includes(event.verification)) return deny('NOT_MATERIAL');
  const correction=CORRECTIONS.includes(event.change);
  if (event.change==='NEW' && event.historical===true) return deny('HISTORICAL_EVENT');
  if (prior && event.revision<=prior.lastRevision) return deny('DUPLICATE_OR_OLDER_REVISION');
  if (correction && prior?.reserved!==true) return deny('NO_PRIOR_NOTICE');
  if (event.verification==='RETRACTED' && event.change!=='RETRACTION' || event.change==='RETRACTION' && event.verification!=='RETRACTED' || event.verification==='DISPUTED' && event.change!=='CORRECTION') return deny('DISPUTED_OR_RETRACTED');
  if (!allow(subscriber.regions,event.region,REGIONS) || !allow(subscriber.categories,event.category,CATEGORIES)) return deny('PREFERENCES');
  const min=subscriber.minimumPriority??'HIGH';
  if (!['MEDIUM','HIGH','CRITICAL'].includes(min)) return deny('PREFERENCES');
  if (!correction && (event.priority==='LOW' || LEVEL[event.priority]<LEVEL[min])) return deny('PRIORITY_BELOW_MINIMUM');
  const firstAt=at(event.firstPublishedAt), revisionAt=at(event.revisionPublishedAt), storedAt=at(event.canonicalStoredAt);
  if (![firstAt,revisionAt,storedAt].every(Number.isFinite) || firstAt>revisionAt || revisionAt>storedAt || storedAt>now || event.change==='NEW' && firstAt!==revisionAt) return deny('INVALID_TIMESTAMPS');
  const maxAge=policy.freshnessMinutes??30;
  if (!Number.isInteger(maxAge)||maxAge<1||maxAge>60) return deny('INVALID_POLICY');
  if (now-revisionAt>maxAge*MINUTE) return deny('EXPIRED');
  const refs=event.sources;
  if (!Array.isArray(refs) || !refs.length || refs.length>20) return deny('NO_APPROVED_SOURCE');
  const sources=refs.map(ref=>safeSource(ref,policy.approvedSources,testOnly,revisionAt)).filter(Boolean);
  const supporting=sources.filter(x=>['SUPPORTS','CONFIRMS'].includes(x.relation));
  const authoritative=x=>x.kind==='OFFICIAL'||x.citesAuthority;
  const confirms=supporting.some(x=>x.kind==='OFFICIAL'&&x.relation==='CONFIRMS');
  if (correction) {
    const relevant=event.change==='RETRACTION'?'RETRACTS':'CORRECTS';
    if (!sources.some(x=>x.relation===relevant&&authoritative(x)&&x.published===revisionAt)) return deny('CORRECTION_SOURCE_REQUIRED');
  }
  if (!correction||!['DISPUTED','RETRACTED'].includes(event.verification)) {
    if (!supporting.some(x=>x.published===revisionAt)) return deny('NO_APPROVED_REVISION_SOURCE');
    if (event.verification==='OFFICIALLY_CONFIRMED'&&!confirms || event.verification==='CORROBORATED'&&new Set(supporting.map(x=>x.group)).size<2 || event.verification==='REPORTED'&&!supporting.some(authoritative)) return deny('VERIFICATION_GATE');
    if (event.priority==='CRITICAL' && (event.verification!=='OFFICIALLY_CONFIRMED'||!confirms||!['OFFICIAL_WARNING','CONFIRMED_MAJOR_INCIDENT'].includes(event.criticalBasis))) return deny('CRITICAL_REQUIRES_OFFICIAL_CONFIRMATION');
  }
  const label=correction?(event.change==='RETRACTION'?'RETRACTION':'CORRECTION'):event.change==='NEW'?'NEW':'UPDATE';
  const verificationLabel={REPORTED:'Reported',CORROBORATED:'Corroborated',OFFICIALLY_CONFIRMED:'Officially confirmed',DISPUTED:'Disputed',RETRACTED:'Retracted'}[event.verification];
  const categoryLabel={DRONE_INCIDENT:'Drone incident',AIRSPACE_INCIDENT:'Airspace incident',MISSILE_INCIDENT:'Missile-related report',MARITIME_SECURITY:'Maritime security',GNSS_DISRUPTION:'GNSS disruption',INFRASTRUCTURE_DISRUPTION:'Infrastructure disruption',BORDER_INCIDENT:'Border incident',CIVIL_PREPAREDNESS:'Civil preparedness',OFFICIAL_WARNING:'Official warning'}[event.category];
  return decide('ELIGIBLE_DRY_RUN',event,now,{eligible:true,testOnly,priority:event.priority,verification:event.verification,
    label,publicationAt:event.revisionPublishedAt,canonicalStoredAt:event.canonicalStoredAt,expiresAt:new Date(revisionAt+maxAge*MINUTE).toISOString(),
    preview:{title:`TEST · NordicWatch ${label}`,body:`${event.region} · ${categoryLabel} · ${verificationLabel}. Open NordicWatch for details.`,eventId:event.eventId}});
}

/** Atomic, durable-storage adapter. No dispatcher is attached. */
export async function reserveNewsAlert(storage,event,subscriber,policy,now=Date.now()) {
  if (!storage || typeof storage.transaction!=='function') throw Error('Transactional storage required');
  // Invalid IDs and disabled/cross-environment requests must not create keys.
  if (!validId(event?.eventId)||!validId(subscriber?.key)||!Number.isSafeInteger(event?.revision)||event.revision<1 || policy?.environment!=='STAGING'||policy?.mode!=='DRY_RUN'||policy?.enabled!==true||policy?.killSwitch!==false||subscriber.environment!=='STAGING'||subscriber.optedIn!==true||subscriber.testOptIn!==true) return evaluateNewsAlert(event,subscriber,policy,null,now);
  const scope=synthetic(event)?'test':'public';
  const prefix=`nw-news-dry-run:v1:${scope}:${subscriber.key}:${event.eventId}`;
  return storage.transaction(async tx=>{
    const stateKey=prefix+':state', prior=await tx.get(stateKey);
    const decision=evaluateNewsAlert(event,subscriber,policy,prior,now);
    const revisionKey=prefix+':'+event.revision;
    // Keep an immutable successful reservation; the latest decision for a
    // suppressed revision may be re-evaluated after preferences/health change.
    if (decision.eligible) {
      const outboxKey=revisionKey+':outbox';
      if (await tx.get(outboxKey)) return decide('DUPLICATE_OR_OLDER_REVISION',event,now);
      await tx.put(outboxKey,{...decision,status:'DRY_RUN_ONLY'});
      await tx.put(stateKey,{lastRevision:event.revision,reserved:true});
    }
    // A repeat may not overwrite the original successful audit record.
    const auditKey=revisionKey+':audit', previous=await tx.get(auditKey);
    if (!previous?.eligible) await tx.put(auditKey,decision);
    return decision;
  });
}
