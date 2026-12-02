const http = require('http');
http.get({ host: '127.0.0.1', port: 3000, path: '/api/analytics/overview' }, (r) => {
  let d = '';
  r.on('data', (c) => (d += c));
  r.on('end', () => {
    console.log('STATUS', r.statusCode);
    console.log(d.slice(0, 2000));
  });
}).on('error', (e) => console.log('ERR', e.message));
