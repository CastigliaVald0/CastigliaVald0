// Genera los gráficos de actividad con datos públicos de GitHub. Sin dependencias.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const login = process.env.PROFILE_LOGIN ?? "CastigliaVald0";
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("Falta GITHUB_TOKEN");
const icons = JSON.parse(await readFile(new URL("./icons.json", import.meta.url), "utf8"));

const query = `query($login: String!) { user(login: $login) {
  contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date weekday contributionCount contributionLevel } } } }
  repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
    nodes { languages(first: 20) { edges { size node { name } } } } }
} }`;
const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-activity" },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!res.ok || json.errors || !json.data?.user) throw new Error(`GraphQL ${res.status}: ${JSON.stringify(json.errors ?? json)}`);

const { contributionCalendar: cal } = json.data.user.contributionsCollection;
const sizes = new Map();
for (const repo of json.data.user.repositories.nodes)
  for (const { size, node } of repo.languages.edges) sizes.set(node.name, (sizes.get(node.name) ?? 0) + size);
const total = [...sizes.values()].reduce((a, b) => a + b, 0);
const langs = [...sizes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const pct = (n) => (n > 0 && n < 0.01 ? "<1 %" : `${Math.round(n * 100)} %`);
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const LEVELS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
const plural = (n) => `${n} ${n === 1 ? "contribución" : "contribuciones"}`;

function render({ ink, muted, bar, track, levels }, mobile) {
  const weeks = cal.weeks.slice(mobile ? -26 : -53);
  const W = mobile ? 780 : 1200;
  const fs = mobile ? 30 : 24;
  const left = mobile ? 62 : 56;
  const step = (W - left) / weeks.length;
  const cell = step * 0.82;
  const top = 108;
  const sum = weeks.flatMap((w) => w.contributionDays).reduce((n, d) => n + d.contributionCount, 0);
  let lastX = -999;
  const months = weeks.map((w, i) => {
    const first = w.contributionDays.find((d) => d.date.endsWith("-01"));
    if (!first && i !== 0) return "";
    const x = left + i * step;
    // Evita que la etiqueta inicial choque con la del mes siguiente.
    const next = i === 0 && weeks.slice(1, 4).some((v) => v.contributionDays.some((d) => d.date.endsWith("-01")));
    if (next || x - lastX < fs * 2 || x + fs * 2 > W) return "";
    lastX = x;
    const m = Number((first ?? w.contributionDays[0]).date.slice(5, 7)) - 1;
    return `<text x="${x.toFixed(1)}" y="${top - 12}" font-size="${fs}" fill="${muted}">${MONTHS[m]}</text>`;
  }).join("");
  const days = [[1, "lun"], [3, "mié"], [5, "vie"]].map(([d, t]) =>
    `<text x="0" y="${(top + d * step + cell / 2 + fs * 0.34).toFixed(1)}" font-size="${fs}" fill="${muted}">${t}</text>`).join("");
  const grid = weeks.map((w, i) => {
    const cells = w.contributionDays.map((d) => {
      const level = Math.max(0, LEVELS.indexOf(d.contributionLevel));
      return `<rect x="${(left + i * step).toFixed(1)}" y="${(top + d.weekday * step).toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="${(cell * 0.2).toFixed(1)}" fill="${levels[level]}"><title>${d.date}: ${plural(d.contributionCount)}</title></rect>`;
    }).join("");
    return `<g class="w" style="animation-delay:${(i * (mobile ? 0.08 : 0.04)).toFixed(2)}s">${cells}</g>`;
  }).join("");
  const gridEnd = top + 7 * step;
  const ly = gridEnd + 14;
  const lw = 5 * step;
  const moreW = fs * 1.9;
  const legendX = W - moreW - lw - 8;
  const legend = `<text x="${(legendX - 12).toFixed(1)}" y="${(ly + cell / 2 + fs * 0.34).toFixed(1)}" text-anchor="end" font-size="${fs}" fill="${muted}">Menos</text>${levels.map((c, i) => `<rect x="${(legendX + i * step).toFixed(1)}" y="${ly.toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="${(cell * 0.2).toFixed(1)}" fill="${c}"/>`).join("")}<text x="${W}" y="${(ly + cell / 2 + fs * 0.34).toFixed(1)}" text-anchor="end" font-size="${fs}" fill="${muted}">Más</text>`;
  const lfs = mobile ? 32 : 27;
  const l0 = ly + cell + 64;
  const bx = mobile ? 250 : 230;
  const bw = W - bx - 130;
  const rows = langs.map(([name, size], i) => {
    const y = l0 + 46 + i * 46;
    const icon = icons[name] ? `<g transform="translate(0 ${y - 15}) scale(1.25)" color="${bar}">${icons[name]}</g>` : `<circle cx="15" cy="${y}" r="9" fill="${bar}"/>`;
    return `${icon}<text x="44" y="${(y + lfs * 0.35).toFixed(1)}" font-size="${lfs}" fill="${ink}">${esc(name)}</text><rect x="${bx}" y="${y - 7}" width="${bw}" height="14" rx="4" fill="${track}"/><rect x="${bx}" y="${y - 7}" width="${Math.max(6, (size / total) * bw).toFixed(1)}" height="14" rx="4" fill="${bar}"/><text x="${W}" y="${(y + lfs * 0.35).toFixed(1)}" text-anchor="end" font-size="${lfs}" fill="${ink}">${pct(size / total)}</text>`;
  }).join("");
  const H = Math.round(l0 + 46 + langs.length * 46 - 8);
  const title = `${plural(sum)} ${mobile ? "en los últimos seis meses" : "en el último año"}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"><title>${title}</title><style>.w{animation:w 9s cubic-bezier(.3,0,.2,1) infinite}@keyframes w{0%{transform:none}4%{transform:translateY(-7px)}9%,100%{transform:none}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style><text x="0" y="36" font-size="${mobile ? 36 : 32}" font-weight="600" fill="${ink}">${title}</text>${months}${days}${grid}${legend}<text x="0" y="${l0.toFixed(1)}" font-size="${lfs}" fill="${muted}">Lenguajes en repositorios públicos</text>${rows}</svg>\n`;
}

const themes = {
  light: { ink: "#0E3433", muted: "#4A6463", bar: "#2D8C8A", track: "#DCE9E8", levels: ["#E6EEED", "#A9D3D1", "#67B2AF", "#2D8C8A", "#155B59"] },
  dark: { ink: "#F4F3EF", muted: "#A3B8B7", bar: "#45A8A5", track: "#1B2F30", levels: ["#18242A", "#174846", "#23716F", "#3A9C99", "#83D6D2"] },
};
await mkdir("assets", { recursive: true });
for (const [name, theme] of Object.entries(themes)) {
  await writeFile(`assets/activity-${name}.svg`, render(theme, false));
  await writeFile(`assets/activity-mobile-${name}.svg`, render(theme, true));
}
// Mantiene el texto alternativo del README al día con los gráficos.
const alt = `${plural(cal.totalContributions)} en el último año. Lenguajes en repositorios públicos: ${langs.map(([n, b]) => `${n} ${pct(b / total)}`).join(", ")}.`;
const readme = await readFile("README.md", "utf8");
await writeFile("README.md", readme.replace(/(src="assets\/activity-light\.svg" alt=")[^"]*/, (_, pre) => pre + esc(alt)));
console.log(alt);
