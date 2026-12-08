"""
Bilingual (zh-CN) translation pipeline for InternPing job postings.

Translates every job's free-text fields into natural Chinese recruiting terminology:
  - role                  -> role_zh
  - location              -> location_zh
  - visa_evidence         -> visa_evidence_zh
  - degree_evidence       -> degree_evidence_zh
  - category_evidence     -> category_evidence_zh
  - extraction_evidence   -> extraction_evidence_zh (JSON: salary_quote, required_skills_quote, preferred_skills_quote)

Uses a persistent cache (backend/translation_cache_zh.json) so daily GitHub Actions
syncs only translate newly discovered postings (typically a few seconds per day).
"""

import argparse
import concurrent.futures
import json
import logging
import os
import re
import sqlite3
import threading
import time
from typing import Dict, List, Optional, Set, Tuple

import requests

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BACKEND_DIR, "database.db")
CACHE_PATH = os.path.join(BACKEND_DIR, "translation_cache_zh.json")

ZH_COLUMNS = [
    "role_zh",
    "location_zh",
    "visa_evidence_zh",
    "degree_evidence_zh",
    "category_evidence_zh",
    "extraction_evidence_zh",
]

# US States & DC / Territories
US_STATES_ZH: Dict[str, str] = {
    "AL": "阿拉巴马州", "AK": "阿拉斯加州", "AZ": "亚利桑那州", "AR": "阿肯色州",
    "CA": "加州", "CO": "科罗拉多州", "CT": "康涅狄格州", "DE": "特拉华州",
    "FL": "佛罗里达州", "GA": "佐治亚州", "HI": "夏威夷州", "ID": "爱达荷州",
    "IL": "伊利诺伊州", "IN": "印第安纳州", "IA": "艾奥瓦州", "KS": "堪萨斯州",
    "KY": "肯塔基州", "LA": "路易斯安那州", "ME": "缅因州", "MD": "马里兰州",
    "MA": "马萨诸塞州", "MI": "密歇根州", "MN": "明尼苏达州", "MS": "密西西比州",
    "MO": "密苏里州", "MT": "蒙大拿州", "NE": "内布拉斯加州", "NV": "内华达州",
    "NH": "新罕布什尔州", "NJ": "新泽西州", "NM": "新墨西哥州", "NY": "纽约州",
    "NC": "北卡罗来纳州", "ND": "北达科他州", "OH": "俄亥俄州", "OK": "俄克拉荷马州",
    "OR": "俄勒冈州", "PA": "宾夕法尼亚州", "RI": "罗得岛州", "SC": "南卡罗来纳州",
    "SD": "南达科他州", "TN": "田纳西州", "TX": "得克萨斯州", "UT": "犹他州",
    "VT": "佛蒙特州", "VA": "弗吉尼亚州", "WA": "华盛顿州", "WV": "西弗吉尼亚州",
    "WI": "威斯康星州", "WY": "怀俄明州", "DC": "华盛顿特区", "PR": "波多黎各",
}

US_STATE_FULL_ZH: Dict[str, str] = {
    "alabama": "阿拉巴马州", "alaska": "阿拉斯加州", "arizona": "亚利桑那州", "arkansas": "阿肯色州",
    "california": "加州", "colorado": "科罗拉多州", "connecticut": "康涅狄格州", "delaware": "特拉华州",
    "florida": "佛罗里达州", "georgia": "佐治亚州", "hawaii": "夏威夷州", "idaho": "爱达荷州",
    "illinois": "伊利诺伊州", "indiana": "印第安纳州", "iowa": "艾奥瓦州", "kansas": "堪萨斯州",
    "kentucky": "肯塔基州", "louisiana": "路易斯安那州", "maine": "缅因州", "maryland": "马里兰州",
    "massachusetts": "马萨诸塞州", "michigan": "密歇根州", "minnesota": "明尼苏达州", "mississippi": "密西西比州",
    "missouri": "密苏里州", "montana": "蒙大拿州", "nebraska": "内布拉斯加州", "nevada": "内华达州",
    "new hampshire": "新罕布什尔州", "new jersey": "新泽西州", "new mexico": "新墨西哥州", "new york": "纽约",
    "north carolina": "北卡罗来纳州", "north dakota": "北达科他州", "ohio": "俄亥俄州", "oklahoma": "俄克拉荷马州",
    "oregon": "俄勒冈州", "pennsylvania": "宾夕法尼亚州", "rhode island": "罗得岛州", "south carolina": "南卡罗来纳州",
    "south dakota": "南达科他州", "tennessee": "田纳西州", "texas": "得克萨斯州", "utah": "犹他州",
    "vermont": "佛蒙特州", "virginia": "弗吉尼亚州", "washington": "华盛顿州", "west virginia": "西弗吉尼亚州",
    "wisconsin": "威斯康星州", "wyoming": "怀俄明州", "district of columbia": "华盛顿特区",
}

