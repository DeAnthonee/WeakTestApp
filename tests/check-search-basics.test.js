const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const repo = path.join(__dirname, "..");
const script = path.join(repo, "scripts", "check-search-basics.js");

function run(folder) {
  return spawnSync(process.execPath, [script, folder], { cwd: repo, encoding: "utf8" });
}

function runWith(file, change) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "search-basics-"));
  try {
    fs.cpSync(path.join(repo, "website"), folder, { recursive: true });
    const target = path.join(folder, file);
    fs.writeFileSync(target, change(fs.readFileSync(target, "utf8")));
    return run(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function assertProblem(result, text) {
  assert.strictEqual(result.status, 1, result.stdout + result.stderr);
  assert.ok(result.stdout.includes("PROBLEM " + text), result.stdout);
}

test("the site passes and prints the same output on every run", function () {
  const first = run("website");
  assert.strictEqual(first.status, 0, first.stdout + first.stderr);
  assert.strictEqual(run("website").stdout, first.stdout);
});

test("fails on a missing title", function () {
  const result = runWith("about/index.html", (html) => html.replace(/<title>.*<\/title>/, ""));
  assertProblem(result, "/about/ is missing its title");
});

test("fails on a missing description", function () {
  const result = runWith("contact/index.html", (html) => html.replace(/<meta name="description"[^>]*>/, ""));
  assertProblem(result, "/contact/ is missing its description");
});

test("fails on a repeated title and description", function () {
  const home = fs.readFileSync(path.join(repo, "website", "index.html"), "utf8");
  const title = home.match(/<title>.*<\/title>/)[0];
  const description = home.match(/<meta name="description"[^>]*>/)[0];
  const result = runWith("septic-pumping/index.html", (html) =>
    html.replace(/<title>.*<\/title>/, title).replace(/<meta name="description"[^>]*>/, description));
  assertProblem(result, "/septic-pumping/ repeats the title of /");
  assertProblem(result, "/septic-pumping/ repeats the description of /");
});

test("fails when a public page is left out of the sitemap", function () {
  const result = runWith("sitemap.xml", (xml) => xml.replace(/.*\/septic-care-guide\/.*\n/, ""));
  assertProblem(result, "/septic-care-guide/ is not listed in /sitemap.xml");
});

test("fails when robots.txt blocks Googlebot", function () {
  const result = runWith("robots.txt", (text) => text + "\nUser-agent: Googlebot\nDisallow: /\n");
  assertProblem(result, "/ is blocked for Googlebot by /robots.txt");
});

test("fails when robots.txt does not name the sitemap", function () {
  const result = runWith("robots.txt", (text) => text.replace(/^Sitemap:.*$/m, ""));
  assertProblem(result, "/robots.txt does not name https://northbankseptic.com/sitemap.xml");
});
