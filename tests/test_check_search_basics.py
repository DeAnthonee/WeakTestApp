import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "check-search-basics.js"
TITLE = r"<title>.*</title>"
DESCRIPTION = r'<meta name="description"[^>]*>'


def run(folder):
    node = shutil.which("node")
    assert node, "node is required to run scripts/check-search-basics.js"
    return subprocess.run(
        [node, str(SCRIPT), str(folder)], cwd=REPO, capture_output=True, text=True, timeout=60
    )


@pytest.fixture
def site(tmp_path):
    return Path(shutil.copytree(REPO / "website", tmp_path / "website"))


def edit(site, file, change):
    target = site / file
    before = target.read_text(encoding="utf-8")
    after = change(before)
    assert after != before, f"the edit to {file} changed nothing"
    target.write_text(after, encoding="utf-8")


def assert_problem(result, text):
    assert result.returncode == 1, result.stdout + result.stderr
    assert f"PROBLEM {text}" in result.stdout, result.stdout


def test_site_passes_and_prints_the_same_output_on_every_run():
    first = run("website")
    assert first.returncode == 0, first.stdout + first.stderr
    assert run("website").stdout == first.stdout


def test_fails_on_a_missing_title(site):
    edit(site, "about/index.html", lambda html: re.sub(TITLE, "", html))
    assert_problem(run(site), "/about/ is missing its title")


def test_fails_on_a_missing_description(site):
    edit(site, "contact/index.html", lambda html: re.sub(DESCRIPTION, "", html))
    assert_problem(run(site), "/contact/ is missing its description")


def test_fails_on_a_repeated_title_and_description(site):
    home = (site / "index.html").read_text(encoding="utf-8")
    title = re.search(TITLE, home).group(0)
    description = re.search(DESCRIPTION, home).group(0)
    edit(
        site,
        "septic-pumping/index.html",
        lambda html: re.sub(DESCRIPTION, lambda _: description, re.sub(TITLE, lambda _: title, html)),
    )
    result = run(site)
    assert_problem(result, "/septic-pumping/ repeats the title of /")
    assert_problem(result, "/septic-pumping/ repeats the description of /")


def test_fails_when_a_public_page_is_left_out_of_the_sitemap(site):
    edit(site, "sitemap.xml", lambda xml: re.sub(r".*/septic-care-guide/.*\n", "", xml))
    assert_problem(run(site), "/septic-care-guide/ is not listed in /sitemap.xml")


def test_fails_when_robots_txt_blocks_googlebot(site):
    edit(site, "robots.txt", lambda text: text + "\nUser-agent: Googlebot\nDisallow: /\n")
    assert_problem(run(site), "/ is blocked for Googlebot by /robots.txt")


def test_fails_when_robots_txt_does_not_name_the_sitemap(site):
    edit(site, "robots.txt", lambda text: re.sub(r"(?m)^Sitemap:.*$", "", text))
    assert_problem(run(site), "/robots.txt does not name https://northbankseptic.com/sitemap.xml")