# Canadian Provinces & Territories
CA_PROVINCES_ZH: Dict[str, str] = {
    "ON": "安大略省", "QC": "魁北克省", "BC": "不列颠哥伦比亚省", "AB": "阿尔伯塔省",
    "MB": "马尼托巴省", "SK": "萨斯喀彻温省", "NS": "新斯科舍省", "NB": "新不伦瑞克省",
    "NL": "纽芬兰与拉布拉多省", "PE": "爱德华王子岛省", "NT": "西北地区", "YT": "育空地区", "NU": "努纳武特地区",
}

CA_PROVINCE_FULL_ZH: Dict[str, str] = {
    "ontario": "安大略省", "quebec": "魁北克省", "british columbia": "不列颠哥伦比亚省",
    "alberta": "阿尔伯塔省", "manitoba": "马尼托巴省", "saskatchewan": "萨斯喀彻温省",
    "nova scotia": "新斯科舍省", "new brunswick": "新不伦瑞克省",
}

COUNTRIES_ZH: Dict[str, str] = {
    "us": "美国", "u.s.": "美国", "usa": "美国", "u.s.a.": "美国",
    "united states": "美国", "united states of america": "美国",
    "canada": "加拿大", "uk": "英国", "u.k.": "英国", "united kingdom": "英国", "england": "英格兰",
    "germany": "德国", "france": "法国", "ireland": "爱尔兰", "netherlands": "荷兰",
    "switzerland": "瑞士", "spain": "西班牙", "italy": "意大利", "sweden": "瑞典",
    "poland": "波兰", "india": "印度", "singapore": "新加坡", "japan": "日本",
    "australia": "澳大利亚", "israel": "以色列", "brazil": "巴西", "mexico": "墨西哥",
    "china": "中国", "hong kong": "中国香港", "taiwan": "中国台湾", "south korea": "韩国",
    "europe": "欧洲", "emea": "欧洲/中东/非洲", "apac": "亚太地区", "north america": "北美",
}

