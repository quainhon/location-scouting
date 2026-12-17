import { createRemoteJWKSet, jwtVerify } from 'jose';
import { directoryResponse } from './directory.mjs';
import type { D1Database } from '../functions/d1-types';

const issuer = 'https://silent-night-2671.cloudflareaccess.com';
const audience = '0463dbfae2e1d08d67e6e0bf86d091c0eb5324f999522dd892d223ad08ff9214';
const keys = createRemoteJWKSet(new URL(issuer + '/cdn-cgi/access/certs'));

export async function onRequest({ request, env }: {
  request: Request; env: { location_scout_db: D1Database };
}) {
  try {
    const token = request.headers.get('Cf-Access-Jwt-Assertion');
    if (!token || new URL(request.url).origin !== 'https://locationscout.quainhon.com') throw new Error();
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'sub', 'email'],
    });
    if (payload.type !== 'app' || !payload.email) throw new Error();
  } catch {
    return Response.json({ error: 'Vui lòng đăng nhập Location Scout.' }, {
      status: 401, headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  return directoryResponse(request, env.location_scout_db);
}
