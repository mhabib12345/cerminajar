const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Tangani seluruh request API proxy (/api)
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS });
      }
      if (!env.GAS_URL) {
        return new Response(
          JSON.stringify({ status: 'err', message: 'GAS_URL belum dikonfigurasi di Settings > Variables and Secrets.' }),
          { status: 500, headers: { ...CORS, 'Content-Type': 'application/json;charset=utf-8' } }
        );
      }

      const targetUrl = new URL(env.GAS_URL);
      url.searchParams.forEach((v, k) => targetUrl.searchParams.set(k, v));

      try {
        let gasRes;
        if (request.method === 'GET') {
          gasRes = await fetch(targetUrl.toString(), { method: 'GET', redirect: 'follow' });
        } else if (request.method === 'POST') {
          const bodyText = await request.text();
          gasRes = await fetch(targetUrl.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: bodyText,
            redirect: 'follow',
          });
        } else {
          return new Response(JSON.stringify({ status: 'err', message: 'Method tidak didukung.' }), {
            status: 405,
            headers: { ...CORS, 'Content-Type': 'application/json;charset=utf-8' },
          });
        }

        return new Response(await gasRes.text(), {
          status: gasRes.status,
          headers: { ...CORS, 'Content-Type': 'application/json;charset=utf-8' },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({ status: 'err', message: 'Gagal terhubung ke GAS: ' + err.message }),
          { status: 502, headers: { ...CORS, 'Content-Type': 'application/json;charset=utf-8' } }
        );
      }
    }

    // Sajikan file statis dari folder public/
    return env.ASSETS.fetch(request);
  },
};
