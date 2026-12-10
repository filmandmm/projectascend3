"""Read the boards' published discovery feeds. Employer checks remain independent."""
import json
import subprocess
import time
import xml.etree.ElementTree as ET
from datetime import timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

WWR = "https://weworkremotely.com/"
CATEGORIES = [
    "all-other-remote-jobs", "remote-back-end-programming-jobs",
    "remote-customer-support-jobs", "remote-design-jobs", "remote-devops-sysadmin-jobs",
    "remote-front-end-programming-jobs", "remote-full-stack-programming-jobs",
    "remote-management-and-finance-jobs", "remote-product-jobs", "remote-programming-jobs",
    "remote-sales-and-marketing-jobs",
]


def feed(url):
    return subprocess.check_output(["curl", "--fail", "--silent", "--show-error",
                                    "--max-time", "20", url])


def date(value):
    return parsedate_to_datetime(value).astimezone(timezone.utc).date().isoformat() if value else ""


def wwr(raw):
    channel = ET.fromstring(raw).find("channel")
    if channel is None:
        raise ValueError("Missing RSS channel")
    for row in channel.findall("item"):
        company, sep, title = row.findtext("title", "").partition(": ")
        link = urlsplit(row.findtext("link", ""))
        if sep and link.hostname == "weworkremotely.com" and link.scheme == "https":
            yield dict(company=company.strip(), title=title.strip(), url=WWR.rstrip("/") + link.path,
                       location=row.findtext("region"), employment=row.findtext("type"),
                       description=row.findtext("description"), closing=date(row.findtext("expires_at")))


def remoteok(raw):
    rows = json.loads(raw)
    if not isinstance(rows, list):
        raise ValueError("Expected Remote OK job array")
    for row in rows:
        if row.get("position") and urlsplit(row.get("url", "")).hostname == "remoteok.com":
            yield dict(company=row["company"], title=row["position"], url=row["url"],
                       location=row.get("location"), description=row.get("description"))


def scan(name, urls, parse):
    entries = {}
    read = 0
    for url in urls:
        try:
            rows = list(parse(feed(url)))
            entries.update((row["url"], row) for row in rows)
            read += 1
        except (subprocess.CalledProcessError, ValueError, ET.ParseError) as error:
            import sys
            print(f"{name} feed unavailable: {error}", file=sys.stderr)
        if len(urls) > 1:
            time.sleep(0.4)
    return dict(company=name, read=read, expected=len(urls), rows=list(entries.values()))


if __name__ == "__main__":
    print(json.dumps([
        scan("Remote OK", ["https://remoteok.com/api"], remoteok),
        scan("We Work Remotely", [WWR + "remote-jobs.rss"] +
             [WWR + "categories/" + slug + ".rss" for slug in CATEGORIES], wwr),
    ]))
