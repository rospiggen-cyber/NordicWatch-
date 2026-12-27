import * as oauth from 'oauth4webapi';
import {validIdentity} from './access.mjs';

const FLOW='__Host-nw_flow', SESSION='__Host-nw_session';
export const MFA_CLAIM='https://nordicwatch.eu/claims/mfa';
const FLOW_MS=600_000, SESSION_MS=1_800_000;
const HEADERS={'cache-control':'private, no-store, max-age=0','pragma':'no-cache','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const json=(value,status=200)=>Response.json(value,{status,headers:HEADERS});
function redirect(location,cookies=[],eventId=null){const headers=new Headers({...HEADERS,location});if(eventId)headers.set('x-nw-login-event',eventId);for(const value of cookies)headers.append('set-cookie',value);return new Response(null,{status:303,headers});}
const cookie=(name,value,maxAge)=>`${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
const clear=name=>cookie(name,'',0);
const tokenFormat=/^[A-Za-z0-9_-]{43,128}$/;
function browserToken(request,name){const values=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));if(values.length!==1)return null;const token=values[0].slice(name.length+1);return tokenFormat.test(token)?token:null;}
async function hash(token){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function db(env){if(!env.IDENTITY_DB||typeof env.IDENTITY_DB.withSession!=='function')throw Error('identity_db');return env.IDENTITY_DB.withSession('first-primary');}
function config(env){
  if(env.IDENTITY_ADAPTER_ENABLED!=='1')throw Error('disabled');
  const issuer=new URL(env.OIDC_ISSUER),publicOrigin=new URL(env.PUBLIC_ORIGIN);
  if(issuer.protocol!=='https:'||issuer.href!==issuer.origin+'/'||issuer.username||issuer.password||publicOrigin.protocol!=='https:'||publicOrigin.origin!==env.PUBLIC_ORIGIN||publicOrigin.username||publicOrigin.password||!env.OIDC_CLIENT_ID||!env.OIDC_CLIENT_SECRET)throw Error('config');
  return {issuer:issuer.href,origin:publicOrigin.origin,callback:publicOrigin.origin+'/auth/callback',client:{client_id:env.OIDC_CLIENT_ID,id_token_signed_response_alg:'RS256'},as:{issuer:issuer.href,authorization_endpoint:issuer.href+'authorize',token_endpoint:issuer.href+'oauth/token',jwks_uri:issuer.href+'.well-known/jwks.json',id_token_signing_alg_values_supported:['RS256']}};
}
async function purge(env,now){await db(env).prepare('DELETE FROM auth_flows WHERE expires_at<=?').bind(now).run();await db(env).prepare('DELETE FROM identity_sessions WHERE expires_at<=?').bind(now).run();}
async function revoke(request,env){const token=browserToken(request,SESSION);if(token)await db(env).prepare('DELETE FROM identity_sessions WHERE session_hash=?').bind(await hash(token)).run();}
export function createIdentity({clock=()=>Date.now(),http=fetch}={}){
  return {async fetch(request,env){
    const url=new URL(request.url),path=url.pathname,now=clock();
    try{
      // Only a private HTTP service binding is configured. This check is not an external authentication boundary.
      if(url.origin!=='https://identity.internal'||!Number.isSafeInteger(now)||now<0)return json({error:'not_found'},404);
      const c=config(env);
      if(path==='/session'&&request.method==='GET'){
        const token=browserToken(request,SESSION);if(!token)return json({error:'sign_in_required'},401);
        const row=await db(env).prepare('SELECT issuer,subject,email,mfa FROM identity_sessions WHERE session_hash=? AND expires_at>?').bind(await hash(token),now).first();
        if(!row)return json({error:'sign_in_required'},401);
        const identity={issuer:row.issuer,subject:row.subject,email:row.email,verified:true,mfa:row.mfa===1};
        return validIdentity(identity,c.issuer)?json(identity):json({error:'sign_in_required'},401);
      }
      if(['/auth/login','/auth/register','/auth/recover'].includes(path)&&request.method==='GET'){
        await purge(env,now);
        // Bound pending-flow storage; provider abuse controls and edge rate limits still mandatory.
        const browser=oauth.generateRandomState(),state=oauth.generateRandomState(),verifier=oauth.generateRandomCodeVerifier(),nonce=oauth.generateRandomNonce();
        const old=browserToken(request,FLOW);if(old)await db(env).prepare('DELETE FROM auth_flows WHERE browser_hash=?').bind(await hash(old)).run();
        const result=await db(env).prepare(`INSERT INTO auth_flows(browser_hash,state,verifier,nonce,expires_at) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM auth_flows)<1000`).bind(await hash(browser),state,verifier,nonce,now+FLOW_MS).run();
        if(result.meta.changes!==1)return json({error:'try_again'},503);
        const target=new URL(c.as.authorization_endpoint);target.search=new URLSearchParams({response_type:'code',client_id:c.client.client_id,redirect_uri:c.callback,scope:'openid email profile',state,nonce,code_challenge:await oauth.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',prompt:'login',max_age:'600'}).toString();
        if(path==='/auth/register')target.searchParams.set('screen_hint','signup');
        if(env.OIDC_CONNECTION)target.searchParams.set('connection',env.OIDC_CONNECTION);
        // Recovery is the hosted login's provider-supported recovery flow, not a local password reset.
        return redirect(target.href,[cookie(FLOW,browser,FLOW_MS/1000)]);
      }
      if(path==='/auth/callback'&&request.method==='GET'){
        const browser=browserToken(request,FLOW),states=url.searchParams.getAll('state');
        if(!browser||states.length!==1||!tokenFormat.test(states[0])||url.search.length>8192)return redirect(c.origin+'/auth/status',[clear(FLOW)]);
        // Consume once before network exchange; invalid state cannot consume another browser's transaction.
        const row=await db(env).prepare('DELETE FROM auth_flows WHERE browser_hash=? AND state=? AND expires_at>? RETURNING state,verifier,nonce').bind(await hash(browser),states[0],now).first();
        if(!row)return redirect(c.origin+'/auth/status',[clear(FLOW)]);
        try{
          const params=oauth.validateAuthResponse(c.as,c.client,url.searchParams,row.state);
          const response=await oauth.authorizationCodeGrantRequest(c.as,c.client,oauth.ClientSecretPost(env.OIDC_CLIENT_SECRET),params,c.callback,row.verifier,{[oauth.customFetch]:http});
          const tokens=await oauth.processAuthorizationCodeResponse(c.as,c.client,response,{expectedNonce:row.nonce,maxAge:600,requireIdToken:true});
          await oauth.validateApplicationLevelSignature(c.as,response,{[oauth.customFetch]:http});
          const claims=oauth.getValidatedIdTokenClaims(tokens);
          const mfa=claims?.[MFA_CLAIM]===true; // Only a signed, provider-defined, trusted claim; never role or user metadata.
          const identity={issuer:claims?.iss,subject:claims?.sub,email:claims?.email,verified:claims?.email_verified===true,mfa};
          if(!validIdentity(identity,c.issuer))return redirect(c.origin+'/auth/status',[clear(FLOW)]);
          const session=oauth.generateRandomState(),issued=clock(),expires=Math.min(issued+SESSION_MS,claims.exp*1000);
          if(!Number.isSafeInteger(issued)||!Number.isSafeInteger(expires)||expires<=issued)return redirect(c.origin+'/auth/status',[clear(FLOW)]);
          // Rotate on successful login, revoke old application session; never retain OAuth tokens.
          await revoke(request,env);
          await db(env).prepare('INSERT INTO identity_sessions(session_hash,issuer,subject,email,mfa,expires_at) VALUES(?,?,?,?,?,?)').bind(await hash(session),identity.issuer,identity.subject,identity.email,mfa?1:0,expires).run();
          return redirect(c.origin+'/beta/welcome',[clear(FLOW),cookie(SESSION,session,Math.floor((expires-issued)/1000))],crypto.randomUUID());
        }catch{return redirect(c.origin+'/auth/status',[clear(FLOW)])}
      }
      if(path==='/auth/logout'&&request.method==='POST'){
        if(request.headers.get('origin')!==c.origin)return json({error:'request_forbidden'},403);
        await revoke(request,env);
        const pending=browserToken(request,FLOW);if(pending)await db(env).prepare('DELETE FROM auth_flows WHERE browser_hash=?').bind(await hash(pending)).run();
        const target=new URL('v2/logout',c.issuer);target.search=new URLSearchParams({client_id:c.client.client_id,returnTo:c.origin+'/'}).toString();
        return redirect(target.href,[clear(SESSION),clear(FLOW)]);
      }
      return json({error:'not_found'},404);
    }catch{return json({error:'identity_unavailable'},503)}
  },async scheduled(_event,env,ctx){ctx.waitUntil(purge(env,clock()))}};
}
export default createIdentity();
