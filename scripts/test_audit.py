import copy
import unittest
from audit import audit

class AuditTests(unittest.TestCase):
    def setUp(self):
        self.data = dict(account_key='sample', scope_verified=True, report_mode='weekly', open_items_scope='direct_open_list',
            start='2026-12-07T00:00:00+08:00',cutoff='2026-12-08T11:01:27+08:00',
            sources=[dict(name='fixture',status='complete',evidence='fixture only',
                covers=['followups','new_records','stage_changes','open_items','future_tasks'],
                filters_verified=True,total=1,pages=[dict(number=1,count=1,fingerprint='one',last=True)])],
            records=[dict(source='fixture',id='1',evidence='fixture only',event_at='2026-12-07T10:00:00+08:00',weekly_fact=True,status='完成')])
    def test_valid(self): self.assertTrue(audit(self.data)['complete'])
    def test_period_related_disclosed(self):
        self.data.update(open_items_scope='period_related', scope_disclosure='仅本期涉及事项')
        self.assertTrue(audit(self.data)['complete'])
    def test_period_related_missing_disclosure(self):
        self.data.update(open_items_scope='period_related')
        self.assertFalse(audit(self.data)['complete'])
    def test_missing_report_scope(self):
        self.data.pop('open_items_scope')
        self.assertFalse(audit(self.data)['complete'])
    def test_historical_requires_request(self):
        self.data.update(report_mode='historical_audit')
        self.assertFalse(audit(self.data)['complete'])
        self.data['historical_audit_requested']='用户要求全部历史未结盘点'
        self.assertTrue(audit(self.data)['complete'])
    def test_unknown_mode(self):
        self.data['report_mode']='fast'
        self.assertFalse(audit(self.data)['complete'])
    def test_pending(self):
        self.data['sources'][0]['status']='pending';self.assertFalse(audit(self.data)['complete'])
    def test_missing_category(self):
        self.data['sources'][0]['covers'].remove('open_items');self.assertFalse(audit(self.data)['complete'])
    def test_created_date_not_event(self):
        self.data['records'][0].pop('event_at');self.data['records'][0]['created_at']='2026-12-07T10:00:00+08:00'
        self.assertFalse(audit(self.data)['complete'])
    def test_outside_cutoff(self):
        for date in ['2026-12-06T10:00:00+08:00','2026-12-08T11:02:00+08:00']:
            self.data['records'][0]['event_at']=date;self.assertFalse(audit(self.data)['complete'])
    def test_repeat_page(self):
        self.data['sources'][0]['pages'].append(dict(number=2,count=1,fingerprint='one',last=True));self.assertFalse(audit(self.data)['complete'])
    def test_missing_page(self):
        self.data['sources'][0]['pages'][0]['number']=2;self.assertFalse(audit(self.data)['complete'])
    def test_count(self):
        self.data['sources'][0]['total']=2;self.assertFalse(audit(self.data)['complete'])
    def test_duplicate_id(self):
        self.data['records']*=2;self.assertFalse(audit(self.data)['complete'])
    def test_draft(self):
        self.data['records'][0]['status']='草稿';self.assertFalse(audit(self.data)['complete'])
    def test_no_scope(self):
        self.data['scope_verified']=False;self.assertFalse(audit(self.data)['complete'])
    def test_no_zone(self):
        self.data['cutoff']='2026-12-08T11:01:27';self.assertFalse(audit(self.data)['complete'])

    def test_dropped_rows(self):
        src=self.data['sources'][0]
        src.update(total=41,pages=[dict(number=n,count=c,fingerprint=str(n),last=n==3)
                                  for n,c in enumerate([20,20,1],1)])
        self.data['records']=[]
        self.assertFalse(audit(self.data)['complete'])

    def test_unknown_source(self):
        self.data['records'][0]['source']='other'
        self.assertFalse(audit(self.data)['complete'])

    def test_duplicate_without_id(self):
        r=self.data['records'][0]
        r.pop('id')
        r['fallback_key']='fixture|A|12-07|X|quote'
        self.data['records'].append(r.copy())
        s=self.data['sources'][0]
        s['total']=s['pages'][0]['count']=2
        self.assertFalse(audit(self.data)['complete'])

    def test_no_fact_marker(self):
        self.data['records'][0].pop('weekly_fact')
        self.assertFalse(audit(self.data)['complete'])

    def test_cross_module(self):
        r=self.data['records'][0]
        r['event_key']='visit:18'
        self.data['sources'].append(dict(self.data['sources'][0],name='calendar'))
        self.data['records'].append(dict(r,source='calendar'))
        self.assertFalse(audit(self.data)['complete'])
        self.data['records'].pop()
        self.data['sources'][1]['omitted']=[dict(kind='duplicate',reason='same visit',ref='visit:18')]
        self.assertTrue(audit(self.data)['complete'])

    def test_partial(self):
        self.data['sources'].append(dict(name='history',status='blocked',covers=['stage_changes']))
        result=audit(self.data)
        self.assertEqual(result['categories']['stage_changes'],'blocked')
        self.assertEqual(result['categories']['followups'],'complete')

    def test_invisible(self):
        self.data['sources'][0]['status']='not_visible'
        self.data['records']=[]
        self.assertFalse(audit(self.data)['complete'])

    def test_omission_must_explain(self):
        self.data['records']=[]
        s=self.data['sources'][0]
        s['omitted']=[dict(kind='excluded',reason='')]
        self.assertFalse(audit(self.data)['complete'])
        s['omitted'][0]['reason']='draft'
        self.assertTrue(audit(self.data)['complete'])

if __name__=='__main__': unittest.main()
