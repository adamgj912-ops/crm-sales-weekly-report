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

if __name__=='__main__': unittest.main()
