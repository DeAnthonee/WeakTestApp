const fs = require("fs");
const http = require("http");
const path = require("path");

const site = "https://northbankseptic.com";
const requiredPaths = [
  "/",
  "/about/",
  "/contact/",
  "/septic-pumping/",
  "/septic-inspection/",
  "/grease-trap-pumping/",
  "/service-area/",
  "/septic-care-guide/"
];

function serve(root) {
  const server = http.createServer(function (request, response) {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    let file = path.join(root, path.normalize(pathname));
    if (pathname.endsWith("/")) file = path.join(file, "index.html");
    fs.readFile(file, function (error, body) {
      response.writeHead(error ? 404 : 200);
      response.end(error ? "" : body);
    });
  });
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () { resolve(server); });
  });
}

async function get(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    return { status: response.status, body: await response.text() };
  } catch (error) {
    return { status: (error.cause && error.cause.code) || error.name, body: "" };
  }
}

function robotsGroups(text) {
  const groups = [];
  let group = null;
  text.split(/\r?\n/).forEach(function (line) {
    const match = line.split("#")[0].match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/);
    if (!match) return;
    const field = match[1].toLowerCase();
    const value = match[2];
    if (field === "user-agent") {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && (field === "allow" || field === "disallow")) {
      group.rules.push({ allow: field === "allow", pattern: value });
    }
  });
  return groups;
}

function ruleMatches(pattern, pathname) {
  const anchored = pattern.endsWith("$");
  const source = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map(function (part) { return part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"); })
    .join(".*");
  return new RegExp("^" + source + (anchored ? "$" : "")).test(pathname);
}

function googlebotAllowed(robots, pathname) {
  const groups = robotsGroups(robots);
  const named = groups.filter(function (g) { return g.agents.includes("googlebot"); });
  const chosen = named.length ? named : groups.filter(function (g) { return g.agents.includes("*"); });
  const winner = chosen
    .flatMap(function (g) { return g.rules; })
    .filter(function (rule) { return rule.pattern && ruleMatches(rule.pattern, pathname); })
    .sort(function (a, b) { return b.pattern.length - a.pattern.length || Number(b.allow) - Number(a.allow); })[0];
  return !winner || winner.allow;
}

function clean(text) { return text.replace(/\s+/g, " ").trim(); }

function readHead(html) {
  const live = html.replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[\s\S]*?<\/\1>/gi, "");
  const title = live.match(/<title[^>]*>([^<]*)<\/title>/i);
  const meta = (live.match(/<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi) || []).find(function (tag) {
    return /\sname\s*=\s*["']description["']/i.test(tag);
  });
  const content = meta && meta.match(/\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return {
    title: clean(title ? title[1] : ""),
    description: clean(content ? content[1] || content[2] || "" : "")
  };
}

async function check(base) {
  const problems = [];
  const robots = await get(base + "/robots.txt");
  const sitemap = await get(base + "/sitemap.xml");
  if (robots.status !== 200) problems.push("/robots.txt did not load (" + robots.status + ")");
  else if (!robots.body.split(/\r?\n/).some(function (line) {
    return line.replace(/^\s*sitemap\s*:\s*/i, "Sitemap: ").trim() === "Sitemap: " + site + "/sitemap.xml";
  })) problems.push("/robots.txt does not name " + site + "/sitemap.xml");
  if (sitemap.status !== 200) {
    problems.push("/sitemap.xml did not load (" + sitemap.status + ")");
    return { problems, paths: [] };
  }

  const paths = [...new Set(
    [...sitemap.body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(function (m) { return new URL(m[1], site).pathname; })
  )].sort();
  requiredPaths.filter(function (p) { return !paths.includes(p); }).forEach(function (p) {
    problems.push(p + " is not listed in /sitemap.xml");
  });

  const pages = await Promise.all(paths.map(async function (pathname) {
    const page = await get(base + pathname);
    return { pathname, status: page.status, head: readHead(page.body) };
  }));

  pages.forEach(function (page) {
    if (robots.status === 200 && !googlebotAllowed(robots.body, page.pathname)) {
      problems.push(page.pathname + " is blocked for Googlebot by /robots.txt");
    }
    if (page.status !== 200) {
      problems.push(page.pathname + " did not load (" + page.status + ")");
      return;
    }
    ["title", "description"].forEach(function (field) {
      const value = page.head[field];
      if (!value) {
        problems.push(page.pathname + " is missing its " + field);
        return;
      }
      const twins = pages.filter(function (other) {
        return other !== page && other.status === 200 && other.head[field].toLowerCase() === value.toLowerCase();
      });
      if (twins.length) {
        problems.push(page.pathname + " repeats the " + field + " of " + twins.map(function (t) { return t.pathname; }).join(", "));
      }
    });
  });
  return { problems, paths };
}

async function main(target) {
  const local = !/^https?:\/\//.test(target);
  const server = local ? await serve(path.resolve(target)) : null;
  const base = local ? "http://127.0.0.1:" + server.address().port : target.replace(/\/+$/, "");
  const result = await check(base);
  if (server) server.close();

  console.log("Search basics for " + (local ? "the served folder " + target : base));
  result.paths.forEach(function (p) { console.log("checked " + p); });
  result.problems.forEach(function (problem) { console.log("PROBLEM " + problem); });
  console.log(result.paths.length + " page(s) in sitemap.xml, " + result.problems.length + " problem(s)");
  process.exitCode = result.problems.length ? 1 : 0;
}

main(process.argv[2] || site);
