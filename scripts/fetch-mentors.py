#!/usr/bin/env python3
"""
Fetch public mentor / faculty directories (导师名录 / 师资队伍) from HAUST college
websites and generate structured JSON for the native MentorsPage.

Only publicly listed faculty info (name, college, title, degreeType,
directions, public email, official homepage URL) is collected.
"""
import concurrent.futures
import html
import json
import os
import re
import ssl
import time
import urllib.parse
import urllib.request

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    )
}

# mode:
#   linked     - 名录页内每位导师/教师指向个人主页（info/N/N.htm / content.jsp / detail*.jsp）
#   table      - 名录页是纯文字姓名表格（<td>姓名</td>），无个人主页，卡片跳转到名录页本身
#   titled     - 名录页是「张三教授、李四副教授」形式的纯文本，姓名 + 职称一起解析
#   tmgc_list  - 土建学院博导文本 + 硕导专业方向表（自动附带研究方向）
# paginate: True 时自动抓取该栏目同级静态分页（如 js/1.htm, js/2.htm...）
COLLEGES = [
    {"id": "jd", "name": "机电工程学院", "shortName": "机电学院", "group": "工科", "listUrl": "https://jd.haust.edu.cn/szdw/dsml.htm", "useFullBody": True},
    {"id": "cl", "name": "材料科学与工程学院", "shortName": "材料学院", "group": "工科", "listUrl": "https://cl.haust.edu.cn/szdw/dsml.htm", "useFullBody": True},
    {"id": "cd", "name": "车辆与交通工程学院", "shortName": "车辆学院", "group": "工科", "listUrl": "https://cd.haust.edu.cn/szdw/dsml.htm", "useFullBody": True},
    {"id": "ng", "name": "农业装备工程学院", "shortName": "农装学院", "group": "工科", "listUrl": "https://ng.haust.edu.cn/szdw/jgml.htm"},
    {"id": "dx", "name": "信息工程学院", "shortName": "信息学院", "group": "工科", "listUrl": "https://dx.haust.edu.cn/szdw/dsml.htm", "mode": "table"},
    {"id": "rj", "name": "软件学院", "shortName": "软件学院", "group": "工科", "listUrl": "https://rj.haust.edu.cn/szdw/jsjj.htm"},
    {"id": "tmgc", "name": "土木建筑学院", "shortName": "土建学院", "group": "工科", "listUrl": "https://tmgc.haust.edu.cn/szdw/sssds1.htm", "mode": "tmgc_list",
     "sources": [
         {"url": "https://tmgc.haust.edu.cn/szdw/bssds1.htm", "degree": "博导"},
         {"url": "https://tmgc.haust.edu.cn/szdw/sssds1.htm", "degree": "硕导"},
     ]},
    {"id": "hgzy", "name": "化学化工学院", "shortName": "化工学院", "group": "工科", "listUrl": "https://hgzy.haust.edu.cn/yjsjy/yjsds/bsyjsds.htm", "mode": "table"},
    {"id": "spsw", "name": "食品与生物工程学院", "shortName": "食品学院", "group": "农生", "listUrl": "https://spsw.haust.edu.cn/szdw/dsml.htm", "useFullBody": True},
    {"id": "dk", "name": "动物科技学院", "shortName": "动科学院", "group": "农生", "listUrl": "https://dk.haust.edu.cn/yjsjy/dsjj/cmxhcm.htm",
     "sources": [{"url": f"https://dk.haust.edu.cn/yjsjy/dsjj/{p}.htm"} for p in ("cmxhcm", "syxhsy", "swx", "nyyzy", "yyfz")]},
    {"id": "lx", "name": "园艺与植物保护学院", "shortName": "园艺学院", "group": "农生", "listUrl": "https://lx.haust.edu.cn/szdw.htm"},
    {"id": "math", "name": "数学与统计学院", "shortName": "数统学院", "group": "理科", "listUrl": "https://math.haust.edu.cn/szdw/zjjs/sssds.htm",
     "sources": [
         {"url": "https://math.haust.edu.cn/szdw/zjjs/bssds.htm", "degree": "博导"},
         {"url": "https://math.haust.edu.cn/szdw/zjjs/sssds.htm", "degree": "硕导"},
         {"url": "https://math.haust.edu.cn/szdw/zjjs/js.htm"},
     ]},
    {"id": "wl", "name": "物理工程学院", "shortName": "物理学院", "group": "理科", "listUrl": "https://wl.haust.edu.cn/szdw/zjjs.htm",
     "sources": [
         {"url": "https://wl.haust.edu.cn/szdw/zjjs.htm"},
         {"url": "https://wl.haust.edu.cn/szdw/zyjs.htm"},
     ]},
    {"id": "yx", "name": "基础医学与法医学院", "shortName": "基础医学院", "group": "医学", "listUrl": "https://yx.haust.edu.cn/szdw/zjjs.htm",
     "sources": [
         {"url": "https://yx.haust.edu.cn/szdw/zjjs.htm"},
         {"url": "https://yx.haust.edu.cn/szdw/zrjs.htm"},
     ]},
    {"id": "yg", "name": "医学技术与工程学院", "shortName": "医技学院", "group": "医学", "listUrl": "https://yg.haust.edu.cn/szdw1/yjsds1.htm", "useFullBody": True},
    {"id": "sxy", "name": "商学院", "shortName": "商学院", "group": "经管文", "listUrl": "https://sxy.haust.edu.cn/szdw/js.htm", "paginate": True,
     "sources": [
         {"url": "https://sxy.haust.edu.cn/szdw/js.htm", "defaultTitle": "教授"},
         {"url": "https://sxy.haust.edu.cn/szdw/fjs.htm", "defaultTitle": "副教授"},
     ]},
    {"id": "zs", "name": "马克思主义学院", "shortName": "马院", "group": "经管文", "listUrl": "https://zs.haust.edu.cn/yjsjy/dsdw1.htm", "mode": "titled",
     "sources": [{"url": "https://zs.haust.edu.cn/yjsjy/dsdw1.htm", "degree": "硕导"}]},
    {"id": "fx", "name": "法学院", "shortName": "法学院", "group": "经管文", "listUrl": "https://fx.haust.edu.cn/szdw/msfc.htm"},
    {"id": "yssj", "name": "艺术与设计学院", "shortName": "艺设学院", "group": "经管文", "listUrl": "https://yssj.haust.edu.cn/szdw/dsml.htm", "useFullBody": True},
    {"id": "gjxy", "name": "国际教育学院", "shortName": "国际学院", "group": "特色与书院", "listUrl": "https://gjxy.haust.edu.cn/szdw/ggkjs.htm"},
    {"id": "mdlgxy", "name": "莫动理工学院", "shortName": "莫动学院", "group": "特色与书院", "listUrl": "https://mdlgxy.haust.edu.cn/szdw/ggkjs.htm"},
]

