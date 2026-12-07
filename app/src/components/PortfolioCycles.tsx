'use client';

import {useEffect, useRef, useState} from 'react';
import useSWRInfinite from 'swr/infinite';
import {useCycleActivities} from '@/hooks/useCycleActivities';
import {PortfolioCycleActivityRow} from './PortfolioCycleActivityRow';
import {getUserClosedPositions} from '@/api/user-portfolio';
import {ApiError} from '@/api/envelope';
import {PortfolioDataError, type ClosedPositionSort, type PortfolioClosedPage, type PortfolioCycleScope} from '@/api/portfolio';
import {TradeRow} from '@/components/PortfolioActivity';
import {formatDecimalExact, decimalSign, marketValueFromBaseUnits} from '@/lib/exact-decimal';
import {chainLabel, shortAddr} from '@/lib/format';
import {clearSite, readSite} from '@/session/storage';
import {PortfolioTokenIdentity} from '@/components/PortfolioTokenIdentity';

async function protectedRead<T>(jwt: string, read: () => Promise<T>): Promise<T> {
  try {return await read();} catch (error) {
    if (error instanceof ApiError && error.code === 400000 && readSite()?.jwt === jwt) clearSite();
    throw error;
  }
}
function unique<T>(rows: T[], key: (row: T) => string): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {const id = key(row); if (seen.has(id)) return false; seen.add(id); return true;});
}
function usd(value?: string, digits = 2) {
  if (value === undefined) return '—';
  const formatted = formatDecimalExact(value, digits);
  return `$${formatted === '0' && decimalSign(value) !== 0 ? formatDecimalExact(value, 20) : formatted}`;
}
function ReadError({error, retry, reset}: {error: Error; retry: () => void; reset: () => void}) {
  return <div role="alert" className="m-4 rounded border border-down/40 bg-down/5 p-3 text-sm text-down">
    <p>{error instanceof ApiError && error.code === 430114 ? 'Invitation access required.' : error.message}</p>
    {error instanceof ApiError || error instanceof PortfolioDataError ? <p className="mt-1 text-xs">{error instanceof ApiError ? `Code ${error.code} · ` : ''}Trace {error.traceID ?? 'unavailable'}</p> : null}
    <button type="button" onClick={retry} className="mt-2 mr-4 underline">Retry</button>
    <button type="button" onClick={reset} className="mt-2 underline">Reload first page</button>
  </div>;
}

export function ClosedPortfolioPositions({bearer, userIdentifier, historyEpoch, onOpenCycle}: {bearer: string; userIdentifier: string; historyEpoch?: string; onOpenCycle: (scope: PortfolioCycleScope) => void}) {
  const [sort, setSort] = useState<ClosedPositionSort>('last_trade_desc');
  const [revision, setRevision] = useState(0);
  const getKey = (index: number, previous: PortfolioClosedPage | null) => index > 0 && !previous?.next_cursor ? null :
    ['portfolio-closed-cycles', bearer, index === 0 ? '' : previous!.next_cursor!, userIdentifier, historyEpoch ?? '', sort, revision] as const;
  const {data, error, isLoading, isValidating, size, setSize, mutate} = useSWRInfinite<PortfolioClosedPage, Error, typeof getKey>(getKey,
    ([, jwt, cursor, identifier, , order]) => protectedRead(jwt, () => getUserClosedPositions(identifier, cursor, jwt, undefined, order)),
    {persistSize: false, keepPreviousData: false, revalidateOnFocus: true, shouldRetryOnError: false});
  const rows = unique(data?.flatMap((page) => page.items) ?? [], (row) => `${row.asset.chain_id}:${row.asset.kind}:${row.asset.token_address}:${row.cycle_key ?? row.opened_entry_id}`);
  const reset = () => setRevision(value => value + 1);
  useEffect(() => {
    if (size > 1 && error instanceof ApiError && error.code === 430122) reset();
  }, [size, error]);
  return <section aria-label="Closed positions" className="overflow-hidden rounded-lg border border-border bg-surface">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
      <h2 className="font-semibold">Closed positions</h2>
      <div className="flex items-center gap-3">
        <select aria-label="Closed position sorting" value={sort} onChange={e => {setSort(e.target.value as ClosedPositionSort); reset();}} className="rounded border border-border bg-surface px-2 py-1 text-xs">
          <option value="last_trade_desc">Most recent trade</option>
          <option value="realized_pnl_desc">Highest profit</option>
        </select>
        <button type="button" disabled={isValidating} onClick={reset} className="text-xs text-accent disabled:opacity-50">Refresh closed</button>
      </div>
    </header>
    {error ? <ReadError error={error} retry={() => void mutate()} reset={reset} /> : null}
    {data?.some((page) => page.completeness && page.completeness !== 'complete') ? <p role="status" className="px-4 py-2 text-xs text-accent">Closed history is incomplete.</p> : null}
    {isLoading ? <p role="status" className="p-6 text-sm text-muted">Loading closed positions…</p> : !error && rows.length === 0 && !data?.some((page) => page.completeness && page.completeness !== 'complete') ? <p className="p-6 text-sm text-muted">No closed holding cycles.</p> : null}
    {rows.length > 0 ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-xs">
      <thead className="text-muted"><tr>{['Token', 'PnL', 'ROI', 'Total bought', 'Total sold', 'Avg buy / share', 'Avg sell / share', ''].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={`${row.asset.chain_id}:${row.asset.kind}:${row.asset.token_address}:${row.cycle_key ?? row.opened_entry_id}`} className="border-t border-border align-top">
        <td className="p-3"><PortfolioTokenIdentity chain={row.asset.chain} address={row.asset.token_address} symbol={row.symbol} logo={row.logo} /></td>
        <td className={`p-3 text-right font-mono ${decimalSign(row.realized_pnl_usd) === 1 ? 'text-up' : decimalSign(row.realized_pnl_usd) === -1 ? 'text-down' : 'text-muted'}`}>{usd(row.realized_pnl_usd)}</td>
        <td className={`p-3 text-right font-mono ${decimalSign(row.pnl_ratio) === 1 ? 'text-up' : decimalSign(row.pnl_ratio) === -1 ? 'text-down' : 'text-muted'}`}>{row.pnl_ratio === undefined ? '—' : `${formatDecimalExact(marketValueFromBaseUnits('100', 0, row.pnl_ratio), 4)}%`}</td>
        <td className="p-3 text-right font-mono">{usd(row.buy_value_usd)}</td>
        <td className="p-3 text-right font-mono">{usd(row.sell_value_usd)}</td>
        <td className="p-3 text-right font-mono">{usd(row.avg_buy_price_usd, 12)}</td>
        <td className="p-3 text-right font-mono">{usd(row.avg_sell_price_usd, 12)}</td>
        <td className="p-3"><button type="button" disabled={!row.cycle_key} onClick={() => onOpenCycle({chain: row.asset.chain, asset: row.asset.token_address, cycle_key: row.cycle_key})} className="whitespace-nowrap text-accent underline">Cycle trades</button></td>
      </tr>)}</tbody>
    </table></div> : null}
    {data?.at(-1)?.next_cursor ? <button type="button" disabled={isValidating || !!error} onClick={() => void setSize(size + 1)} className="m-4 rounded border border-border px-3 py-2 text-xs disabled:opacity-50">{isValidating ? 'Loading…' : 'Load more closed'}</button> : null}
  </section>;
}

