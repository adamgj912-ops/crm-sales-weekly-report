"""Offline completeness gate. JSON stdin/file -> JSON stdout; no CRM/network access."""
import argparse
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

REQUIRED = {'followups', 'new_records', 'stage_changes', 'open_items', 'future_tasks'}

def audit(data):
    issues = []
    def fail(message): issues.append(message)
    def date(value):
        dt = datetime.fromisoformat(value)
        if dt.tzinfo is None: raise ValueError('timezone required')
        return dt
    try:
        start, cutoff = date(data['start']), date(data['cutoff'])
        if start > cutoff: fail('invalid period')
    except (KeyError, ValueError, TypeError):
        fail('missing/invalid timezone-aware period'); start = cutoff = None
    mode = data.get('report_mode')
    if mode not in ('weekly', 'historical_audit'): fail('missing/invalid report mode')
    if mode == 'weekly':
        scope = data.get('open_items_scope')
        if scope not in ('direct_open_list', 'period_related'): fail('missing/invalid open items scope')
        if scope == 'period_related' and not str(data.get('scope_disclosure') or '').strip():
            fail('period-related scope requires report disclosure')
    if mode == 'historical_audit' and not data.get('historical_audit_requested'):
        fail('historical audit requires explicit request evidence')
    if not data.get('account_key') or not data.get('scope_verified'): fail('run/scope unverified')
    sources = data.get('sources', [])
    by_name = {}
    bad = set()
    counts_by_source = Counter()
    keys = {}
    event_keys = {}
    balances = {}
    global_problem = bool(issues)
    for source in sources:
        name = source.get('name', '?')
        before = len(issues)
        if not name or name == '?' or name in by_name:
            fail(f'{name}: invalid/duplicate source')
            global_problem = True
        by_name[name] = source
        status = source.get('status')
        if status == 'not_visible':
            if not source.get('evidence'):
                fail(name + ': scope exclusion lacks evidence')
                bad.add(name)
            continue
        if status != 'complete':
            fail(f"{name}: {status} {source.get('evidence','')}")
            bad.add(name)
            continue
        if not source.get('evidence'): fail(name + ': missing source evidence')
        pages = source.get('pages', [])
        total = source.get('total')
        if not pages or [p.get('number') for p in pages] != list(range(1,len(pages)+1)):
            fail(name + ': missing pages')
        fingerprints = [p.get('fingerprint') for p in pages]
        if any(not f for f in fingerprints) or len(fingerprints) != len(set(fingerprints)):
            fail(name + ': repeated/unidentified pages')
        if not pages or pages[-1].get('last') is not True or any(p.get('last') for p in pages[:-1]):
            fail(name + ': invalid last page')
        counts = [p.get('count') for p in pages]
        if any(type(c) is not int or c < 0 for c in counts): fail(name + ': invalid counts')
        elif total is not None and (type(total) is not int or sum(counts) != total): fail(name + ': count mismatch')
        if source.get('filters_verified') is not True: fail(name + ': filters unverified')
        if len(issues) != before: bad.add(name)
    records = data.get('records', [])
    for i, record in enumerate(records):
        before = len(issues)
        name = record.get('source')
        if name not in by_name:
            fail(f'record {i}: unknown source')
            global_problem = True
            continue
        if by_name[name].get('status') == 'not_visible' or not record.get('evidence'):
            fail(f'record {i}: invalid evidence')
        counts_by_source[name] += 1
        field = 'id' if record.get('id') else 'fallback_key'
        identity = str(record.get(field) or '').strip()
        if not identity: fail(f'record {i}: no identity')
        key = (by_name[name].get('namespace',name),field,identity)
        if key in keys:
            fail(f'record {i}: duplicate {field}')
            bad.add(keys[key])
        keys[key] = name
        event_key = record.get('event_key')
        if event_key:
            if event_key in event_keys:
                fail(f'record {i}: duplicate event')
                bad.add(event_keys[event_key])
            event_keys[event_key] = name
        if type(record.get('weekly_fact')) is not bool:
            fail(f'record {i}: missing weekly_fact')
        elif record['weekly_fact']:
            try:
                raw = record['event_at']
                if len(raw) == 10:
                    event = datetime.strptime(raw,'%Y-%m-%d').replace(tzinfo=timezone(timedelta(hours=8)))
                    end = event + timedelta(days=1,seconds=-1)
                else:
                    event = end = date(raw)
                if start is None or not start <= event <= end <= cutoff: fail(f'record {i}: outside period')
            except (KeyError, ValueError, TypeError): fail(f'record {i}: event time unverified')
            if record.get('status') in ('草稿','作废'): fail(f'record {i}: excluded status')
        if len(issues) != before: bad.add(name)
    groups = defaultdict(set)
    for name, src in by_name.items():
        status = src.get('status')
        if status == 'complete' and name not in bad:
            raw = sum(p['count'] for p in src['pages'])
            kept = counts_by_source[name]
            omitted = src.get('omitted', [])
            for item in omitted:
                if (not str(item.get('reason') or '').strip() or
                    item.get('kind') not in ('excluded','duplicate') or
                    (item.get('kind') == 'duplicate' and item.get('ref') not in event_keys)):
                    fail(name + ': unexplained omission')
                    bad.add(name)
            if kept + len(omitted) != raw:
                fail(f'{name}: read {raw}, saved {kept}, omitted {len(omitted)}')
                bad.add(name)
            balances[name] = dict(read=raw,kept=kept,omitted=len(omitted))
        for category in src.get('covers',[]):
            groups[category].add('blocked' if name in bad else status)
    categories = {}
    for category in sorted(REQUIRED):
        states = groups[category]
        if not states: fail('uncovered: ' + category)
        categories[category] = ('blocked' if global_problem or not states or 'blocked' in states
                                else 'complete' if 'complete' in states else 'not_visible')
    if not any(s.get('status')=='complete' for s in sources): fail('no readable source')
    return {'complete': not issues, 'issues': issues, 'records': len(records),
            'categories': categories, 'balances': balances,
            'note': '结构校验不证明来源真实、语义正确或模块发现完整；仍须核对原文与范围。'}

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest')
    args = parser.parse_args()
    with open(args.manifest, encoding='utf-8') as f: result = audit(json.load(f))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(0 if result['complete'] else 2)