PERSON_HREF_RE = re.compile(
    r'href=["\']([^"\']*(?:info/\d+/\d+\.htm|content\.jsp\?[^"\']*wbnewsid=\d+|detail\d*\.jsp\?[^"\']*wbnewsid=\d+))["\']([^>]*)>(.*?)</a>',
    re.I | re.S,
)
NAME_RE = re.compile(r"[\u4e00-\u9fa5·]{2,4}")
STOP_NAMES = {
    "资料下载", "更多", "查看详情", "通知公告", "学院简介", "师资概况", "导师名录", "教授", "副教授", "讲师",
    "研究员", "副研究员", "姓名", "职称", "性别", "学科", "专业", "序号", "备注", "研究方向", "博士生导师",
    "硕士生导师", "学术学位", "专业学位", "首页", "当前位置", "返回顶部", "学院概况", "师资队伍", "历史沿革",
    "现任领导", "组织机构", "重点学科", "学院新闻", "学术动态", "党群工作", "学生工作", "招生就业", "联系我们",
    "师资介绍", "专家教授", "专业教师", "专任教师", "优秀教师", "兼职教授", "骨干教师", "教师简介", "教工名录",
    "教师名录", "名师风采", "科研团队", "教学团队", "下载专区", "学校主页", "电子邮箱", "财务服务", "图书馆",
}

TITLE_RE = re.compile(r"(教授|副教授|研究员|副研究员|高级工程师|高级实验师|讲师|实验师)")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
DIR_RE = re.compile(
    r"(?:主要研究方向|研究方向|科研方向|研究领域|研究兴趣|学术方向|学科方向|从事)[：:\s]*([^\n。；;]{3,90})"
)
COURSE_RE = re.compile(r"(?:主讲课程|主讲)[：:\s]*([^\n。；;]{3,70})")
PUBLIC_EMAIL_BAD = (
    "webmaster", "admin@", "example", "xxx", "wlyb@", "rjgy@", "yxybgs@",
    "gjxy@", "ng@haust", "law02@", "cdxyyb@", "tmgcxy@", "hgbgs@", "xybgs@",
)


