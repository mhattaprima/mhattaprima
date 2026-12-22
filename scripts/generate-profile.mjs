import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const SNAPSHOT_PATH = path.join(ROOT, 'data', 'github-profile.json');

const USERNAME = process.env.GITHUB_USERNAME || 'mhattaprima';
const TOKEN = process.env.GITHUB_TOKEN || '';
const PORTFOLIO_URL = 'https://mhattaprima.github.io/portofolio/';
const HIDDEN_REPOS = new Set([USERNAME.toLowerCase()]);

const REPO_NOTES = {
  portofolio:
    'Personal GitHub-synced developer portfolio built with Vite and vanilla JavaScript.',
  AutoPas:
    'Mobile workshop cashier app (Flutter, Supabase, WhatsApp wa.me) for Teaching Factory TKRO SMK Negeri Pasirian.',
  'archipelago-hatta':
    'Interactive 3D paper-cut 5-island sea-chart portfolio built with Three.js and Vite.',
  'web-blynk':
    'Single-file ESP8266 2-channel relay dashboard powered by Blynk Cloud External API.',
  'Biodata-Alkhawarizmi':
    'Indonesian static biography website exploring Al-Khawarizmi, algebra, and Bayt al-Hikma.',
};

const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a',
  TypeScript: '#3178c6',
  Dart: '#00B4AB',
  HTML: '#e34c26',
  CSS: '#663399',
  PLpgSQL: '#336790',
  Kotlin: '#A97BFF',
  PHP: '#4F5D95',
  Python: '#3572A5',
  Vue: '#41b883',
};

const PALETTE = {
  bg: '#10110f',
  surface: '#171916',
  raised: '#1e211c',
  ink: '#f3f0e8',
  inkSoft: '#d4d3c9',
  muted: '#b2b2a8',
  faint: '#8b8d83',
  line: 'rgba(243,240,232,0.20)',
  lineSubtle: 'rgba(243,240,232,0.11)',
  accent: '#d3ff52',
  accentInk: '#10110f',
  heat: ['#1b1d19', '#495b22', '#79992f', '#a7d23c', '#d3ff52'],
};

const FONT_SANS = "'Helvetica Neue', 'Segoe UI', Arial, sans-serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

function esc(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&apos;',
    '"': '&quot;',
  })[ch]);
}

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