# Major Tech & Financial Cities
CITIES_ZH: Dict[str, str] = {
    "sf": "旧金山", "san francisco": "旧金山", "bay area": "旧金山湾区", "sf bay area": "旧金山湾区",
    "silicon valley": "硅谷", "mountain view": "山景城", "palo alto": "帕洛阿尔托",
    "menlo park": "门洛帕克", "santa clara": "圣克拉拉", "san jose": "圣何塞",
    "sunnyvale": "桑尼维尔", "cupertino": "库比蒂诺", "redwood city": "红木城",
    "redwood shores": "红木海岸", "san mateo": "圣马特奥", "oakland": "奥克兰",
    "berkeley": "伯克利", "fremont": "弗里蒙特", "milpitas": "米尔皮塔斯",
    "south san francisco": "南旧金山", "foster city": "福斯特城", "los gatos": "洛斯加托斯",
    "burlingame": "伯灵格姆", "san bruno": "圣布鲁诺", "san carlos": "圣卡洛斯",
    "pleasanton": "普莱森顿", "dublin": "都柏林", "santa monica": "圣莫尼卡",
    "la": "洛杉矶", "los angeles": "洛杉矶", "culver city": "卡尔弗城",
    "el segundo": "埃尔塞贡多", "hawthorne": "霍桑", "irvine": "尔湾",
    "san diego": "圣地亚哥", "pasadena": "帕萨迪纳", "burbank": "伯班克",
    "costa mesa": "科斯塔梅萨", "newport beach": "纽波特比奇", "santa barbara": "圣芭芭拉",
    "sacramento": "萨克拉门托", "torrance": "托伦斯", "long beach": "长滩",
    "nyc": "纽约", "new york": "纽约", "new york city": "纽约", "manhattan": "曼哈顿",
    "brooklyn": "布鲁克林", "queens": "皇后区", "jersey city": "泽西市",
    "hoboken": "霍博肯", "newark": "纽瓦克", "princeton": "普林斯顿",
    "seattle": "西雅图", "bellevue": "贝尔维尤", "redmond": "雷德蒙德",
    "kirkland": "柯克兰", "bothell": "博塞尔", "tacoma": "塔科马", "spokane": "斯波坎",
    "boston": "波士顿", "cambridge": "剑桥", "waltham": "沃尔瑟姆",
    "somerville": "萨默维尔", "burlington": "伯灵顿", "lexington": "列克星敦",
    "austin": "奥斯汀", "dallas": "达拉斯", "plano": "普莱诺", "houston": "休斯顿",
    "irving": "欧文", "richardson": "理查森", "round rock": "朗德罗克", "san antonio": "圣安东尼奥",
    "fort worth": "沃思堡", "frisco": "弗里斯科",
    "chicago": "芝加哥", "evanston": "埃文斯顿", "naperville": "内珀维尔",
    "schaumburg": "绍姆堡", "champaign": "香槟", "urbana": "厄巴纳",
    "atlanta": "亚特兰大", "alpharetta": "阿尔法雷塔", "miami": "迈阿密",
    "tampa": "坦帕", "orlando": "奥兰多", "boca raton": "博卡拉顿", "jacksonville": "杰克逊维尔",
    "fort lauderdale": "劳德代尔堡",
    "washington": "华盛顿", "washington, d.c.": "华盛顿特区", "washington d.c.": "华盛顿特区",
    "arlington": "阿灵顿", "mclean": "麦克莱恩", "reston": "雷斯顿", "herndon": "赫恩登",
    "tysons": "泰森斯", "alexandria": "亚历山德里亚", "bethesda": "贝塞斯达",
    "baltimore": "巴尔的摩", "richmond": "里士满",
    "denver": "丹佛", "boulder": "博尔德", "colorado springs": "科罗拉多斯普林斯",
    "phoenix": "菲尼克斯", "scottsdale": "斯科茨代尔", "tempe": "坦佩", "chandler": "钱德勒",
    "tucson": "图森", "salt lake city": "盐湖城", "lehi": "李海", "provo": "普罗沃",
    "las vegas": "拉斯维加斯", "reno": "里诺",
    "portland": "波特兰", "hillsboro": "希尔斯伯勒", "beaverton": "比弗顿",
    "minneapolis": "明尼阿波利斯", "st. paul": "圣保罗", "saint paul": "圣保罗",
    "detroit": "底特律", "ann arbor": "安娜堡", "dearborn": "迪尔伯恩", "troy": "特洛伊",
    "pittsburgh": "匹兹堡", "philadelphia": "费城", "malvern": "莫尔文",
    "raleigh": "罗利", "durham": "达勒姆", "charlotte": "夏洛特", "cary": "卡里",
    "research triangle park": "三角研究园", "chapel hill": "教堂山",
    "columbus": "哥伦布", "cleveland": "克利夫兰", "cincinnati": "辛辛那提",
    "indianapolis": "印第安纳波利斯", "nashville": "纳什维尔", "memphis": "孟菲斯",
    "st. louis": "圣路易斯", "saint louis": "圣路易斯", "kansas city": "堪萨斯城",
    "madison": "麦迪逊", "milwaukee": "密尔沃基", "stamford": "斯坦福德", "hartford": "哈特福德",
    "new haven": "纽黑文", "providence": "普罗维登斯", "rochester": "罗切斯特",
    "buffalo": "布法罗", "albany": "奥尔巴尼", "ithaca": "伊萨卡",
    "new orleans": "新奥尔良", "birmingham": "伯明翰", "huntsville": "亨茨维尔",
    "omaha": "奥马哈", "des moines": "得梅因", "boise": "博伊西", "albuquerque": "阿尔伯克基",
    "honolulu": "火奴鲁鲁", "anchorage": "安克雷奇",
    # Canada
    "toronto": "多伦多", "waterloo": "滑铁卢", "vancouver": "温哥华", "montreal": "蒙特利尔",
    "montréal": "蒙特利尔", "ottawa": "渥太华", "calgary": "卡尔加里", "edmonton": "埃德蒙顿",
    "mississauga": "密西沙加", "markham": "万锦", "kitchener": "基奇纳", "burnaby": "本拿比",
    "halifax": "哈利法克斯", "winnipeg": "温尼伯", "quebec city": "魁北克市", "victoria": "维多利亚",
    "kanata": "卡纳塔", "richmond hill": "列治文山", "london": "伦敦",
    # International
    "zurich": "苏黎世", "zürich": "苏黎世", "paris": "巴黎", "berlin": "柏林",
    "munich": "慕尼黑", "amsterdam": "阿姆斯特丹", "tokyo": "东京", "sydney": "悉尼",
    "melbourne": "墨尔本", "tel aviv": "特拉维夫", "bengaluru": "班加罗尔", "bangalore": "班加罗尔",
    "hyderabad": "海得拉巴", "mumbai": "孟买", "singapore": "新加坡", "madrid": "马德里",
    "barcelona": "巴塞罗那", "stockholm": "斯德哥尔摩", "warsaw": "华沙", "krakow": "克拉科夫",
    "edinburgh": "爱丁堡", "manchester": "曼彻斯特", "oxford": "牛津",
    # Work modes
    "remote": "远程", "work from home": "远程", "wfh": "远程", "anywhere": "不限地点",
    "hybrid": "混合办公", "onsite": "线下办公", "on-site": "线下办公", "in-person": "线下办公",
    "flexible": "灵活办公", "multiple locations": "多地可选", "various locations": "多地可选",
    "nationwide": "全美多地",
}

