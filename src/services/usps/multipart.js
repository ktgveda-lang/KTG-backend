'use strict';

function parseMultipart(buffer, contentType) {
  const match = /boundary="?([^";]+)"?/i.exec(contentType || '');
  if (!match) return [];
  const delimiter = Buffer.from(`--${match[1]}`);
  const parts = [];

  let pos = buffer.indexOf(delimiter);
  while (pos !== -1) {
    const start = pos + delimiter.length;
    if (buffer.slice(start, start + 2).toString() === '--') break;
    const next = buffer.indexOf(delimiter, start);
    if (next === -1) break;

    let chunk = buffer.slice(start, next);
    if (chunk.slice(0, 2).toString() === '\r\n') chunk = chunk.slice(2);
    const split = chunk.indexOf('\r\n\r\n');
    if (split !== -1) {
      const headers = {};
      chunk
        .slice(0, split)
        .toString('utf8')
        .split('\r\n')
        .forEach((line) => {
          const i = line.indexOf(':');
          if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
        });
      let body = chunk.slice(split + 4);
      if (body.slice(-2).toString() === '\r\n') body = body.slice(0, -2);
      if ((headers['content-transfer-encoding'] || '').toLowerCase() === 'base64') body = Buffer.from(body.toString('utf8'), 'base64');
      const disposition = headers['content-disposition'] || '';
      parts.push({
        name: (/\bname="?([^";]+)"?/i.exec(disposition) || [])[1] || '',
        filename: (/filename="?([^";]+)"?/i.exec(disposition) || [])[1] || '',
        contentType: headers['content-type'] || '',
        headers,
        body,
      });
    }
    pos = next;
  }
  return parts;
}

module.exports = { parseMultipart };
