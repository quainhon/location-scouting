import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generateKeyPair, SignJWT } from 'jose';
import { onRequest } from '../shared/access';
import type { D1Database } from '../functions/d1-types';

const keys = vi.hoisted(() => ({ publicKey: undefined as CryptoKey | undefined }));
vi.mock('jose', async importOriginal => ({
  ...await importOriginal<typeof import('jose')>(),
  createRemoteJWKSet: () => async () => keys.publicKey,
}));
const origin = 'https://locationscout.quainhon.com';
const audience = '0463dbfae2e1d08d67e6e0bf86d091c0eb5324f999522dd892d223ad08ff9214';
let privateKey: CryptoKey;
beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  keys.publicKey = pair.publicKey;
});
async function sign(aud: string) {
  return new SignJWT({ type: 'app', email:'test@example.com' }).setProtectedHeader({alg:'RS256'})
    .setIssuer('https://silent-night-2671.cloudflareaccess.com').setSubject('test').setAudience(aud)
    .setExpirationTime('1m').sign(privateKey);
}
async function call(token: string, host = origin) {
  const request = new Request(host + '/api/contacts', {headers:{
    Origin:'https://qncc.quainhon.com', 'Cf-Access-Jwt-Assertion':token,
  }});
  const db = {prepare: () => ({all: async () => ({results:[]})})} as unknown as D1Database;
  return onRequest({request,env:{location_scout_db:db}});
}
describe('Directory Access', () => {
  it('rejects missing, invalid, wrong-app and alternate-host login', async () => {
    for (const token of ['', 'invalid', await sign('different-app')]) expect((await call(token)).status).toBe(401);
    expect((await call(await sign(audience), 'https://example.com')).status).toBe(401);
  });
  it('permits a verified LC session to read the summary from QNCC', async () => {
    const response = await call(await sign(audience));
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('https://qncc.quainhon.com');
    expect(await response.json()).toEqual({contacts:[]});
  });
});
