"""Offline completeness gate. JSON stdin/file -> JSON stdout; no CRM/network access."""
import argparse
import json
from datetime import datetime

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
    covered = set()
    for source in sources:
        name = source.get('name', '?')
        status = source.get('status')
        if status == 'not_visible':
            if not source.get('evidence'): fail(name + ': scope exclusion lacks evidence')
            else: covered.update(source.get('covers', []))
            continue
        if status != 'complete': fail(name + ': incomplete')
        if not source.get('evidence'): fail(name + ': missing source evidence')
        pages = source.get('pages', [])
        total = source.get('total')
        if not pages or [p.get('number') for p in pages] != list(range(1,len(pages)+1)):
            fail(name + ': missing pages')
        fingerprints = [p.get('fingerprint') for p in pages]
        if any(not f for f in fingerprints) or len(fingerprints) != len(set(fingerprints)):
            fail(name + ': repeated/unidentified pages')
        if not pages or not pages[-1].get('last'): fail(name + ': last page unverified')
        counts = [p.get('count') for p in pages]
        if any(type(c) is not int or c < 0 for c in counts): fail(name + ': invalid counts')
        elif total is not None and (type(total) is not int or sum(counts) != total): fail(name + ': count mismatch')
        if not source.get('filters_verified'): fail(name + ': filters unverified')
        if status == 'complete': covered.update(source.get('covers', []))
    for category in sorted(REQUIRED-covered): fail('uncovered: ' + category)
    records = data.get('records', [])
    ids, duplicates = set(), []
    for i, record in enumerate(records):
        if not record.get('source') or not record.get('evidence'): fail(f'record {i}: missing evidence')
        key = (record.get('source'), record.get('id'))
        if record.get('id'):
            if key in ids: duplicates.append(i)
            ids.add(key)
        elif not record.get('fallback_key'): fail(f'record {i}: no identity')
        if record.get('weekly_fact'):
            try:
                event = date(record['event_at'])
                if start is None or not start <= event <= cutoff: fail(f'record {i}: outside period')
            except (KeyError, ValueError, TypeError): fail(f'record {i}: event time unverified')
            if record.get('status') in ('草稿','作废'): fail(f'record {i}: excluded status')
    if duplicates: fail('duplicate stable IDs: ' + str(duplicates))
    return {'complete': not issues, 'issues': issues, 'records': len(records),
            'note': '结构校验不证明来源真实、语义正确或模块发现完整；仍须核对原文与范围。'}

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest')
    args = parser.parse_args()
    with open(args.manifest, encoding='utf-8') as f: result = audit(json.load(f))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(0 if result['complete'] else 2)
