import unittest,sys,json,tempfile,os
import asyncio
from datetime import datetime,timezone
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server-bank'))
from credential import load_token
from connector import validate_call,SafeError,extract_body,BankMCP
from server_collect import prepare_snapshot,record_failure
from connector import BankAuthDenied
from publish_server import secure_write

APPROVED_TEST_ACCOUNTS=['0'*16+s for s in ['9870','6608','7731','4506']]

class HistoryClient:
    """External bank boundary only: real collection, pagination and reconciliation run."""
    def __init__(self,fail_month=None):
        self.requests=[];self.fail_month=fail_month

    def call(self,name,args):
        if name=='getApiV4Bank-accounts':
            body=[{'accountNumber':a,'currency':'978' if a.endswith('7731') else '643'} for a in APPROVED_TEST_ACCOUNTS]
        else:
            validate_call(name,args);self.requests.append(dict(args))
            month=args['from'][:7]
            if month==self.fail_month:raise SafeError('Unavailable historical statement')
            if args['accountNumber'].endswith('9870'):
                debit='cursor' in args
                operation={'operationId':month+('-debit' if debit else '-credit'),'operationDate':month+'-01T10:00:00Z',
                    'accountAmount':2 if debit else 7,'typeOfOperation':'Debit' if debit else 'Credit',
                    'payPurpose':'fixture','category':'fee' if debit else 'acquiring'}
                body={'operations':[operation],'nextCursor':None if debit else month+'-page2'}
                if not debit:body['balances']={'balanceBegin':10,'balanceEnd':15,'credit':7,'debit':2,'operationsCount':2}
            else:body={'operations':[],'nextCursor':None,'balances':{'balanceBegin':10,'balanceEnd':10,'credit':0,'debit':0,'operationsCount':0}}
        return {'structuredContent':{'status':200,'body':body}}