BATCH_SEP = "\n<<<IP_SEG_9X7>>>\n"

# Protect key tech/recruiting tokens during translation or fix common MT quirks
POST_REPLACEMENTS: List[Tuple[str, str]] = [
    ("软件工程实习生", "软件工程实习生"),
    ("软件工程师实习生", "软件工程师实习生"),
    ("实习生实习生", "实习生"),
    ("暑期实习生 - 暑期", "暑期实习生"),
    ("合作社实习生", "Co-op 合作实习生"),
    ("合作社", "Co-op"),
    ("联合办公", "Co-op"),
    ("定量研究", "量化研究"),
    ("定量交易", "量化交易"),
    ("定量分析", "量化分析"),
    ("定量开发", "量化开发"),
    ("定量", "量化"),
    ("机器学习工程师实习", "机器学习工程师实习"),
    ("前向部署工程师", "前线部署工程师 (FDE)"),
    ("转发部署工程师", "前线部署工程师 (FDE)"),
    ("技术团队成员", "技术专家 (MTS)"),
    ("技术人员", "技术专家 (MTS)"),
    ("博士实习", "博士实习"),
    ("本科生", "本科生"),
    ("研究生", "研究生"),
    ("远程 - 美国", "远程（美国）"),
    ("美国远程", "远程（美国）"),
    ("美国偏远地区", "远程（美国）"),
    ("加拿大偏远地区", "远程（加拿大）"),
    ("赞助商", "签证赞助"),
    ("美国公民身份", "美国公民身份"),
    ("国际武器贸易条例", "ITAR 国际武器贸易条例"),
]


def load_cache(path: str = CACHE_PATH) -> Dict[str, str]:
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    return data
        except Exception as exc:
            logging.warning(f"Could not read translation cache {path}: {exc}")
    return {}


def save_cache(cache: Dict[str, str], path: str = CACHE_PATH) -> None:
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=2, sort_keys=True)
    os.replace(tmp_path, path)


def normalize_glued_locations(raw: str) -> str:
    """Fix concatenated SimplifyJobs location strings like 'Miami, FLChicago, IL' or 'SFNYC'."""
    s = str(raw or "").strip()
    if not s:
        return ""
    # Strip leading "N locations" prefix
    s = re.sub(r"^\d+\s*locations?\s*[,;:-]?\s*", "", s, flags=re.IGNORECASE).strip()
    # Split state code directly followed by capitalized city or metro code: ", FLChicago" -> ", FL; Chicago", ", VANYC" -> ", VA; NYC"
    s = re.sub(r"(,\s*[A-Z]{2})(?=[A-Z][a-z]|NYC|SF|LA|DC)", r"\1; ", s)
    # Split known glued metro codes: "SFNYC", "NYCSunnyvale", "LALos Gatos", "SFBay"
    s = re.sub(r"\b(NYC|SF|LA|DC)(?=[A-Z][a-z]|NYC|SF|LA|DC)", r"\1; ", s)
    # Split "CanadaSeattle" or "UKLondon"
    s = re.sub(r"(Canada|USA|UK|Remote)(?=[A-Z][a-z])", r"\1; ", s)
    return s