function truncate(text, maxLen) {
  const s = String(text ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

async function fetchJson(url) {
  const headers = {
    'User-Agent': 'mhattaprima-profile-readme',
    Accept: 'application/vnd.github+json',
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function scrapeContributions(username) {
  const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
    headers: { 'User-Agent': 'mhattaprima-profile-readme' },
  });
  if (!res.ok) throw new Error(`${res.status} contributions`);
  const html = await res.text();

  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const totalContributions = totalMatch ? Number(totalMatch[1].replaceAll(',', '')) : 0;

  const days = [];
  const tdRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="([0-4])"/g;
  let m;
  while ((m = tdRegex.exec(html)) !== null) {
    days.push({ date: m[1], level: Number(m[2]) });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let current = 0;
  let longest = 0;
  let run = 0;
  let activeDays = 0;
  for (const d of days) {
    if (d.level > 0) {
      activeDays += 1;
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (days[i].level > 0) current += 1;
    else if (i < days.length - 1) break;
  }

  return { totalContributions, streak: { current, longest, totalDays: activeDays }, days };
}

async function loadData() {
  let snapshot = null;
  try {
    snapshot = JSON.parse(await fs.readFile(SNAPSHOT_PATH, 'utf8'));
  } catch {
    snapshot = null;
  }

  // Skip network call if offline or explicit --offline flag
  if (process.argv.includes('--offline') && snapshot) {
    console.log('Using local snapshot (--offline).');
    return snapshot;
  }

  try {
    const [user, reposRaw, socialsRaw] = await Promise.all([
      fetchJson(`https://api.github.com/users/${USERNAME}`),
      fetchJson(`https://api.github.com/users/${USERNAME}/repos?per_page=100&sort=updated`),
      fetchJson(`https://api.github.com/users/${USERNAME}/social_accounts`).catch(() => []),
    ]);

    const ownRepos = reposRaw.filter((r) => !r.fork);
    const langBytes = {};
    for (const r of ownRepos) {
      try {
        const langs = await fetchJson(`https://api.github.com/repos/${USERNAME}/${r.name}/languages`);
        for (const [lang, bytes] of Object.entries(langs)) {
          langBytes[lang] = (langBytes[lang] || 0) + bytes;
        }
      } catch {
        if (r.language) langBytes[r.language] = (langBytes[r.language] || 0) + 1;
      }
    }

    const totalBytes = Object.values(langBytes).reduce((a, b) => a + b, 0) || 1;
    const languages = Object.entries(langBytes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, bytes]) => ({
        name,
        color: LANGUAGE_COLORS[name] || '#8b8d83',
        percentage: Math.max(1, Math.round((bytes / totalBytes) * 100)),
      }));

    let contributions = snapshot?.contributions || {
      totalContributions: 0,
      streak: { current: 0, longest: 0, totalDays: 0 },
      days: [],
    };
    try {
      const scraped = await scrapeContributions(USERNAME);
      if (scraped.days.length > 0) contributions = scraped;
    } catch {
      console.warn('Could not scrape live contributions; keeping snapshot.');
    }

    const socialAccounts = (Array.isArray(socialsRaw) ? socialsRaw : []).map((s) => {
      const url = String(s.url || '');
      const isIg = s.provider === 'instagram' || /instagram\.com/i.test(url);
      const handleMatch = url.match(/instagram\.com\/([^/?#]+)/i);
      return {
        provider: s.provider || (isIg ? 'instagram' : 'link'),
        label: isIg ? 'Instagram' : (s.provider || 'Link'),
        url,
        handle: handleMatch ? `@${handleMatch[1]}` : url.replace(/^https?:\/\/(www\.)?/, ''),
      };
    });

    const data = {
      username: USERNAME,
      syncedAt: new Date().toISOString(),
      source: 'github-api',
      profile: {
        username: user.login,
        name: user.name || snapshot?.profile?.name || 'Muhammad Hatta',
        bio: user.bio || snapshot?.profile?.bio || '',
        location: user.location || snapshot?.profile?.location || 'Indonesia',
        email: user.email || snapshot?.profile?.email || '',
        followers: user.followers ?? 0,
        following: user.following ?? 0,
        totalRepos: user.public_repos ?? ownRepos.length,
        totalStars: ownRepos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0),
        htmlUrl: user.html_url || `https://github.com/${USERNAME}`,
        createdAt: user.created_at || snapshot?.profile?.createdAt || '',
      },
      socialAccounts: socialAccounts.length ? socialAccounts : (snapshot?.socialAccounts || []),
      languages: languages.length ? languages : (snapshot?.languages || []),
      repos: ownRepos
        .map((r) => ({
          name: r.name,
          description: r.description || '',
          language: r.language || 'Open source',
          stars: r.stargazers_count || 0,
          forks: r.forks_count || 0,
          url: r.html_url,
          homepage: r.homepage || '',
          pushedAt: r.pushed_at,
          fork: r.fork,
        }))
        .sort((a, b) => new Date(b.pushedAt || 0) - new Date(a.pushedAt || 0)),
      contributions,
    };

    await fs.mkdir(path.dirname(SNAPSHOT_PATH), { recursive: true });
    await fs.writeFile(SNAPSHOT_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    console.log(`Synced live data from GitHub API (${data.repos.length} repos, ${data.languages.length} langs).`);
    return data;
  } catch (err) {
    if (!snapshot) throw err;
    console.warn(`GitHub API unavailable (${err.message}); falling back to snapshot.`);
    return snapshot;
  }
}

function buildHeroSvg(data) {
  const name = (data.profile.name || 'Muhammad Hatta').toUpperCase();
  const bio = 'Building interactive web apps, Flutter mobile tools, and IoT interfaces in public.';
  const marqueeText = 'FLUTTER   ·   THREE.JS   ·   LARAVEL   ·   REACT   ·   TAILWIND   ·   SUPABASE   ·   ESP8266   ·   ';
  const location = (data.profile.location || 'INDONESIA').toUpperCase();

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="316" viewBox="0 0 1000 316" role="img" aria-label="${esc(data.profile.name)} — Kinetic Editorial Profile">
  <style>
    .mono { font-family: ${FONT_MONO}; letter-spacing: 0.14em; }
    .sans { font-family: ${FONT_SANS}; }
    @keyframes marquee {
      0% { transform: translateX(0); }
      100% { transform: translateX(-33.3333%); }
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }
    .track { animation: marquee 28s linear infinite; }
    .dot-live { animation: pulse 2.2s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) {
      .track, .dot-live { animation: none; }
    }
  </style>
  <rect width="1000" height="316" rx="14" fill="${PALETTE.bg}" />
  <rect x="0.5" y="0.5" width="999" height="315" rx="13.5" fill="none" stroke="${PALETTE.lineSubtle}" />

  <!-- Top editorial bar -->
  <circle cx="46" cy="40" r="4" fill="${PALETTE.accent}" class="dot-live" />
  <text x="60" y="44" fill="${PALETTE.inkSoft}" font-size="11.5" font-weight="600" class="mono">@${esc(data.username.toUpperCase())}</text>
  <text x="500" y="44" text-anchor="middle" fill="${PALETTE.faint}" font-size="11" class="mono">${esc(location)}  ·  WIB (UTC+7)</text>
  <rect x="814" y="25" width="144" height="28" rx="14" fill="${PALETTE.accent}" />
  <text x="886" y="43" text-anchor="middle" fill="${PALETTE.accentInk}" font-size="10.5" font-weight="700" class="mono">LIVE PORTFOLIO</text>
  <line x1="40" y1="70" x2="960" y2="70" stroke="${PALETTE.line}" stroke-width="1" />

  <!-- Main display headline -->
  <text x="40" y="156" fill="${PALETTE.ink}" font-size="72" font-weight="600" letter-spacing="-2.4" class="sans">${esc(name)}<tspan fill="${PALETTE.accent}">.</tspan></text>
  <text x="42" y="198" fill="${PALETTE.muted}" font-size="17" font-weight="400" class="sans">${esc(bio)}</text>

  <!-- Kinetic marquee strip -->
  <line x1="40" y1="234" x2="960" y2="234" stroke="${PALETTE.line}" stroke-width="1" />
  <clipPath id="marquee-clip"><rect x="40" y="236" width="920" height="50" /></clipPath>
  <g clip-path="url(#marquee-clip)">
    <g class="track">
      <text x="40" y="268" fill="${PALETTE.inkSoft}" font-size="17" font-weight="500" letter-spacing="2.2" class="sans">${esc(marqueeText + marqueeText + marqueeText)}</text>
    </g>
  </g>
  <line x1="40" y1="286" x2="960" y2="286" stroke="${PALETTE.line}" stroke-width="1" />
</svg>\n`;
}

function buildStatsSvg(data) {
  const contribs = data.contributions || {};
  const stats = [
    { label: 'PUBLIC REPOSITORIES', value: String(data.profile.totalRepos ?? data.repos.length), accent: false },
    { label: 'CONTRIBUTIONS (1Y)', value: String(contribs.totalContributions ?? 0), accent: true },
    { label: 'ACTIVE DAYS', value: String(contribs.streak?.totalDays ?? 0), accent: false },
    { label: 'FOLLOWERS', value: String(data.profile.followers ?? 0), accent: false },
  ];

  const statItems = stats.map((s, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 40 + col * 215;
    const y = 78 + row * 92;
    return `
      <text x="${x}" y="${y}" fill="${PALETTE.faint}" font-size="10.5" font-weight="600" class="mono">${esc(s.label)}</text>
      <text x="${x}" y="${y + 44}" fill="${s.accent ? PALETTE.accent : PALETTE.ink}" font-size="42" font-weight="600" letter-spacing="-1.2" class="sans">${esc(s.value)}</text>
    `;
  }).join('');

  // Stacked language bar
  const langs = (data.languages || []).slice(0, 6);
  const totalPct = langs.reduce((sum, l) => sum + (l.percentage || 0), 0) || 1;
  const barWidth = 420;
  let cursor = 0;
  const barSegments = langs.map((l, idx) => {
    const w = idx === langs.length - 1
      ? Math.max(0, barWidth - cursor)
      : Math.max(4, Math.round(((l.percentage || 0) / totalPct) * barWidth));
    const seg = `<rect x="${540 + cursor}" y="94" width="${w}" height="14" fill="${esc(l.color || '#8b8d83')}" />`;
    cursor += w;
    return seg;
  }).join('');

  const legendItems = langs.map((l, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 540 + col * 216;
    const y = 140 + row * 34;
    return `
      <circle cx="${x + 5}" cy="${y - 4}" r="4.5" fill="${esc(l.color || '#8b8d83')}" />
      <text x="${x + 18}" y="${y}" fill="${PALETTE.inkSoft}" font-size="13.5" font-weight="500" class="sans">${esc(l.name)}</text>
      <text x="${x + 198}" y="${y}" text-anchor="end" fill="${PALETTE.muted}" font-size="12.5" class="mono">${esc(l.percentage)}%</text>
    `;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="252" viewBox="0 0 1000 252" role="img" aria-label="GitHub Stats and Language Breakdown">
  <style>
    .mono { font-family: ${FONT_MONO}; letter-spacing: 0.1em; }
    .sans { font-family: ${FONT_SANS}; }
  </style>
  <rect width="1000" height="252" rx="14" fill="${PALETTE.surface}" />
  <rect x="0.5" y="0.5" width="999" height="251" rx="13.5" fill="none" stroke="${PALETTE.lineSubtle}" />

  <text x="40" y="40" fill="${PALETTE.inkSoft}" font-size="11.5" font-weight="600" class="mono">GITHUB SNAPSHOT</text>
  <text x="540" y="40" fill="${PALETTE.inkSoft}" font-size="11.5" font-weight="600" class="mono">LANGUAGE BREAKDOWN</text>
  <line x1="40" y1="54" x2="960" y2="54" stroke="${PALETTE.lineSubtle}" stroke-width="1" />
  <line x1="500" y1="24" x2="500" y2="228" stroke="${PALETTE.lineSubtle}" stroke-width="1" />

  ${statItems}

  <clipPath id="lang-bar"><rect x="540" y="94" width="${barWidth}" height="14" rx="7" /></clipPath>
  <rect x="540" y="94" width="${barWidth}" height="14" rx="7" fill="${PALETTE.raised}" />
  <g clip-path="url(#lang-bar)">
    ${barSegments}
  </g>
  ${legendItems}
</svg>\n`;
}

function buildHeatmapSvg(data) {
  const days = data.contributions?.days || [];
  const total = data.contributions?.totalContributions ?? 0;
  const cols = 53;
  const cell = 12;
  const gap = 5;
  const startX = 52;
  const startY = 74;

  // Pad front so the latest day lands on its actual weekday row (0=Sun..6=Sat)
  const grid = [];
  if (days.length > 0) {
    const recent = days.slice(-cols * 7);
    const firstDayOfWeek = new Date(`${recent[0].date}T00:00:00Z`).getUTCDay();
    const padded = Array.from({ length: firstDayOfWeek }, () => ({ level: 0, empty: true })).concat(recent);
    while (padded.length > cols * 7) padded.shift();
    for (let i = 0; i < padded.length; i += 1) {
      grid.push({ col: Math.floor(i / 7), row: i % 7, ...padded[i] });
    }
  } else {
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < 7; r += 1) grid.push({ col: c, row: r, level: 0 });
    }
  }

  const cells = grid
    .filter((g) => !g.empty)
    .map((g) => {
      const x = startX + g.col * (cell + gap);
      const y = startY + g.row * (cell + gap);
      const fill = PALETTE.heat[Math.max(0, Math.min(4, g.level || 0))];
      return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${fill}" />`;
    })
    .join('');

  const legend = PALETTE.heat.map((color, i) => (
    `<rect x="${842 + i * 16}" y="206" width="11" height="11" rx="2" fill="${color}" />`
  )).join('');

  const updatedLabel = formatDate(data.syncedAt) || 'LIVE';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="236" viewBox="0 0 1000 236" role="img" aria-label="Contribution Activity Heatmap">
  <style>
    .mono { font-family: ${FONT_MONO}; letter-spacing: 0.1em; }
    .sans { font-family: ${FONT_SANS}; }
  </style>
  <rect width="1000" height="236" rx="14" fill="${PALETTE.surface}" />
  <rect x="0.5" y="0.5" width="999" height="235" rx="13.5" fill="none" stroke="${PALETTE.lineSubtle}" />

  <text x="48" y="42" fill="${PALETTE.inkSoft}" font-size="11.5" font-weight="600" class="mono">CONTRIBUTION ACTIVITY</text>
  <text x="952" y="42" text-anchor="end" fill="${PALETTE.accent}" font-size="11.5" font-weight="600" class="mono">${esc(total)} CONTRIBUTIONS IN THE LAST YEAR</text>
  <line x1="48" y1="56" x2="952" y2="56" stroke="${PALETTE.lineSubtle}" stroke-width="1" />

  ${cells}

  <text x="48" y="216" fill="${PALETTE.faint}" font-size="10.5" class="mono">SYNCED ${esc(updatedLabel.toUpperCase())}</text>
  <text x="832" y="216" text-anchor="end" fill="${PALETTE.faint}" font-size="10" class="mono">LESS</text>
  ${legend}
  <text x="928" y="216" fill="${PALETTE.faint}" font-size="10" class="mono">MORE</text>
</svg>\n`;
}

function buildProjectCardSvg(repo, index, total) {
  const title = repo.name.replaceAll('-', ' ').toUpperCase();
  const num = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const lang = repo.language || 'Open source';
  const langColor = LANGUAGE_COLORS[lang] || '#8b8d83';
  const pushed = formatDate(repo.pushedAt);
  const metaRight = [lang, `${repo.stars} stars`, pushed].filter(Boolean).join('  /  ');
  const desc = truncate(repo.description || REPO_NOTES[repo.name] || `Public ${lang} repository on GitHub.`, 110);
  const accentLineX1 = index % 2 === 0 ? 40 : 720;
  const accentLineX2 = index % 2 === 0 ? 280 : 960;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="136" viewBox="0 0 1000 136" role="img" aria-label="${esc(repo.name)} — ${esc(desc)}">
  <style>
    .mono { font-family: ${FONT_MONO}; letter-spacing: 0.1em; }
    .sans { font-family: ${FONT_SANS}; }
  </style>
  <rect width="1000" height="136" rx="12" fill="${PALETTE.bg}" />
  <line x1="40" y1="16" x2="960" y2="16" stroke="${PALETTE.lineSubtle}" stroke-width="1" />
  <line x1="${accentLineX1}" y1="16" x2="${accentLineX2}" y2="16" stroke="${PALETTE.accent}" stroke-width="1.5" opacity="0.7" />

  <text x="40" y="42" fill="${PALETTE.faint}" font-size="11" font-weight="600" class="mono">PROJECT ${esc(num)}</text>
  <text x="960" y="42" text-anchor="end" fill="${PALETTE.muted}" font-size="11" class="mono"><tspan fill="${esc(langColor)}" font-size="12" dy="-0.5">●</tspan><tspan dx="7" dy="0.5">${esc(metaRight.toUpperCase())}</tspan></text>

  <text x="40" y="88" fill="${PALETTE.ink}" font-size="38" font-weight="600" letter-spacing="-1" class="sans">${esc(title)}</text>
  <text x="960" y="86" text-anchor="end" fill="${PALETTE.accent}" font-size="22" font-weight="600" class="sans">↗</text>
  <text x="42" y="116" fill="${PALETTE.muted}" font-size="14" class="sans">${esc(desc)}</text>
</svg>\n`;
}

function buildContactMarqueeSvg(data) {
  const phrase = 'GOT A PROJECT? LET\'S TALK   ·   WORK TOGETHER   ·   ';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="156" viewBox="0 0 1000 156" role="img" aria-label="Contact ${esc(data.username)}">
  <style>
    .mono { font-family: ${FONT_MONO}; letter-spacing: 0.12em; }
    .sans { font-family: ${FONT_SANS}; }
    @keyframes slide {
      0% { transform: translateX(0); }
      100% { transform: translateX(-33.3333%); }
    }
    .slide { animation: slide 24s linear infinite; }
    @media (prefers-reduced-motion: reduce) {
      .slide { animation: none; }
    }
  </style>
  <rect width="1000" height="156" rx="14" fill="${PALETTE.bg}" />
  <line x1="40" y1="22" x2="960" y2="22" stroke="${PALETTE.line}" stroke-width="1" />
  <clipPath id="contact-clip"><rect x="40" y="24" width="920" height="58" /></clipPath>
  <g clip-path="url(#contact-clip)">
    <g class="slide">
      <text x="40" y="64" fill="${PALETTE.inkSoft}" font-size="30" font-weight="500" letter-spacing="1.2" class="sans">${esc(phrase + phrase + phrase)}</text>
    </g>
  </g>
  <line x1="40" y1="84" x2="960" y2="84" stroke="${PALETTE.line}" stroke-width="1" />
  <text x="40" y="128" fill="${PALETTE.ink}" font-size="30" font-weight="600" letter-spacing="-0.8" class="sans">@${esc(data.username)}</text>
  <text x="960" y="124" text-anchor="end" fill="${PALETTE.muted}" font-size="13" class="mono">OPEN FOR WEB, FLUTTER &amp; IOT</text>
</svg>\n`;
}

function buildPillSvg(label, { accent = false, width = 220 } = {}) {
  const fill = accent ? PALETTE.accent : PALETTE.bg;
  const stroke = accent ? PALETTE.accent : 'rgba(243,240,232,0.34)';
  const textFill = accent ? PALETTE.accentInk : PALETTE.ink;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40" viewBox="0 0 ${width} 40" role="img" aria-label="${esc(label)}">
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="38.5" rx="20" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />
  <text x="${width / 2}" y="24.5" text-anchor="middle" fill="${textFill}" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="1.1">${esc(label)}</text>
</svg>\n`;
}

async function main() {
  const data = await loadData();
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  // Clean old project-*.svg files first
  const existing = await fs.readdir(ASSETS_DIR);
  await Promise.all(
    existing
      .filter((f) => f.startsWith('project-'))
      .map((f) => fs.unlink(path.join(ASSETS_DIR, f)))
  );

  const visibleRepos = (data.repos || [])
    .filter((r) => !HIDDEN_REPOS.has(r.name.toLowerCase()))
    .slice(0, 12);

  await fs.writeFile(path.join(ASSETS_DIR, 'hero.svg'), buildHeroSvg(data), 'utf8');
  await fs.writeFile(path.join(ASSETS_DIR, 'stats.svg'), buildStatsSvg(data), 'utf8');
  await fs.writeFile(path.join(ASSETS_DIR, 'heatmap.svg'), buildHeatmapSvg(data), 'utf8');
  await fs.writeFile(path.join(ASSETS_DIR, 'contact.svg'), buildContactMarqueeSvg(data), 'utf8');

  const email = data.profile.email || 'm.hattaprima@gmail.com';
  const ig = (data.socialAccounts || []).find((s) => s.provider === 'instagram');

  await fs.writeFile(path.join(ASSETS_DIR, 'pill-portfolio.svg'), buildPillSvg('LIVE PORTFOLIO ↗', { accent: true, width: 196 }), 'utf8');
  await fs.writeFile(path.join(ASSETS_DIR, 'pill-email.svg'), buildPillSvg(email.toUpperCase(), { width: 256 }), 'utf8');
  if (ig) {
    await fs.writeFile(path.join(ASSETS_DIR, 'pill-instagram.svg'), buildPillSvg(`INSTAGRAM ${ig.handle.toUpperCase()}`, { width: 236 }), 'utf8');
  }

  const projectLines = [];
  for (let i = 0; i < visibleRepos.length; i += 1) {
    const repo = visibleRepos[i];
    const filename = `project-${String(i + 1).padStart(2, '0')}.svg`;
    await fs.writeFile(path.join(ASSETS_DIR, filename), buildProjectCardSvg(repo, i, visibleRepos.length), 'utf8');
    projectLines.push(`<a href="${repo.url}"><img src="./assets/${filename}" width="100%" alt="${esc(repo.name)}" /></a>`);
  }

  const socialPills = [
    `<a href="${PORTFOLIO_URL}"><img src="./assets/pill-portfolio.svg" height="40" alt="Live Portfolio" /></a>`,
    `<a href="mailto:${email}"><img src="./assets/pill-email.svg" height="40" alt="Email ${esc(email)}" /></a>`,
    ...(ig ? [`<a href="${ig.url}"><img src="./assets/pill-instagram.svg" height="40" alt="Instagram ${esc(ig.handle)}" /></a>`] : []),
  ].join('\n  ');

  const readme = `<div align="center">

<a href="${PORTFOLIO_URL}">
  <img src="./assets/hero.svg" width="100%" alt="${esc(data.profile.name)} — Kinetic Editorial Portfolio" />
</a>

<br />

<img src="./assets/stats.svg" width="100%" alt="GitHub Snapshot & Language Breakdown" />

<br />

<img src="./assets/heatmap.svg" width="100%" alt="GitHub Contribution Activity" />

<br />

${projectLines.join('\n\n')}

<br />

<img src="./assets/contact.svg" width="100%" alt="Contact ${esc(data.username)}" />

<p>
  ${socialPills}
</p>

<sub>
  Kinetic Editorial profile synced daily via GitHub Actions · Full interactive version at
  <a href="${PORTFOLIO_URL}">mhattaprima.github.io/portofolio</a>
</sub>

</div>
`;

  await fs.writeFile(path.join(ROOT, 'README.md'), readme, 'utf8');
  console.log(`Generated README.md + ${visibleRepos.length} project SVGs + core assets.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