def fetch(url: str, timeout: int = 10) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
        raw = r.read()
        for enc in ("utf-8", "gb18030", "gbk"):
            try:
                return raw.decode(enc)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", "ignore")


def strip_html(raw: str) -> str:
    cleaned = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.I | re.S)
    cleaned = re.sub(r"<br\s*/?>|</p>|</div>|</tr>|</li>", "\n", cleaned, flags=re.I)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    cleaned = cleaned.replace("\xa0", " ")
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{2,}", "\n", cleaned)
    return cleaned.strip()


def clean_name(raw: str) -> str:
    return re.sub(r"[\s\u3000\xa0]+", "", strip_html(raw))


def main_content(body: str) -> str:
    """尽量截取正文区域，避免顶部导航与页脚友情链接噪声。"""
    seg = body
    for marker in ("当前位置", "detail-con-con", "vsb_content"):
        idx = seg.find(marker)
        if idx > 0:
            seg = seg[idx:]
            break
    end = len(seg)
    for marker in ("版权所有", "Copyright", "copyright", 'class="footer', 'id="footer'):
        idx = seg.find(marker)
        if idx > 0:
            end = min(end, idx)
    return seg[:end]


def degree_from_context(segment: str, pos: int, window: int = 2400) -> str:
    ctx_before = segment[max(0, pos - window):pos] if window else segment[:pos]
    last_bo = ctx_before.rfind("博士")
    last_shuo = ctx_before.rfind("硕士")
    if last_bo > last_shuo and last_bo != -1:
        return "博导"
    if last_shuo != -1:
        return "硕导"
    return ""


def discover_pages(url: str, body: str) -> list[str]:
    """发现类似 js.htm -> js/1.htm, js/2.htm 的静态分页链接。"""
    stem = os.path.splitext(os.path.basename(urllib.parse.urlparse(url).path))[0]
    if not stem:
        return []
    found = set()
    for m in re.finditer(rf'href=["\']([^"\']*?{re.escape(stem)}/\d+\.htm)["\']', body, re.I):
        found.add(urllib.parse.urljoin(url, m.group(1)))
    # 按页码倒序/正序规范化排序
    return sorted(found, key=lambda u: int(re.search(r"/(\d+)\.htm$", u).group(1)), reverse=True)


def parse_tmgc(url: str, body: str, fixed_degree: str) -> list[dict]:
    """解析土建学院博导文本页与硕导专业方向表。"""
    seg = main_content(body)
    found: list[dict] = []
    if fixed_degree == "博导":
        # 博导页每个姓名独立包在最内层 <span> 中（如 <span>海&nbsp; 然</span>）
        for raw_span in re.findall(r"<span[^>]*>([^<>]+)</span>", seg, re.I):
            name = clean_name(raw_span)
            if NAME_RE.fullmatch(name) and name not in STOP_NAMES and not any(
                w in name for w in ("导师", "学院", "开元", "邮编", "地址", "洛阳")
            ):
                found.append({"name": name, "degreeType": "博导", "title": "", "directions": [], "homepageUrl": url})
        return found

    # 硕导表：每行最后两列通常是 [招生方向, 硕导名单]
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", seg, re.I | re.S):
        cells = [strip_html(c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.I | re.S)]
        if len(cells) < 2:
            continue
        names_cell = cells[-1]
        direction = re.sub(r"\s+", "", cells[-2]) if len(cells) >= 2 else ""
        if "名单" in names_cell or "专业" in names_cell:
            continue
        if len(direction) > 18 or re.fullmatch(r"\d+", direction):
            direction = ""
        for raw_n in re.split(r"[、，,；;\s]+", names_cell):
            name = re.sub(r"[\s\u3000\xa0]+", "", raw_n)
            if NAME_RE.fullmatch(name) and name not in STOP_NAMES:
                found.append({
                    "name": name,
                    "degreeType": "硕导",
                    "title": "",
                    "directions": [direction] if direction else [],
                    "homepageUrl": url,
                })
    return found