def translate_location_segment_dict(segment: str) -> Optional[str]:
    """Translate a single location segment using deterministic dictionaries if fully known."""
    seg = segment.strip()
    if not seg:
        return ""

    # Handle parenthetical tags like "San Francisco, CA (Hybrid)" or "Remote (US)"
    paren_zh = ""
    m_paren = re.search(r"\(([^)]+)\)\s*$", seg)
    if m_paren:
        inner = m_paren.group(1).strip()
        inner_low = inner.lower()
        if inner_low in CITIES_ZH:
            paren_zh = f"（{CITIES_ZH[inner_low]}）"
        elif inner_low in COUNTRIES_ZH:
            paren_zh = f"（{COUNTRIES_ZH[inner_low]}）"
        elif inner.upper() in US_STATES_ZH:
            paren_zh = f"（{US_STATES_ZH[inner.upper()]}）"
        else:
            return None
        seg = seg[: m_paren.start()].strip()

    # Handle "Remote - US" / "Remote - Canada" / "Remote in USA"
    m_rem = re.match(r"^(Remote|Hybrid|On-?site)\s*[-–/|:]\s*(.+)$", seg, flags=re.IGNORECASE)
    if m_rem:
        mode = CITIES_ZH.get(m_rem.group(1).lower(), m_rem.group(1))
        rest = translate_location_segment_dict(m_rem.group(2))
        if rest is not None:
            return f"{mode}（{rest}）{paren_zh}"
        return None

    low = seg.lower()
    if low in CITIES_ZH:
        return CITIES_ZH[low] + paren_zh
    if low in COUNTRIES_ZH:
        return COUNTRIES_ZH[low] + paren_zh
    if low in US_STATE_FULL_ZH:
        return US_STATE_FULL_ZH[low] + paren_zh
    if low in CA_PROVINCE_FULL_ZH:
        return CA_PROVINCE_FULL_ZH[low] + paren_zh

    # Comma-separated parts: e.g. "San Francisco, CA" or "Vancouver, BC, Canada"
    if "," in seg:
        parts = [p.strip() for p in seg.split(",") if p.strip()]
        out_parts: List[str] = []
        is_ca = any(p.lower() == "canada" or p.upper() in CA_PROVINCES_ZH for p in parts)
        for idx, p in enumerate(parts):
            p_low = p.lower()
            p_up = p.upper()
            if idx == 0 and p_low in CITIES_ZH:
                out_parts.append(CITIES_ZH[p_low])
            elif p_up in CA_PROVINCES_ZH and (is_ca or idx >= 1):
                out_parts.append(CA_PROVINCES_ZH[p_up])
            elif p_up in US_STATES_ZH and idx >= 1:
                out_parts.append(US_STATES_ZH[p_up])
            elif p_low in COUNTRIES_ZH:
                out_parts.append(COUNTRIES_ZH[p_low])
            elif p_low in US_STATE_FULL_ZH:
                out_parts.append(US_STATE_FULL_ZH[p_low])
            elif p_low in CA_PROVINCE_FULL_ZH:
                out_parts.append(CA_PROVINCE_FULL_ZH[p_low])
            elif p_low in CITIES_ZH:
                out_parts.append(CITIES_ZH[p_low])
            else:
                return None
        return ", ".join(out_parts) + paren_zh

    return None