class ServerBankTests(unittest.TestCase):
    def test_history_backfills_every_month_with_verified_pagination_and_yesterday_cutoff(self):
        with tempfile.TemporaryDirectory() as directory:
            state=Path(directory);client=HistoryClient()
            report=asyncio.run(prepare_snapshot(state,client,APPROVED_TEST_ACCOUNTS,
                datetime(2026,12,3,7,tzinfo=timezone.utc),history_from='2026-01'))
            self.assertEqual(list(report['months']),['2026-01','2026-02','2026-03','2026-04','2026-05','2026-06',
                '2026-07','2026-08','2026-09','2026-10','2026-11','2026-12'])
            january=report['months']['2026-01']
            self.assertEqual(january['throughDate'],'2026-01-31')
            self.assertEqual(january['operationCount'],2)
            self.assertEqual(january['totals']['externalIncome'],7)
            self.assertEqual(january['totals']['externalExpense'],2)
            self.assertEqual(january['totals']['cashBalance'],35)
            self.assertEqual(report['months']['2026-02']['throughDate'],'2026-02-28')
            self.assertEqual(report['months']['2026-12']['throughDate'],'2026-12-02')
            self.assertEqual(len(client.requests),60)
            self.assertEqual({r['accountNumber'] for r in client.requests},set(APPROVED_TEST_ACCOUNTS))
            self.assertTrue(all(r['withBalances'] is False for r in client.requests if 'cursor' in r))

    def test_completed_history_is_reused_and_only_current_month_refreshed(self):
        with tempfile.TemporaryDirectory() as directory:
            state=Path(directory);now=datetime(2026,12,3,7,tzinfo=timezone.utc)
            original=asyncio.run(prepare_snapshot(state,HistoryClient(),APPROVED_TEST_ACCOUNTS,now,history_from='2026-01'))
            (state/'last-good.json').write_text(json.dumps(original))
            client=HistoryClient(fail_month='2026-01')
            updated=asyncio.run(prepare_snapshot(state,client,APPROVED_TEST_ACCOUNTS,now,history_from='2026-01'))
            self.assertEqual(updated['months']['2026-01'],original['months']['2026-01'])
            self.assertEqual({r['from'][:7] for r in client.requests},{'2026-12'})
            self.assertEqual(len(client.requests),5)

    def test_history_failure_never_changes_previous_valid_snapshot_or_candidate(self):
        with tempfile.TemporaryDirectory() as directory:
            state=Path(directory)
            for name in ['last-good.json','candidate.json']:(state/name).write_text('{"months":{}}')
            client=HistoryClient(fail_month='2026-02')
            with self.assertRaises(SafeError):
                asyncio.run(prepare_snapshot(state,client,APPROVED_TEST_ACCOUNTS,
                    datetime(2026,12,3,tzinfo=timezone.utc),history_from='2026-01'))
            for name in ['last-good.json','candidate.json']:self.assertEqual((state/name).read_text(),'{"months":{}}')
            self.assertFalse(any(r['from'].startswith('2026-03') for r in client.requests))

    def test_history_rejects_malformed_future_or_excessive_range_before_bank_read(self):
        class NoRead:
            def call(self,*args):raise AssertionError('Network must not run for invalid configuration')
        with tempfile.TemporaryDirectory() as directory:
            for start in ['2026-00','2027-01','2000-01','invalid','2026-1']:
                with self.subTest(start=start),self.assertRaises(SafeError):
                    asyncio.run(prepare_snapshot(Path(directory),NoRead(),APPROVED_TEST_ACCOUNTS,
                        datetime(2026,12,3,tzinfo=timezone.utc),history_from=start))

    def test_first_of_month_does_not_invent_current_month_zero_days(self):
        with tempfile.TemporaryDirectory() as directory:
            client=HistoryClient()
            report=asyncio.run(prepare_snapshot(Path(directory),client,APPROVED_TEST_ACCOUNTS,
                datetime(2026,12,1,7,tzinfo=timezone.utc),history_from='2026-11'))
            self.assertEqual(list(report['months']),['2026-11'])
            self.assertEqual(report['months']['2026-11']['throughDate'],'2026-11-30')
            self.assertEqual({r['from'][:7] for r in client.requests},{'2026-11'})

    def test_unsupported_tool_rejected_before_key_or_network(self):
        with patch('connector.load_token',side_effect=AssertionError('credential read')):
            with self.assertRaises(SafeError):BankMCP().call('postApiV1PaymentCreate',{})

    def test_window_and_page_bounds(self):
        with self.assertRaises(SafeError):validate_call('getApiV1Statement',{'accountNumber':'00000000000000009870','from':'2026-01-01T00:00:00Z','to':'2026-04-01T00:00:00Z','limit':200})

    def test_credential_only_from_systemd_directory(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'bank-token';p.write_text('x'*40)
            with patch.dict(os.environ,{'CREDENTIALS_DIRECTORY':d},clear=True):self.assertEqual(load_token(),'x'*40)
        with patch.dict(os.environ,{'TOKEN':'x'*40},clear=True):
            with self.assertRaises(RuntimeError):load_token()

    def test_bank_response_and_auth_error(self):
        body={'operations':[]}
        self.assertEqual(extract_body({'structuredContent':{'status':200,'body':body}}),body)
        self.assertEqual(extract_body({'content':[{'type':'text','text':json.dumps({'status':200,'body':body})}]}),body)
        with self.assertRaises(SafeError):extract_body({'isError':True,'content':[{'type':'text','text':'arbitrary private text'}]})
        for code in [401,403]:
            with self.assertRaises(BankAuthDenied):extract_body({'structuredContent':{'status':code,'body':{}}})

    def test_tool_auth_error_creates_persistent_latch_without_transport_flag(self):
        with tempfile.TemporaryDirectory() as directory:
            state=Path(directory);record_failure(state,BankAuthDenied('denied'),False)
            self.assertTrue((state/'auth-blocked.json').exists())
            self.assertEqual(json.loads((state/'last-run.json').read_text())['stage'],'failed')

    def test_root_publisher_ignores_predictable_temp_and_replaces_symlinks(self):
        with tempfile.TemporaryDirectory() as directory:
            d=Path(directory);destination=d/'last-good.json';attack=d/'last-good.json.tmp';attack.write_bytes(b'do not overwrite')
            secure_write(destination,b'verified',None,None)
            self.assertEqual(attack.read_bytes(),b'do not overwrite');self.assertEqual(destination.read_bytes(),b'verified')
            victim=d/'victim';victim.write_bytes(b'protected')
            destination.unlink()
            try:destination.symlink_to(victim)
            except OSError:return
            secure_write(destination,b'new verified',None,None)
            self.assertEqual(victim.read_bytes(),b'protected');self.assertFalse(destination.is_symlink())

    def test_server_collection_uses_full_accounts_and_preserves_last_good(self):
        approved=['0'*16+s for s in ['9870','6608','7731','4506']]
        class FakeClient:
            def call(self,name,args):
                if name=='getApiV4Bank-accounts':body=[{'accountNumber':a,'currency':'978' if a.endswith('7731') else '643'} for a in approved]
                else:body={'operations':[],'nextCursor':None,'balances':{'balanceBegin':10,'balanceEnd':10,'credit':0,'debit':0,'operationsCount':0}}
                return {'structuredContent':{'status':200,'body':body}}
        with tempfile.TemporaryDirectory() as directory:
            state=Path(directory);old=json.dumps({'months':{}});(state/'last-good.json').write_text(old)
            report=asyncio.run(prepare_snapshot(state,FakeClient(),approved,datetime(2026,11,16,tzinfo=timezone.utc)))
            self.assertEqual(report['months']['2026-11']['throughDate'],'2026-11-15')
            self.assertEqual(report['months']['2026-11']['totals']['cashBalance'],30)
            self.assertEqual((state/'last-good.json').read_text(),old)
            (state/'auth-blocked.json').write_text('{}')
            with self.assertRaises(SafeError):asyncio.run(prepare_snapshot(state,FakeClient(),approved))

if __name__=='__main__':unittest.main()