def parse_source(college: dict, url: str, mode: str, fixed_degree: str, default_title: str = "") -> list[dict]:
    """返回 [{name, degreeType, title, directions, homepageUrl}]"""
    body = fetch(url, timeout=12)
    if mode == "tmgc_list":
        return parse_tmgc(url, body, fixed_degree)

    pages_html = [(url, body)]
    if college.get("paginate"):
        for purl in discover_pages(url, body)[:15]:
            try:
                pages_html.append((purl, fetch(purl, timeout=10)))
            except Exception:
                pass

    found: list[dict] = []
    for page_url, page_body in pages_html:
        seg = page_body if (mode == "linked" and college.get("useFullBody")) else main_content(page_body)
        if mode == "linked":
            for m in PERSON_HREF_RE.finditer(seg):
                attrs = m.group(2) or ""
                name = clean_name(m.group(3))
                if not NAME_RE.fullmatch(name):
                    tm = re.search(r'title=["\']([^"\']+)["\']', attrs)
                    name = clean_name(tm.group(1)) if tm else name
                if not NAME_RE.fullmatch(name) or name in STOP_NAMES:
                    continue
                found.append({
                    "name": name,
                    "degreeType": fixed_degree or degree_from_context(seg, m.start()),
                    "title": default_title,
                    "directions": [],
                    "homepageUrl": urllib.parse.urljoin(page_url, m.group(1)),
                })
        elif mode == "table":
            for m in re.finditer(r"<td[^>]*>(.*?)</td>", seg, re.I | re.S):
                name = clean_name(m.group(1))
                if not NAME_RE.fullmatch(name) or name in STOP_NAMES or TITLE_RE.fullmatch(name):
                    continue
                found.append({
                    "name": name,
                    "degreeType": fixed_degree or degree_from_context(seg, m.start(), window=0),
                    "title": default_title,
                    "directions": [],
                    "homepageUrl": page_url,
                })
        elif mode == "titled":
            for cell in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>|<p[^>]*>(.*?)</p>", seg, re.I | re.S):
                text = re.sub(r"[\s\u3000\xa0]+", "", strip_html(cell[0] or cell[1]))
                for piece in re.split(r"[、，,；;。]", text):
                    pm = re.fullmatch(r"([\u4e00-\u9fa5]{2,3}?)(副教授|教授|副研究员|研究员|讲师)", piece)
                    if pm and pm.group(1) not in STOP_NAMES:
                        found.append({
                            "name": pm.group(1),
                            "degreeType": fixed_degree,
                            "title": pm.group(2),
                            "directions": [],
                            "homepageUrl": page_url,
                        })
    return found


def extract_mentor_links(college: dict) -> list[dict]:
    mode = college.get("mode", "linked")
    sources = college.get("sources") or [{"url": college["listUrl"]}]
    mentors: list[dict] = []
    by_name: dict[str, dict] = {}
    seen_url = set()
    multi_source = len(sources) > 1

    for src in sources:
        try:
            items = parse_source(
                college,
                src["url"],
                src.get("mode", mode),
                src.get("degree", ""),
                src.get("defaultTitle", ""),
            )
        except Exception as e:
            print(f"    source failed {src['url']}: {e}")
            continue
        for it in items:
            is_profile = it["homepageUrl"] != src["url"] and mode not in ("table", "titled", "tmgc_list")
            if is_profile and it["homepageUrl"] in seen_url:
                continue
            # 多子页 / 纯名单模式按姓名合并（保留首次博导标记，合并多方向）
            existing = by_name.get(it["name"])
            if existing and (multi_source or not is_profile):
                for d in it.get("directions", []):
                    if d and d not in existing["directions"] and len(existing["directions"]) < 4:
                        existing["directions"].append(d)
                if not existing["degreeType"] and it["degreeType"]:
                    existing["degreeType"] = it["degreeType"]
                continue

            if is_profile:
                seen_url.add(it["homepageUrl"])
            rec = {
                "id": f"{college['id']}-{len(mentors) + 1}",
                "name": it["name"],
                "collegeId": college["id"],
                "collegeName": college["name"],
                "collegeShort": college["shortName"],
                "title": it["title"],
                "degreeType": it["degreeType"],
                "directions": list(it.get("directions", []))[:4],
                "email": "",
                "homepageUrl": it["homepageUrl"],
                "hasProfile": is_profile,
            }
            mentors.append(rec)
            by_name.setdefault(it["name"], rec)
    return mentors


