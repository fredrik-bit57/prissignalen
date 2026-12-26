"""Öppen prislapp 0.4: builds the two files of the standard. Python 3.10 or newer, no dependencies.

https://prissignalen.se/oppen-prislapp/
SPDX-License-Identifier: MIT
"""

import re
from collections.abc import Iterable
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal

VERSION = "0.4"
TERMS = "https://prissignalen.se/oppen-prislapp/manifest-0.4.html"
_UNITS = {
    "GRM": "mass", "KGM": "mass", "MLT": "volume", "CLT": "volume", "DLT": "volume", "LTR": "volume",
    "MMT": "length", "CMT": "length", "MTR": "length", "MTK": "area", "C62": "pieces",
}
_CONDITIONS = {"used": "UsedCondition", "refurbished": "RefurbishedCondition", "damaged": "DamagedCondition"}


def _demand(holds, problem: str) -> None:
    if not holds:
        raise ValueError(problem)


def _filled(value) -> bool:
    return isinstance(value, str) and value.strip() != ""


def _blank(value) -> bool:
    return value is None or value == ""


def _https(value) -> bool:
    return isinstance(value, str) and value.startswith("https://") and len(value) > 8


def is_barcode(value) -> bool:
    digits = str(value)
    if not re.fullmatch(r"[0-9]{8}|[0-9]{12,14}", digits):
        return False
    total = sum(int(digit) * (1 if i % 2 else 3) for i, digit in enumerate(reversed(digits[:-1])))
    return (10 - total % 10) % 10 == int(digits[-1])


def permission(store: dict, prices: list[dict]) -> dict:
    """oppen-prislapp.json. Publishing it is the store's yes to TERMS, so someone who may decide that has to say it first.

    store: name, url, company, and if wanted org_number, contact and note (what is missing from the prices).
    prices: rows with format and url, and for a shop or an area also shop or area.
    """
    for key in ("name", "url", "company"):
        _demand(_filled(store.get(key)), f"store: {key} is missing")
    _demand(_https(store["url"]), "store: url must start with https://")
    number = store.get("org_number")
    _demand(not number or re.fullmatch(r"[0-9]{6}-[0-9]{4}", number), "store: org_number is written 556000-0000")
    # The month of a personal number is 01 to 12. A company has at least 20 there.
    _demand(not number or int(number[2:4]) >= 20, "store: org_number is a personal number, leave it out")
    _demand(prices, "prices: at least one row is needed")
    for row in prices:
        _demand(_filled(row.get("format")) and _https(row.get("url")), "prices: each row needs format and an https url")
    file = {"version": VERSION, "terms": TERMS, "store": {key: store[key] for key in ("name", "url", "company")}}
    if number:
        file["store"]["org_number"] = number
    if _filled(store.get("contact")):
        file["contact"] = store["contact"]
    file["covers"] = "part" if _filled(store.get("note")) else "all"
    if file["covers"] == "part":
        file["note"] = store["note"]
    return file | {"prices": list(prices)}


def product(p: dict) -> dict:
    """One product in the price file. The fields are described at https://prissignalen.se/oppen-prislapp/verktyg/ai.md"""
    # Databases often give an empty text for what is not known, and that is the same as leaving it out.
    p = {key: value for key, value in p.items() if not _blank(value)}
    sku = str(p["sku"]).strip() if p.get("sku") is not None else ""
    _demand(sku, "sku is missing")
    _demand(_filled(p.get("name")), f"{sku}: name is missing")
    _demand(_https(p.get("url")), f"{sku}: url must start with https://")
    made = {"@type": "Product", "sku": sku, "name": p["name"]}
    if p.get("gtin") is not None:
        _demand(is_barcode(p["gtin"]), f"{sku}: gtin is not a valid barcode")
        made["gtin"] = str(p["gtin"])
    if p.get("mpn") is not None:
        made["mpn"] = str(p["mpn"])
    if p.get("brand") is not None:
        made["brand"] = {"@type": "Brand", "name": p["brand"]}
    if p.get("deposit") is not None:
        made["additionalProperty"] = [
            {"@type": "PropertyValue", "propertyID": "pant", "value": _amount(p["deposit"], f"{sku}: deposit"), "unitText": "SEK"}
        ]
    offer = {"@type": "Offer", "url": p["url"]}
    if p.get("in_stock") is not None:
        _demand(isinstance(p["in_stock"], bool), f"{sku}: in_stock is true or false")
        offer["availability"] = f"https://schema.org/{'InStock' if p['in_stock'] else 'OutOfStock'}"
    if p.get("condition") is not None:
        _demand(p["condition"] in _CONDITIONS, f"{sku}: condition is used, refurbished or damaged")
        offer["itemCondition"] = f"https://schema.org/{_CONDITIONS[p['condition']]}"
    return made | {"offers": [offer | {"priceSpecification": _prices(p, sku)}]}


