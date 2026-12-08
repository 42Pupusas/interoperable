// Builds site/index.html and site/<lang>/index.html from src/index.html, letter/<lang>.md and signers.md.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const keys = ["title", "subtitle", "lastUpdated", "signedBy", "label", "search"];
const rtl = new Set(["ar"]);
const englishNames = new Intl.DisplayNames("en", { type: "language" });

const letters = readdirSync(new URL("letter/", root))
	.filter(file => file.endsWith(".md"))
	.map(file => ({ lang: file.slice(0, -".md".length), ...parseLetter(read(`letter/${file}`), `letter/${file}`) }))
	.sort((a, b) => (a.lang === "en" ? -1 : b.lang === "en" ? 1 : a.lang.localeCompare(b.lang)));

const date = letters.find(l => l.lang === "en")?.meta.date;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) throw new Error('letter/en.md needs a "date: YYYY-MM-DD" property');

const signers = parseSigners(read("signers.md"))
	.map(({ name, logo, url }) => `\t\t\t<li><a href="${escape(url)}"><img src="/${logo.slice("site/".length)}" alt="${escape(name)}"></a></li>`)
	.join("\n");

const alternates = [
	...letters.map(({ lang }) => `<link rel="alternate" hreflang="${lang}" href="https://interoperable.md${path(lang)}">`),
	'<link rel="alternate" hreflang="x-default" href="https://interoperable.md/">',
].join("\n");

const template = read("src/index.html");

for (const { lang, meta, body } of letters) {
	const localDate = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));
	const values = {
		...Object.fromEntries(keys.map(key => [key, escape(meta[key])])),
		lastUpdated: escape(meta.lastUpdated).replace("{date}", `<time datetime="${date}">${localDate}</time>`),
		letter: `\n${body.map(p => `\t\t<p>${p}</p>`).join("\n")}\n\t`,
	};
	const menu = letters.map(l => {
		const search = [...new Set([l.meta.label, englishNames.of(l.lang), l.lang])].join(" ");
		const current = l.lang === lang ? ' aria-current="page"' : "";
		return `\t\t\t<li><a href="${path(l.lang)}" lang="${l.lang}" hreflang="${l.lang}" data-search="${escape(search)}"${current}>${escape(l.meta.label)}</a></li>`;
	}).join("\n");

	const html = template
		.replace('<html lang="en">', `<html lang="${lang}"${rtl.has(lang) ? ' dir="rtl"' : ""}>`)
		.replace("[/* languages */]", JSON.stringify(letters.map(l => l.lang)).replace(/,/g, ", "))
		.replace('content="https://interoperable.md/">', `content="https://interoperable.md${path(lang)}">`)
		.replace("<!-- alternates -->", alternates)
		.replace("<!-- languages -->", menu)
		.replace("<!-- signers -->", signers)
		// Meta tags and the search field carry their text in attributes.
		.replace(/<(meta|input)\b[^>]*data-i18n="(\w+)"[^>]*>/g, (tag, name, key) =>
			tag.replace(/(content|placeholder|aria-label)=""/g, `$1="${values[key]}"`))
		.replace(/<(title|p|h1|h2|span|article)\b([^>]*data-i18n="(\w+)"[^>]*)><\/\1>/g,
			(m, tag, attrs, key) => `<${tag}${attrs}>${values[key]}</${tag}>`);

	mkdirSync(new URL(`site${path(lang)}`, root), { recursive: true });
	writeFileSync(new URL(`site${path(lang)}index.html`, root), html);
	console.log(`Built site${path(lang)}index.html`);
}

function path(lang) {
	return lang === "en" ? "/" : `/${lang}/`;
}

// Front matter of `key: value` lines, then paragraphs with links and *emphasis*.
function parseLetter(text, file) {
	const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
	if (!match) throw new Error(`${file} needs front matter between --- lines`);
	const meta = {};
	for (const line of match[1].split("\n")) {
		const [, key, value] = line.match(/^(\w+): (.*)$/) ?? [];
		if (!key) throw new Error(`${file}: can't read "${line}"`);
		meta[key] = value.startsWith('"') ? JSON.parse(value) : value;
	}
	for (const key of keys) {
		if (!meta[key]) throw new Error(`${file} is missing "${key}"`);
	}
	const body = match[2].trim().split(/\n\s*\n/).map(p => escape(p.replace(/\s*\n\s*/g, " "))
		.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
		.replace(/\*([^*]+)\*/g, "<em>$1</em>"));
	return { meta, body };
}

// One `- [Name](https://example.com/)` line per signer, with the logo at site/assets/<name>.svg.
function parseSigners(text) {
	const signers = [];
	text.split("\n").forEach((line, i) => {
		if (!line.startsWith("- ")) return;
		const [, name, url] = line.match(/^- \[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/) ?? [];
		if (!name) throw new Error(`signers.md line ${i + 1} should look like - [Name](https://example.com/)`);
		const logo = `site/assets/${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.svg`;
		if (!existsSync(new URL(logo, root))) throw new Error(`signers.md line ${i + 1}: ${name} needs a logo at ${logo}`);
		signers.push({ name, logo, url });
	});
	return signers.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

function escape(s) {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