def enrich_mentor(item: dict) -> dict:
    if not item.get("hasProfile", True):
        return item
    try:
        raw = fetch(item["homepageUrl"], timeout=8)
        body_seg = main_content(raw)
        text = strip_html(body_seg if len(body_seg) > 80 else raw)
        t_match = TITLE_RE.search(text[:2500])
        if t_match and not item["title"]:
            item["title"] = t_match.group(1)
        if "博士生导师" in text or "博导" in text:
            item["degreeType"] = "博导"
        elif "硕士生导师" in text or "硕导" in text:
            item["degreeType"] = item["degreeType"] or "硕导"
        for em in EMAIL_RE.findall(text):
            low = em.lower()
            if not any(bad in low for bad in PUBLIC_EMAIL_BAD):
                item["email"] = em
                break
        if not item["directions"]:
            d_match = DIR_RE.search(text) or COURSE_RE.search(text)
            if d_match:
                raw_dir = d_match.group(1).strip(" ：:，,、；;。")
                raw_dir = re.sub(r"^(?:主要)?(?:研究(?:方向|领域|兴趣)|主讲(?:课程)?)(?:为|是|包括|集中在)?[：:\s]*", "", raw_dir)
                raw_dir = re.sub(r"等课程$", "", raw_dir)
                parts = [
                    p.strip(" 。；;，,")
                    for p in re.split(r"[，,、；;/]+", raw_dir)
                    if 2 <= len(p.strip(" 。；;，,")) <= 24
                ]
                item["directions"] = parts[:4]
    except Exception:
        pass
    return item


def main():
    out_path = os.path.join(os.path.dirname(__file__), "..", "apps", "web", "src", "data", "mentors.json")
    previous: dict = {}
    if os.path.exists(out_path):
        try:
            with open(out_path, encoding="utf-8") as f:
                previous = json.load(f)
        except Exception:
            previous = {}
    prev_by_college: dict[str, list] = {}
    for m in previous.get("mentors", []):
        prev_by_college.setdefault(m.get("collegeId"), []).append(m)

    all_mentors = []
    fallback: list[dict] = []
    for c in COLLEGES:
        print(f"Fetching list for {c['name']} ({c['listUrl']})...")
        try:
            items = extract_mentor_links(c)
        except Exception as e:
            print(f"  ERROR: {e}")
            items = []
        old = prev_by_college.get(c["id"], [])
        if old and len(items) < max(3, int(len(old) * 0.5)):
            print(f"  only {len(items)} found (prev {len(old)}), keep previous data")
            fallback.extend(old)
            continue
        print(f"  found {len(items)} mentors")
        all_mentors.extend(items)

    print(f"Enriching {len(all_mentors)} mentor profiles (max_workers=14)...")
    t0 = time.time()
    enriched = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=14) as ex:
        for res in ex.map(enrich_mentor, all_mentors):
            enriched.append(res)
    elapsed = time.time() - t0
    with_dir = sum(1 for m in enriched if m["directions"])
    with_title = sum(1 for m in enriched if m["title"])
    with_email = sum(1 for m in enriched if m["email"])
    print(f"Done in {elapsed:.1f}s | total={len(enriched)} | title={with_title} | directions={with_dir} | email={with_email}")

    order = {c["id"]: i for i, c in enumerate(COLLEGES)}
    enriched = sorted(enriched + fallback, key=lambda m: order.get(m["collegeId"], 999))
    # 自动清洗同学院内被 ≥4 位不同姓名导师共用的学院公共邮箱
    email_owners: dict[tuple[str, str], set[str]] = {}
    for m in enriched:
        if m["email"]:
            email_owners.setdefault((m["collegeId"], m["email"].lower()), set()).add(m["name"])
    for m in enriched:
        if m["email"] and len(email_owners.get((m["collegeId"], m["email"].lower()), set())) >= 4:
            m["email"] = ""
    for c in COLLEGES:
        cnt = sum(1 for m in enriched if m["collegeId"] == c["id"])
        print(f"  {c['shortName']}: {cnt}")
    if not enriched:
        raise SystemExit("no mentors fetched, abort without overwriting")

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    changed = enriched != previous.get("mentors") or len(COLLEGES) != len(previous.get("colleges", []))
    payload = {
        "updatedAt": time.strftime("%Y-%m-%d") if changed else previous.get("updatedAt", time.strftime("%Y-%m-%d")),
        "colleges": [
            {
                "id": c["id"],
                "name": c["name"],
                "shortName": c["shortName"],
                "group": c["group"],
                "listUrl": c["listUrl"],
            }
            for c in COLLEGES
        ],
        "mentors": enriched,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"Saved -> {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
