const PROTECTED = /\.(ya?ml|tsv)$/;

function splitSegments(cmd) {
  const lines = cmd.split('\n');
  const segments = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = [];
    let cur = '';
    let quote = null;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (quote) {
        if (c === quote) quote = null;
        else if (c === '\\' && quote === '"') cur += line[j++];
        cur += c;
        continue;
      }
      if (c === "'" || c === '"') {
        quote = c;
        cur += c;
        continue;
      }
      if (c === ';' || c === '|' || (c === '&' && line[j + 1] === '&')) {
        if (c === '&' || (c === '|' && line[j + 1] === '|')) j++;
        parts.push(cur);
        cur = '';
        continue;
      }
      cur += c;
    }
    parts.push(cur);
    let body = '';
    const heredoc = line.match(/<<-?\s*['"]?(\w+)['"]?/);
    if (heredoc) {
      const end = new RegExp(`^\\s*${heredoc[1]}\\s*$`);
      const bodyLines = [];
      while (i + 1 < lines.length && !end.test(lines[i + 1])) bodyLines.push(lines[++i]);
      i++;
      body = bodyLines.join('\n');
    }
    const kept = parts.map((p) => p.trim()).filter(Boolean);
    kept.forEach((text, k) => segments.push({ text, body: k === kept.findIndex((p) => p.includes('<<')) ? body : '' }));
    if (heredoc && !kept.some((p) => p.includes('<<'))) segments.push({ text: '', body });
  }
  return segments;
}

const unquote = (s) => s.replace(/^["']|["']$/g, '');

export function analyse(cmd, { cwdInData = false } = {}) {
  const vars = new Map();
  let inData = cwdInData;
  const writes = [];
  let engineAlias = null;

  const isData = (token) => {
    let t = unquote(token);
    t = t.replace(/\$\{?(\w+)\}?/g, (m, v) => (vars.has(v) ? vars.get(v) : m));
    if (/(^|\/)data\//.test(t)) return PROTECTED.test(t) || /\*/.test(t) || /\$\w/.test(t);
    if (inData && !t.startsWith('/') && !t.startsWith('~') && (PROTECTED.test(t) || /\*\.ya?ml|\*$/.test(t))) return true;
    return false;
  };

  for (const { text, body } of splitSegments(cmd)) {
    const all = `${text}\n${body}`;
    const words = text.match(/"[^"]*"|'[^']*'|\S+/g) || [];

    const assign = text.match(/^(\w+)=("[^"]*"|'[^']*'|\S+)\s*$/);
    if (assign) {
      const value = unquote(assign[2]);
      vars.set(assign[1], value);
      if (/^(npx\s+)?(\S*\/)?kwartiertje(\s|$)/.test(value)) engineAlias = assign[1];
    }
    const loop = text.match(/^for\s+(\w+)\s+in\s+(.*?)(\s+do\b.*)?$/);
    if (loop) vars.set(loop[1], loop[2].split(/\s+/).find((w) => /data\//.test(w)) || loop[2]);

    if (words[0] === 'cd') {
      const target = unquote(words[1] || '');
      if (/(^|\/)data(\/|$)/.test(target)) inData = true;
      else if (target === '..' && inData) inData = false;
      else if (target.startsWith('/') || target.startsWith('~') || !target) inData = false;
    }

    for (const m of text.matchAll(/(?:^|[^<>&\d])\d?>>?\|?\s*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/g)) {
      if (!/^&|\/dev\//.test(m[1]) && isData(m[1])) writes.push({ how: 'redirect', target: unquote(m[1]) });
    }

    const cmdWord = words.find((w) => !/^\w+=/.test(w) && w !== 'sudo' && w !== 'command' && w !== 'xargs') || '';
    const runsEngine = /\bkwartiertje\b/.test(words.slice(0, 3).join(' ')) || (engineAlias && new RegExp(`^\\$\\{?${engineAlias}\\b`).test(cmdWord));
    if (runsEngine) continue;

    const args = words.slice(1);
    const dataArg = () => args.find((a) => isData(a)) || (body && /data\/[^\s'"]*\.(ya?ml|tsv)/.test(body) && body.match(/data\/[^\s'"]*\.(ya?ml|tsv)/)[0]);
    let how = null;
    if (/^(tee)$/.test(cmdWord)) how = 'tee';
    else if (cmdWord === 'sed' && args.some((a) => /^-\w*i|^--in-place/.test(a))) how = 'sed -i';
    else if (cmdWord === 'perl' && args.some((a) => /^-\w*i/.test(a))) how = 'perl -i';
    else if (/^(mv|cp|rm|install|truncate|touch|ln|rsync)$/.test(cmdWord)) how = cmdWord;
    else if (/^(yq)$/.test(cmdWord) && args.some((a) => /^-\w*i|^--inplace/.test(a))) how = 'yq -i';
    else if (/^(python3?|node|ruby|php)$/.test(cmdWord)) {
      const WRITE = /open\([^)]*['"][wa]\+?['"]|write_text|writeFileSync|appendFileSync|yaml\.(safe_)?dump|file_put_contents|\.write\(/;
      const DATA_LIT = /(^|[^\w.])data\/[^\s'"`]*\.(ya?ml|tsv)/;
      const names = [...all.matchAll(/(\w+)\s*=\s*(?:Path\()?['"`][^'"`]*data\/[^'"`]*\.(?:ya?ml|tsv)['"`]/g)].map((m) => m[1]);
      const hit = all.split('\n').find((l) => WRITE.test(l) && (DATA_LIT.test(l) || names.some((n) => new RegExp(`\\b${n}\\b`).test(l))));
      if (hit) writes.push({ how: cmdWord, target: (hit.match(DATA_LIT)?.[0] || names.find((n) => new RegExp(`\\b${n}\\b`).test(hit))).trim() });
      continue;
    }
    if (!how) continue;
    if (how === 'cp' || how === 'mv' || how === 'install' || how === 'ln' || how === 'rsync') {
      const files = args.filter((a) => !a.startsWith('-'));
      const dest = files[files.length - 1];
      if (dest && (isData(dest) || (/(^|\/)data\/?$/.test(unquote(dest)) && files.slice(0, -1).some((f) => PROTECTED.test(unquote(f)))))) writes.push({ how, target: unquote(dest) });
      if (how === 'mv' && files.slice(0, -1).some((f) => isData(f))) writes.push({ how, target: unquote(files.find((f) => isData(f))) });
      continue;
    }
    const target = dataArg();
    if (target) writes.push({ how, target: unquote(target) });
  }

  return { writes, engineAlias };
}
