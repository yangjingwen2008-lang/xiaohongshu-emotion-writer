"""Public search scopes and evidence ordering for the writing dashboard."""
import re
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit


SECTIONS = {
    "情感关系": "亲密关系 婚恋 家庭",
    "社会民生": "社会新闻 民生 城市生活",
    "影视娱乐": "电影 电视剧 综艺 娱乐",
    "校园教育": "大学生 校园 教育",
    "职场成长": "就业 职场 打工人",
    "科技数码": "人工智能 AI 数码产品",
    "财经消费": "经济 消费 品牌",
    "文化阅读": "文学 阅读 艺术",
    "旅行生活": "旅游 户外 生活方式",
    "体育赛事": "体育 比赛 运动员",
}
DEFAULT_SECTIONS = tuple(SECTIONS)[:3]
MAX_SECTIONS = 3
CHINA_TIME = timezone(timedelta(hours=8))

# Each platform gets its own search so that a high-volume site cannot take
# every result slot. Domain aliases are a single source for corroboration.
DEEPSEEK_SITES = {
    "微博": ("weibo.com", "weibo.cn"),
    "X": ("x.com", "twitter.com"),
    "今日头条": ("toutiao.com",),
    "抖音": ("douyin.com",),
}
PLATFORM_DOMAINS = {
    **DEEPSEEK_SITES,
    "小红书": ("xiaohongshu.com",),
    "豆瓣": ("douban.com",),
    "知乎": ("zhihu.com",),
}
X_TOPICS = {
    "情感关系": "relationships dating",
    "社会民生": "society daily life",
    "影视娱乐": "movies TV music",
    "校园教育": "students education",
    "职场成长": "jobs workplace",
    "科技数码": "AI tech",
    "财经消费": "economy consumer trends",
    "文化阅读": "books art",
    "旅行生活": "travel lifestyle",
    "体育赛事": "sports",
}


def deepseek_trend_query(section: str, platform: str, today: date) -> str:
    sites = " OR ".join(f"site:{host}" for host in DEEPSEEK_SITES[platform])
    keywords = f"{section} {SECTIONS[section]} 热搜 热议"
    if platform == "X":
        keywords = f"{section} {X_TOPICS[section]} trending"
    return f"{keywords} {sites} after:{today - timedelta(days=1)}"


def trend_platform(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower().rstrip(".")
    for platform, domains in PLATFORM_DOMAINS.items():
        if any(host == domain or host.endswith("." + domain) for domain in domains):
            return platform
    return "其他公开网页"


def published_time(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        try:
            dt = datetime.fromisoformat(value)
        except ValueError:
            dt = parsedate_to_datetime(value)
        return dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (ValueError, TypeError, OverflowError):
        return None


def canonical_url(url: str) -> str | None:
    try:
        parts = urlsplit(url.strip())
        if (parts.scheme not in {"http", "https"} or not parts.hostname or parts.username is not None
                or "\\" in parts.netloc or any(c.isspace() for c in parts.netloc)):
            return None
        query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
                 if not k.lower().startswith("utm_") and k.lower() not in {"spm", "fbclid", "gclid"}]
        return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path.rstrip("/"), urlencode(query), ""))
    except ValueError:
        return None


_RANK = re.compile(r"(?:登上|冲上|登顶|位列|跻身).{0,6}(?:热搜|热榜)|(?:热搜|热榜|榜单)\s*(?:第?\s*[0-9一二三四五六七八九十]+|榜首|第一|TOP\s*\d+)", re.I)
_COUNT = r"(\d[\d,]*(?:\.\d+)?)\s*([万亿kKmM]?)\s*[+余多]?"
_METRIC = r"(?:讨论|评论|互动|转发|点赞|阅读|播放|浏览|热度|人气|围观)(?:量|数)?"
_ENGAGEMENT = re.compile(rf"{_METRIC}\s*(?:突破|超过|达到|超|达|破|[:：])?\s*{_COUNT}|{_COUNT}\s*(?:人次|人|条|次|个)?\s*{_METRIC}")


def heat_signals(text: str) -> tuple[bool, int]:
    """Only compare orders of magnitude. Counts from different sites are not additive."""
    level = 0
    for match in _ENGAGEMENT.finditer(text):
        a, b, c, d = match.groups()
        try:
            count = float((a or c).replace(",", "")) * {"万": 1e4, "亿": 1e8, "k": 1e3, "m": 1e6}.get((b or d or "").lower(), 1)
        except ValueError:
            continue
        level = max(level, sum(count >= cutoff for cutoff in (100, 1000, 10000, 100000, 1000000)))
    return bool(_RANK.search(text)), level


@dataclass(frozen=True)
class TrendEvidence:
    platform: str
    title: str
    url: str
    snippet: str
    provider_score: float
    sections: tuple[str, ...] = ()
    engines: tuple[str, ...] = ()
    published_at: datetime | None = None

    def priority(self) -> tuple:
        ranked, level = heat_signals(f"{self.title} {self.snippet}")
        return (ranked, level, len(self.engines), self.published_at is not None,
                self.published_at, self.provider_score)

    def metadata(self) -> dict:
        return {"sections": self.sections, "engines": self.engines,
                "published_at": self.published_at.isoformat() if self.published_at else None}


def shortlist(items: list[TrendEvidence], sections: tuple[str, ...], now: datetime) -> list[TrendEvidence]:
    unique: dict[str, TrendEvidence] = {}
    for item in items:
        key = canonical_url(item.url)
        if not key or not set(sections).intersection(item.sections) or not (item.title.strip() or item.snippet.strip()):
            continue
        if item.published_at and not now - timedelta(days=1) <= item.published_at <= now:
            continue
        prior = unique.get(key)
        if prior:
            item = replace(
                max(prior, item, key=TrendEvidence.priority),
                sections=tuple(dict.fromkeys(prior.sections + item.sections)),
                engines=tuple(dict.fromkeys(prior.engines + item.engines)),
                published_at=prior.published_at or item.published_at,
            )
        unique[key] = item

    # Give each section a turn, preferring a fresh platform within that section.
    ranked = sorted(unique.values(), key=TrendEvidence.priority, reverse=True)
    picked: list[TrendEvidence] = []
    represented = {section: set() for section in sections}
    while ranked and len(picked) < 15:
        for section in sections:
            candidates = [item for item in ranked if section in item.sections]
            hit = next((item for item in candidates if item.platform in DEEPSEEK_SITES
                        and item.platform not in represented[section]), candidates[0] if candidates else None)
            if hit:
                picked.append(hit)
                represented[section].add(hit.platform)
                ranked.remove(hit)
                if len(picked) == 15:
                    break
    return picked