def price_file(products: Iterable[dict], modified: datetime) -> dict:
    """products: from product(). modified: when the prices were right, with a time zone."""
    products = list(products)
    _demand(products, "there are no products")
    skus = set()
    for made in products:
        _demand(made["sku"] not in skus, f"{made['sku']}: two products have this sku")
        skus.add(made["sku"])
    _demand(modified.tzinfo, "modified needs a time zone")
    return {
        "@context": "https://schema.org",
        "@type": "DataFeed",
        "license": TERMS,
        "dateModified": modified.isoformat(timespec="seconds"),
        "dataFeedElement": products,
    }


def _prices(p: dict, sku: str) -> list[dict]:
    prices = [_price(p.get("price"), f"{sku}: price")]
    if (pack := p.get("pack")) is not None:
        amount, unit = pack.get("amount"), pack.get("unit")
        per_amount, per_unit = pack.get("per_amount", 1), pack.get("per_unit", unit)
        for number in (amount, per_amount):
            _demand(type(number) in (int, float) and number > 0, f"{sku}: the amounts in pack are numbers above zero")
        _demand(
            unit in _UNITS and _UNITS[unit] == _UNITS.get(per_unit),
            f"{sku}: the units in pack are {', '.join(_UNITS)}, and both measure the same thing",
        )
        prices[0]["referenceQuantity"] = _quantity(amount, unit) | {"valueReference": _quantity(per_amount, per_unit)}
    if (campaign := p.get("campaign")) is not None:
        dates = _dates(campaign, f"{sku}: campaign")
        _demand(dates, f"{sku}: a campaign needs from or through. Without dates, give the lower price as price")
        lower = _price(campaign.get("price"), f"{sku}: campaign")
        _demand(Decimal(lower["price"]) < Decimal(prices[0]["price"]), f"{sku}: the price in campaign must be lower than price")
        prices.append(lower | dates)
        if not _blank(campaign.get("lowest_30_days")):
            lowest = _price(campaign["lowest_30_days"], f"{sku}: lowest_30_days")
            prices.append(lowest | {"priceType": "https://schema.org/StrikethroughPrice"} | dates)
    if p.get("regular_price") is not None:
        regular = _price(p["regular_price"], f"{sku}: regular_price")
        _demand(Decimal(regular["price"]) >= Decimal(prices[0]["price"]), f"{sku}: regular_price must not be lower than price")
        prices.append(regular | {"priceType": "https://schema.org/RegularPrice"})
    if (member := p.get("member")) is not None:
        _demand(_filled(member.get("name")) and _filled(member.get("requirement")), f"{sku}: member needs name and requirement")
        tier = {"@type": "MemberProgramTier", "name": member["name"], "hasTierRequirement": member["requirement"]}
        prices.append(_price(member.get("price"), f"{sku}: member") | {"validForMemberTier": tier} | _dates(member, f"{sku}: member"))
    if (multibuy := p.get("multibuy")) is not None:
        count = multibuy.get("count")
        _demand(isinstance(count, int) and count > 1, f"{sku}: multibuy needs a count of at least 2")
        prices.append(
            _price(multibuy.get("price"), f"{sku}: multibuy")
            | {
                "eligibleQuantity": {"@type": "QuantitativeValue", "minValue": count, "unitCode": "C62"},
                "referenceQuantity": _quantity(count, "C62"),
            }
            | _dates(multibuy, f"{sku}: multibuy")
        )
    return prices


def _price(value, where: str) -> dict:
    return {"@type": "UnitPriceSpecification", "price": _amount(value, where), "priceCurrency": "SEK"}


def _quantity(value, unit: str) -> dict:
    return {"@type": "QuantitativeValue", "value": value, "unitCode": unit}


def _amount(value, where: str) -> str:
    """Kronor as text with two decimals, because text cannot turn 24.90 into 24.899999."""
    _demand(re.fullmatch(r"[0-9]+(\.[0-9]+)?", str(value)), f"{where} is not a number such as 24.90")
    amount = Decimal(str(value)).quantize(Decimal("0.01"), ROUND_HALF_UP)
    _demand(amount > 0, f"{where} must be more than zero")
    return str(amount)


def _dates(given: dict, where: str) -> dict:
    found = {}
    for key, name in (("from", "validFrom"), ("through", "validThrough")):
        if _blank(given.get(key)):
            continue
        pattern = r"[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}(:[0-9]{2})?(Z|[+-][0-9]{2}:[0-9]{2}))?"
        _demand(re.fullmatch(pattern, str(given[key])) and _is_day(str(given[key])[:10]), f"{where}: {key} is a date, or a time with a time zone")
        found[name] = str(given[key])
    both = len(found) == 2
    _demand(not both or found["validFrom"][:10] <= found["validThrough"][:10], f"{where}: through is before from")
    return found


def _is_day(text: str) -> bool:
    try:
        date.fromisoformat(text)
    except ValueError:
        return False
    return True
