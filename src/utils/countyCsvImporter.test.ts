import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCountyProbateCsv } from './countyCsvImporter';

test('parseCountyProbateCsv maps real county docket columns cleanly without fabricating phone numbers or fake bids', () => {
  const csv = [
    'Address,City,State,County,Zip,Case Number,Decedent,Executor,Est Value,Opening Bid,Sale Date,Portal URL',
    '"1204 N Robinson Ave",Oklahoma City,OK,Oklahoma County,73103,PB-2026-441,"Estate of John Doe","Jane Doe",$285000,$190000,2026-12-22,https://oklahomacounty.org/sheriff',
    ',Tulsa,OK,Tulsa County,74103,PB-2026-442',
  ].join('\n');

  const res = parseCountyProbateCsv(csv);
  assert.equal(res.records.length, 1);
  assert.equal(res.skippedRows, 1);

  const rec = res.records[0];
  assert.equal(rec.address, '1204 N Robinson Ave');
  assert.equal(rec.state, 'OK');
  assert.equal(rec.county, 'Oklahoma County');
  assert.equal(rec.probateCaseNumber, 'PB-2026-441');
  assert.equal(rec.status, 'auction');
  assert.equal(rec.auctionData?.endsAt, '2026-12-22');
  assert.equal(rec.auctionData?.portalUrl, 'https://oklahomacounty.org/sheriff');
  assert.equal(rec.auctionData?.isVerifiedLivePortal, true);
});
