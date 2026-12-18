"""Replay every old fixture through both engines. Development only."""
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch
import test_audit
from audit import audit

samples = []

def capture(data):
    samples.append(json.loads(json.dumps(data)))
    return audit(data)

with patch.object(test_audit, 'audit', capture):
    suite = unittest.defaultTestLoader.loadTestsFromModule(test_audit)
    if not unittest.TextTestRunner().run(suite).wasSuccessful():
        raise SystemExit(1)

for date in ['2026-12-07', '2026-12-08', '2026-12-07T00:00:00+08:00',
             '2026-12-06T15:59:59.999999+00:00','2026-12-08T03:01:27+00:00',
             '2026-12-08T03:01:27.000001+00:00','2026-02-30T03:01:27+00:00',
             '2026-12-07T12:00:00', None]:
    case = test_audit.AuditTests()
    case.setUp()
    case.data['records'][0]['event_at'] = date
    samples.append(case.data)

result = subprocess.run(['node','--input-type=module','-e',"""
import {audit} from './scripts/audit.mjs';
import {readFileSync} from 'node:fs';
console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(audit)));
"""], input=json.dumps(samples).encode(), stdout=subprocess.PIPE, check=True,
    cwd=Path(__file__).resolve().parents[2])
results = json.loads(result.stdout)
unittest.TestCase().assertEqual(results, [audit(sample) for sample in samples])
print(len(samples), 'matching audit results')
