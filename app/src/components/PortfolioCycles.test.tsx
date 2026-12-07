// @vitest-environment jsdom
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {SWRConfig} from 'swr';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {ApiError} from '@/api/envelope';
import {normalizePortfolio, type PortfolioTradePage} from '@/api/portfolio';
const {control} = vi.hoisted(() => ({control: {jwt: 'A', portfolio: vi.fn(), closed: vi.fn(), trades: vi.fn()}}));
vi.mock('@/api/user-portfolio', () => ({getUserPortfolio: control.portfolio, getUserClosedPositions: control.closed, getUserPortfolioPosition: control.trades}));
vi.mock('@/session/storage', () => ({useSession: () => ({jwt: control.jwt, user: {identifier: control.jwt}}), clearSite: vi.fn(), readSite: () => ({jwt: control.jwt})}));
vi.mock('@/components/PortfolioActivity', () => ({PortfolioActivity: () => null, TradeRow: ({trade}: {trade: {trade_id: string}}) => <tr><td>{trade.trade_id}</td></tr>}));
vi.mock('@/components/OpinionComposer', () => ({OpinionComposer: () => null}));
vi.mock('@/hooks/useLivePortfolio', () => ({useLivePortfolio: (data: unknown) => data}));
vi.mock('@/api/portfolio-parts', async load => {
  const actual = await load<typeof import('@/api/portfolio-parts')>();
  const {fixtureReader} = await import('@/test/portfolio-parts-fixture');
  return {...actual, getPortfolioPart: fixtureReader(control.portfolio)};
});
import {PortfolioView} from './PortfolioView';
const asset = {chain: 'solana', chain_id: '792703809', kind: 'spl', token_address: 'MintA'};
const closed = (id: string) => ({asset, symbol: 'CLOSED', logo: 'https://images.test/closed.png', opened_entry_id: id, cycle_key: id, closed_entry_id: '99', status: 'closed' as const, decimals: 0, buy_value_usd: '10', sell_value_usd: '15', avg_buy_price_usd: '1', avg_sell_price_usd: '1.5', realized_pnl_usd: '5', pnl_ratio: '0.25'});
describe('Holding cycle navigation', () => {
  let element: HTMLDivElement, root: Root, cache: Map<string, never>;
  beforeEach(() => {
    (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    control.jwt = 'A'; control.portfolio.mockReset(); control.closed.mockReset(); control.trades.mockReset();
    control.portfolio.mockResolvedValue(normalizePortfolio({positions: [{asset, symbol: 'OPEN', shares_raw: '1', opened_entry_id: '10', cycle_key: '10', cycle_status: 'ready'}]}));
    control.closed.mockResolvedValue({items: [closed('2'), closed('3')]});
    control.trades.mockResolvedValue({status: 'open', position: {}, trades: []});
    element = document.createElement('div'); document.body.append(element); root = createRoot(element); cache = new Map<string, never>();
  });
  afterEach(async () => {await act(async () => root.unmount()); element.remove();});
  const render = () => act(async () => root.render(<SWRConfig value={{provider: () => cache, dedupingInterval: 0}}><PortfolioView /></SWRConfig>));
  const click = (label: string, index = 0) => act(async () => [...element.querySelectorAll('button')].filter((button) => button.textContent === label)[index]!.click());
  it('opens exact current and closed cycles, keeps repeated tokens separate and resets pagination', async () => {
    control.trades.mockImplementation((_id, scope) => Promise.resolve({status: 'open', position: {}, trades: scope.cycle_key === '10' ? [{trade_id: 'open-trade'}] : []}));
    await render();
    expect(element.textContent).toContain('25%');
    expect(element.textContent).toContain('Total bought');
    expect(element.textContent).toContain('Total sold');
    expect(element.textContent).toContain('Avg buy / share');
    expect(element.textContent).toContain('Avg sell / share');
    expect(element.querySelector('img')?.getAttribute('src')).toBe('https://images.test/closed.png');
    expect(element.querySelectorAll('section[aria-label="Closed positions"] tbody tr')).toHaveLength(2);
    await click('Cycle trades', 0);
    expect(control.trades).toHaveBeenLastCalledWith('A', {chain: 'solana', asset: 'MintA', cycle_key: '10'}, 'A', expect.any(AbortSignal), {cursor: undefined});
    expect(element.textContent).not.toContain('Load more cycle trades');
    await click('Cycle trades', 2);
    expect(control.trades).toHaveBeenLastCalledWith('A', {chain: 'solana', asset: 'MintA', cycle_key: '3'}, 'A', expect.any(AbortSignal), {cursor: undefined});
    expect(element.querySelector('section[aria-label="Holding cycle trades"]')?.textContent).not.toContain('open-trade');
  });
  it('disables a pending current cycle but still loads closed positions', async () => {
    control.portfolio.mockResolvedValue(normalizePortfolio({positions: [{asset, shares_raw: '1', opened_entry_id: 0, cycle_status: 'pending'}]}));
    await render();
    const button = [...element.querySelectorAll('button')].find((button) => button.textContent === 'Cycle trades')!;
    expect(button.disabled).toBe(true);
    expect(element.textContent).toContain('CLOSED');
  });
  it('does not show a failed history request as an empty closed portfolio', async () => {
    control.closed.mockRejectedValue(new Error('History unavailable'));
    await render();
    expect(element.textContent).toContain('History unavailable');
    expect(element.textContent).not.toContain('No closed holding cycles');
  });
  it('drops selected cycle and closed data on account change, ignoring late responses', async () => {
    let resolve!: (value: PortfolioTradePage) => void;
    control.trades.mockImplementation(() => new Promise<PortfolioTradePage>((done) => {resolve = done;}));
    await render(); await click('Cycle trades');
    control.jwt = 'B'; control.closed.mockImplementation(() => new Promise(() => {}));
    await render();
    await act(async () => resolve({trades: [{trade_id: 'old-account-trade'}] as PortfolioTradePage['trades']}));
    expect(element.textContent).not.toContain('Holding cycle trades');
    expect(element.textContent).not.toContain('CLOSED');
    expect(element.textContent).not.toContain('old-account-trade');
  });
  it('loads the first page when switching sorts and recovers an expired profit cursor', async () => {
    let refreshed = false;
    control.closed.mockImplementation(async (_id, cursor, _jwt, _signal, sort) => {
      if (sort === 'last_trade_desc') return {items: [{...closed('1'), symbol: 'Latest'}], next_cursor: 't2:next'};
      if (cursor) {
        refreshed = true;
        throw new ApiError('business', 430122, 'Expired');
      }
      return {items: [{...closed('2'), symbol: refreshed ? 'NewProfit' : 'TopProfit'}], next_cursor: refreshed ? undefined : 'p1:next'};
    });
    const select = async (order: string) => act(async () => {
      const dropdown = element.querySelector<HTMLSelectElement>('select[aria-label="Closed position sorting"]')!;
      dropdown.value = order;
      dropdown.dispatchEvent(new Event('change', {bubbles: true}));
    });
    await render();
    expect(element.textContent).toContain('Latest');
    await select('realized_pnl_desc');
    expect(element.textContent).toContain('TopProfit');
    expect(element.textContent).not.toContain('Latest');
    await click('Load more closed');
    expect(control.closed.mock.calls.some(([, cursor, , , sort]) => cursor === 'p1:next' && sort === 'realized_pnl_desc')).toBe(true);
    expect(control.closed).toHaveBeenLastCalledWith('A', '', 'A', undefined, 'realized_pnl_desc');
    expect(element.textContent).toContain('NewProfit');
    expect(element.textContent).not.toContain('TopProfit');
    await select('last_trade_desc');
    expect(control.closed).toHaveBeenLastCalledWith('A', '', 'A', undefined, 'last_trade_desc');
    expect(element.textContent).toContain('Latest');
  });
  it('paginates closed cycles with the opaque cursor', async () => {
    control.closed.mockImplementation((_jwt, cursor) => Promise.resolve(cursor === '' ? {items: [closed('2')], next_cursor: 'opaque+/='} : {items: [closed('3')]}));
    await render(); await click('Load more closed');
    expect(control.closed.mock.calls.some((args) => args[1] === 'opaque+/=')).toBe(true);
  });
});