def postprocess_zh(text: str, kind: str = "general") -> str:
    s = str(text or "").strip()
    if not s:
        return ""
    for src, dst in POST_REPLACEMENTS:
        s = s.replace(src, dst)
    # Clean stray spaces around Chinese punctuation
    s = re.sub(r"\s*([，。；：！？（）「」])\s*", r"\1", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    if kind == "location":
        s = s.replace("；", "; ").replace("，", ", ")
        s = re.sub(r"\s*;\s*", "; ", s)
        s = re.sub(r"\s*,\s*", ", ", s)
    return s


def google_translate_gtx(text: str, session: requests.Session, retries: int = 4) -> Optional[str]:
    url = "https://translate.googleapis.com/translate_a/single"
    params = {
        "client": "gtx",
        "sl": "en",
        "tl": "zh-CN",
        "dt": "t",
    }
    for attempt in range(retries):
        try:
            resp = session.post(
                url,
                params=params,
                data={"q": text},
                timeout=20,
                headers={
                    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
                },
            )
            if resp.status_code == 200:
                payload = resp.json()
                if isinstance(payload, list) and payload and isinstance(payload[0], list):
                    translated = "".join(seg[0] for seg in payload[0] if isinstance(seg, list) and seg and seg[0])
                    return translated.strip()
            if resp.status_code in (429, 500, 502, 503, 504):
                time.sleep(1.5 * (2 ** attempt))
                continue
            logging.warning(f"GTX HTTP {resp.status_code}: {resp.text[:160]}")
            time.sleep(1.0 * (attempt + 1))
        except Exception as exc:
            logging.warning(f"GTX request error (attempt {attempt + 1}/{retries}): {exc}")
            time.sleep(1.5 * (attempt + 1))
    return None


def mymemory_translate(text: str, session: requests.Session) -> Optional[str]:
    if len(text) > 480:
        return None
    try:
        resp = session.get(
            "https://api.mymemory.translated.net/get",
            params={"q": text, "langpair": "en|zh-CN"},
            timeout=15,
        )
        if resp.status_code == 200:
            data = resp.json()
            txt = data.get("responseData", {}).get("translatedText")
            if txt and "MYMEMORY WARNING" not in txt.upper():
                return txt.strip()
    except Exception:
        return None
    return None


def translate_batch_items(items: List[str], kind: str = "general") -> Dict[str, str]:
    """Translate a batch of strings via GTX using delimiter packing, with per-item fallback."""
    if not items:
        return {}
    session = requests.Session()
    results: Dict[str, str] = {}

    if len(items) == 1:
        item = items[0]
        zh = google_translate_gtx(item, session) or mymemory_translate(item, session)
        if zh:
            results[item] = postprocess_zh(zh, kind=kind)
        return results

    joined = BATCH_SEP.join(items)
    translated = google_translate_gtx(joined, session)
    if translated:
        # Match separator even if MT added spaces or converted brackets slightly
        parts = re.split(r"\s*<{2,3}\s*IP_SEG_9X7\s*>{2,3}\s*", translated)
        if len(parts) == len(items):
            for src, dst in zip(items, parts):
                cleaned = postprocess_zh(dst, kind=kind)
                if cleaned:
                    results[src] = cleaned
            return results

    # Fallback: translate items individually if delimiter split drifted
    for item in items:
        zh = google_translate_gtx(item, session) or mymemory_translate(item, session)
        if zh:
            results[item] = postprocess_zh(zh, kind=kind)
        time.sleep(0.12)
    return results


def chunk_texts(texts: List[str], max_chars: int = 2400, max_items: int = 25) -> List[List[str]]:
    chunks: List[List[str]] = []
    cur: List[str] = []
    cur_len = 0
    for t in texts:
        add_len = len(t) + len(BATCH_SEP)
        if cur and (cur_len + add_len > max_chars or len(cur) >= max_items):
            chunks.append(cur)
            cur = []
            cur_len = 0
        cur.append(t)
        cur_len += add_len
    if cur:
        chunks.append(cur)
    return chunks


def batch_translate_missing(
    missing_items: List[str],
    cache: Dict[str, str],
    kind: str = "general",
    workers: int = 4,
    cache_path: str = CACHE_PATH,
    dry_run: bool = False,
) -> int:
    unique_missing = sorted({s.strip() for s in missing_items if s and s.strip() and s.strip() not in cache})
    if not unique_missing:
        return 0
    logging.info(f"[{kind}] Translating {len(unique_missing)} uncached unique strings...")
    if dry_run:
        return 0

    batches = chunk_texts(unique_missing, max_chars=2200, max_items=24)
    lock = threading.Lock()
    added = 0
    completed = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        future_map = {pool.submit(translate_batch_items, b, kind): b for b in batches}
        for fut in concurrent.futures.as_completed(future_map):
            res = fut.result()
            with lock:
                for k, v in res.items():
                    if v:
                        cache[k] = v
                        added += 1
                completed += 1
                if completed % 10 == 0 or completed == len(batches):
                    save_cache(cache, cache_path)
                    logging.info(f"[{kind}] Progress: {completed}/{len(batches)} batches ({added}/{len(unique_missing)} translated)")
    return added


def ensure_zh_columns(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    existing = {r[1] for r in cur.execute("PRAGMA table_info(internship)").fetchall()}
    for col in ZH_COLUMNS:
        if col not in existing:
            cur.execute(f"ALTER TABLE internship ADD COLUMN {col} TEXT")
            logging.info(f"Added SQLite column internship.{col}")
    conn.commit()


def translate_location_full(raw_loc: str, cache: Dict[str, str]) -> Tuple[Optional[str], List[str]]:
    """
    Returns (translated_location_or_None, list_of_uncached_segments).
    """
    cleaned = normalize_glued_locations(raw_loc)
    if not cleaned:
        return None, []
    segments = [p.strip() for p in re.split(r"\s*;\s*|\s*\|\s*", cleaned) if p.strip()]
    out: List[str] = []
    missing: List[str] = []
    for seg in segments:
        dict_zh = translate_location_segment_dict(seg)
        if dict_zh is not None:
            out.append(dict_zh)
            continue
        cache_key = f"loc::{seg}"
        if cache_key in cache:
            out.append(cache[cache_key])
            continue
        # Try translating just the city prefix if state/country suffix is known
        if "," in seg:
            parts = [p.strip() for p in seg.split(",") if p.strip()]
            tail_parts = parts[1:]
            tail_zh = []
            tail_ok = True
            is_ca = any(p.lower() == "canada" or p.upper() in CA_PROVINCES_ZH for p in parts)
            for p in tail_parts:
                p_up, p_low = p.upper(), p.lower()
                if p_up in CA_PROVINCES_ZH and is_ca:
                    tail_zh.append(CA_PROVINCES_ZH[p_up])
                elif p_up in US_STATES_ZH:
                    tail_zh.append(US_STATES_ZH[p_up])
                elif p_low in COUNTRIES_ZH:
                    tail_zh.append(COUNTRIES_ZH[p_low])
                elif p_low in US_STATE_FULL_ZH:
                    tail_zh.append(US_STATE_FULL_ZH[p_low])
                elif p_low in CA_PROVINCE_FULL_ZH:
                    tail_zh.append(CA_PROVINCE_FULL_ZH[p_low])
                else:
                    tail_ok = False
                    break
            if tail_ok and parts[0]:
                city_key = parts[0]
                if city_key in cache:
                    out.append(", ".join([cache[city_key]] + tail_zh))
                    continue
                missing.append(city_key)
                out.append("")
                continue
        if seg in cache:
            out.append(cache[seg])
        else:
            missing.append(seg)
            out.append("")
    if missing:
        return None, missing
    return "; ".join(out), []


def parse_evidence_template(raw: str) -> Tuple[Optional[str], str]:
    """
    Extract structured prefix like "JD match: '...'" or "Role title match: '...' in '...'"
    so we preserve clean Chinese structure while translating inner text.
    """
    s = str(raw or "").strip()
    m1 = re.match(r"^Role title match:\s*'(.+)'\s+in\s+'(.+)'$", s)
    if m1:
        return "role_in", f"{m1.group(1)}|||{m1.group(2)}"
    m2 = re.match(r"^Role title match:\s*'(.+)'$", s)
    if m2:
        return "role_only", m2.group(1)
    m3 = re.match(r"^JD match:\s*'(.+)'$", s, flags=re.DOTALL)
    if m3:
        return "jd_only", m3.group(1)
    m4 = re.match(r"^JD keyword match:\s*'(.+)'$", s, flags=re.DOTALL)
    if m4:
        return "jd_kw", m4.group(1)
    return None, s


def format_evidence_zh(raw: str, cache: Dict[str, str]) -> Tuple[Optional[str], List[str]]:
    s = str(raw or "").strip()
    if not s:
        return None, []
    kind, inner = parse_evidence_template(s)
    if kind == "role_in":
        kw, role_txt = inner.split("|||", 1)
        missing = [x for x in (kw, role_txt) if x and x not in cache]
        if missing:
            return None, missing
        return f"职位名称匹配：「{cache.get(kw, kw)}」（源自「{cache.get(role_txt, role_txt)}」）", []
    if kind == "role_only":
        if inner not in cache:
            return None, [inner]
        return f"职位名称匹配：「{cache[inner]}」", []
    if kind == "jd_only":
        if inner not in cache:
            return None, [inner]
        return f"JD 原文匹配：「{cache[inner]}」", []
    if kind == "jd_kw":
        if inner not in cache:
            return None, [inner]
        return f"JD 关键词匹配：「{cache[inner]}」", []
    if s not in cache:
        return None, [s]
    return cache[s], []


def run_translation_pipeline(db_path: str = DB_PATH, cache_path: str = CACHE_PATH, workers: int = 4, dry_run: bool = False) -> Dict[str, int]:
    cache = load_cache(cache_path)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    ensure_zh_columns(conn)
    cur = conn.cursor()

    rows = cur.execute(
        """
        SELECT id, role, location, visa_evidence, degree_evidence, category_evidence, extraction_evidence,
               role_zh, location_zh, visa_evidence_zh, degree_evidence_zh, category_evidence_zh, extraction_evidence_zh
        FROM internship
        ORDER BY id ASC
        """
    ).fetchall()

    missing_roles: Set[str] = set()
    missing_locs: Set[str] = set()
    missing_evidence: Set[str] = set()

    for r in rows:
        role = (r["role"] or "").strip()
        if role and role not in cache:
            missing_roles.add(role)

        loc = (r["location"] or "").strip()
        if loc:
            _, loc_miss = translate_location_full(loc, cache)
            missing_locs.update(loc_miss)

        for col in ("visa_evidence", "degree_evidence", "category_evidence"):
            val = (r[col] or "").strip()
            if val:
                _, ev_miss = format_evidence_zh(val, cache)
                missing_evidence.update(ev_miss)

        ext_raw = (r["extraction_evidence"] or "").strip()
        if ext_raw:
            try:
                ext_obj = json.loads(ext_raw)
                if isinstance(ext_obj, dict):
                    for qk in ("salary_quote", "required_skills_quote", "preferred_skills_quote"):
                        qv = (ext_obj.get(qk) or "").strip()
                        if qv and qv not in cache:
                            missing_evidence.add(qv)
            except Exception:
                pass

    logging.info(
        f"Scan complete ({len(rows)} rows): uncached roles={len(missing_roles)}, "
        f"location segments={len(missing_locs)}, evidence quotes={len(missing_evidence)}"
    )

    added_roles = batch_translate_missing(list(missing_roles), cache, kind="role", workers=workers, cache_path=cache_path, dry_run=dry_run)
    added_locs = batch_translate_missing(list(missing_locs), cache, kind="location", workers=workers, cache_path=cache_path, dry_run=dry_run)
    added_ev = batch_translate_missing(list(missing_evidence), cache, kind="evidence", workers=workers, cache_path=cache_path, dry_run=dry_run)

    if dry_run:
        conn.close()
        return {"rows": len(rows), "missing_roles": len(missing_roles), "missing_locs": len(missing_locs), "missing_ev": len(missing_evidence)}

    save_cache(cache, cache_path)

    updated = 0
    for r in rows:
        role = (r["role"] or "").strip()
        role_zh = cache.get(role) if role else None

        loc = (r["location"] or "").strip()
        loc_zh, _ = translate_location_full(loc, cache) if loc else (None, [])

        visa_zh, _ = format_evidence_zh(r["visa_evidence"], cache) if r["visa_evidence"] else (None, [])
        deg_zh, _ = format_evidence_zh(r["degree_evidence"], cache) if r["degree_evidence"] else (None, [])
        cat_zh, _ = format_evidence_zh(r["category_evidence"], cache) if r["category_evidence"] else (None, [])

        ext_zh = None
        ext_raw = (r["extraction_evidence"] or "").strip()
        if ext_raw:
            try:
                ext_obj = json.loads(ext_raw)
                if isinstance(ext_obj, dict):
                    zh_obj = {}
                    for qk in ("salary_quote", "required_skills_quote", "preferred_skills_quote"):
                        qv = (ext_obj.get(qk) or "").strip()
                        if qv:
                            zh_obj[qk] = cache.get(qv, qv)
                    if zh_obj:
                        ext_zh = json.dumps(zh_obj, ensure_ascii=False)
            except Exception:
                ext_zh = None

        if (
            role_zh != r["role_zh"]
            or loc_zh != r["location_zh"]
            or visa_zh != r["visa_evidence_zh"]
            or deg_zh != r["degree_evidence_zh"]
            or cat_zh != r["category_evidence_zh"]
            or ext_zh != r["extraction_evidence_zh"]
        ):
            cur.execute(
                """
                UPDATE internship
                SET role_zh = ?,
                    location_zh = ?,
                    visa_evidence_zh = ?,
                    degree_evidence_zh = ?,
                    category_evidence_zh = ?,
                    extraction_evidence_zh = ?
                WHERE id = ?
                """,
                (role_zh, loc_zh, visa_zh, deg_zh, cat_zh, ext_zh, r["id"]),
            )
            updated += 1

    conn.commit()
    conn.close()

    logging.info(
        f"Translation sync finished: updated {updated}/{len(rows)} rows "
        f"(newly cached: roles={added_roles}, locs={added_locs}, evidence={added_ev}; total cache={len(cache)})"
    )
    return {
        "rows": len(rows),
        "updated": updated,
        "added_roles": added_roles,
        "added_locs": added_locs,
        "added_ev": added_ev,
        "cache_size": len(cache),
    }


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    parser = argparse.ArgumentParser(description="Translate InternPing job postings into Chinese (zh-CN)")
    parser.add_argument("--workers", type=int, default=4, help="Concurrent batch translation workers")
    parser.add_argument("--dry-run", action="store_true", help="Only count uncached strings without translating")
    args = parser.parse_args()
    run_translation_pipeline(workers=args.workers, dry_run=args.dry_run)


if __name__ == "__main__":
    main()