/** Parent keys this panel by account + chain + asset + cycle to isolate pagination. */
export function PortfolioCycleTrades({bearer, userIdentifier, scope, onClose, refreshKey}: {bearer?: string; userIdentifier: string; scope: PortfolioCycleScope; onClose: () => void; refreshKey?: unknown}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {heading.current?.focus({preventScroll: true}); heading.current?.scrollIntoView?.({block: 'nearest', behavior: 'smooth'});}, []);
  const {data, error, isLoading, isValidating, reset, retry, more} = useCycleActivities(userIdentifier, scope, bearer, refreshKey);
  const activities = data?.activities_status === 'complete';
  const rows = activities ? [] : data?.trades ?? [];
  return <section aria-label="Holding cycle trades" className="overflow-hidden rounded-lg border border-accent/40 bg-surface">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4"><div><h2 ref={heading} tabIndex={-1} className="font-semibold outline-none">Holding cycle activity</h2><p className="mt-1 break-all text-xs text-muted">{chainLabel(scope.chain)} · {scope.asset} · Cycle {scope.cycle_key}</p></div><div className="flex gap-4 text-xs"><button type="button" disabled={isValidating} onClick={reset} className="text-accent disabled:opacity-50">Refresh cycle</button><button type="button" onClick={onClose} className="text-muted">Close cycle trades</button></div></header>
    {data ? <div className="flex flex-wrap gap-5 border-b border-border p-4 text-xs"><span>Status: {data.status}</span><span>Total bought: {usd(data.position.buy_value_usd)}</span><span>Total sold: {usd(data.position.sell_value_usd)}</span><span>Realized PnL: {usd(data.position.realized_pnl_usd)}</span>{data.status === 'open' ? <span>Position value: {usd(data.position.market_value_usd)}</span> : null}{data.completeness && data.completeness !== 'complete' ? <span className="text-accent">Data: {data.completeness}</span> : null}</div> : null}
    <p className="border-b border-border px-4 py-3 text-xs text-muted">Activity for this holding cycle, newest first. Transfers use reference acquisition costs; buys and sells use actual settlement values.</p>
    {data ? <p className="px-4 py-2 text-xs text-muted">History · {activities ? data.activities?.length ?? 0 : rows.length} loaded</p> : null}
    {error ? <ReadError error={error} retry={retry} reset={reset} /> : null}
    {isLoading ? <p role="status" className="p-6 text-sm text-muted">Loading cycle activity…</p> : !error && rows.length === 0 && !data?.activities?.length ? <p className="p-6 text-sm text-muted">No records available for this cycle.</p> : null}
    {data && !activities ? <p role="status" className="px-4 py-3 text-xs text-accent">Transfer records are temporarily unavailable. Showing platform trades only; activity history is incomplete.</p> : null}
    {activities && !!data?.activities?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="text-xs text-muted"><tr>{['Type', 'Quantity', 'Amount', 'Unit price', 'Time', 'Transaction'].map(label => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead><tbody>{data.activities.map(record => <PortfolioCycleActivityRow key={record.record_id} record={record} symbol={data.position.symbol} />)}</tbody></table></div> : null}
    {activities && data?.next_activity_cursor ? <button type="button" disabled={isValidating || !!error} onClick={more} className="m-4 rounded border border-border px-3 py-2 text-xs disabled:opacity-50">{isValidating ? 'Loading…' : 'Load more activity'}</button> : null}
    {rows.length > 0 ? <div className="overflow-x-auto"><table className="w-full min-w-[1080px] text-left"><thead className="text-[11px] uppercase text-muted"><tr><th className="px-3 py-2">Token</th><th className="px-3 py-2">Side</th><th className="px-3 py-2 text-right">Execution price</th><th className="px-3 py-2 text-right">Quantity</th><th className="px-3 py-2 text-right">Trade value</th><th className="px-3 py-2">Time</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Transaction</th></tr></thead><tbody>{rows.map((trade) => <TradeRow key={trade.trade_id} trade={trade} />)}</tbody></table></div> : null}

  </section>;
}
